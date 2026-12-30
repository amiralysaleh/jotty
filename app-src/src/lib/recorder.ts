// ضبط میکروفون با نرخ نمونه‌برداری ۱۶ کیلوهرتز مونو و رمزگشایی فایل‌های صوتی
// (AudioWorklet با بازنمونه‌برداری خطی؛ برای مرورگرهای قدیمی‌تر ScriptProcessor جایگزین می‌شود)

import { t } from "./i18n";

/** اگر قید raw (echoCancellation/noiseSuppression/autoGainControl) روی این دستگاه رد شد، اینجا کش می‌شود */
const RAW_UNSUPPORTED_KEY = "jotty:mic-raw-unsupported";
const RAW_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

/** iOS (iPhone/iPad/iPod یا Mac با لمس) و WebKit/Safari — جایی که getUserMedia مجدد وسط ضبط می‌تواند پنجرهٔ اجازه باز کند */
export function isIOSOrWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;
  // سافاری دسکتاپ (WebKit) — نه کروم/فایرفاکس/اج/اپرا و نه اندروید
  return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
}

function isRawUnsupportedCached(): boolean {
  try {
    return localStorage.getItem(RAW_UNSUPPORTED_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberRawUnsupported() {
  try {
    localStorage.setItem(RAW_UNSUPPORTED_KEY, "1");
  } catch {
    /* ignore */
  }
}

const WORKLET_CODE = `
class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = sampleRate / 16000;
    this.t = 0;
    this.p = 0;
    this.q = 0;
    this.o = [];
  }
  process(inputs) {
    const c = inputs[0] && inputs[0][0];
    if (!c) return true;
    const r = this.r, n = c.length, x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? c[j - 1] : this.p;
      const b = c[j];
      const d = j + 1 < n ? c[j + 1] : c[j];
      x[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t), f = t - k, a = k < 0 ? this.q : x[k];
      this.o.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.p = c[n - 1];
    this.q = x[n - 1];
    if (this.o.length >= 640) {
      const o = Float32Array.from(this.o);
      this.o = [];
      this.port.postMessage(o, [o.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm16k-processor', Pcm16kProcessor);
`;

class StreamResampler {
  private r: number;
  private t = 0;
  private prev = 0;
  private q = 0;
  private out: number[] = [];

  constructor(ratio: number) {
    this.r = ratio;
  }

  process(c: Float32Array): Float32Array | null {
    const r = this.r;
    const n = c.length;
    const x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? c[j - 1] : this.prev;
      const b = c[j];
      const d = j + 1 < n ? c[j + 1] : c[j];
      x[j] = r >= 2 ? (a + b + d) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t);
      const f = t - k;
      const a = k < 0 ? this.q : x[k];
      this.out.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.prev = c[n - 1];
    this.q = x[n - 1];
    if (this.out.length >= 640) {
      const o = Float32Array.from(this.out);
      this.out.length = 0;
      return o;
    }
    return null;
  }
}

function micErrorMessage(err: unknown) {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name: string }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return t("mic.denied");
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return t("mic.notFound");
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return t("mic.notReadable");
  }
  return t("mic.error", { msg: (err as { message?: string })?.message || t("mic.unknown") });
}

export interface MicOptions {
  onChunk?: (chunk: Float32Array) => void;
  onLevel?: (level: number) => void;
  onNotice?: (kind: string) => void;
  autoFallback?: boolean;
}

export class MicRecorder {
  onChunk: (chunk: Float32Array) => void;
  onLevel: (level: number) => void;
  onNotice: (kind: string) => void;
  autoFallback: boolean;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  mode: string | null = null;
  active = false;
  raw = true;
  private peak = 0;
  private samples = 0;
  private switching = false;
  private startedRaw = true;
  private webkit = false;
  private workletUrl: string | null = null;
  private workletAdded = false;
  private forceScriptProcessor = false;

  constructor(opts: MicOptions = {}) {
    this.onChunk = opts.onChunk || (() => {});
    this.onLevel = opts.onLevel || (() => {});
    this.onNotice = opts.onNotice || (() => {});
    this.autoFallback = opts.autoFallback !== false;
  }

  async start() {
    if (this.active) return;
    this.active = true;
    this.samples = 0;
    this.peak = 0;
    this.switching = false;
    this.webkit = isIOSOrWebKit();
    this.startedRaw = false;
    let stream: MediaStream;
    if (this.webkit || isRawUnsupportedCached()) {
      // iOS/WebKit (یا دستگاهی که قبلاً قید raw را رد کرده): تک‌درخواست سازگار، بدون تلاش اول محکوم‌به‌شکست
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        this.active = false;
        throw new Error(micErrorMessage(err));
      }
    } else {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO_CONSTRAINTS });
        this.startedRaw = true;
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          // قید raw روی این دستگاه رد شد؛ دفعه‌های بعد مستقیم { audio: true }
          rememberRawUnsupported();
        } catch (err2) {
          this.active = false;
          throw new Error(micErrorMessage(err2));
        }
      }
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    if (this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        /* با اولین لمس از سر گرفته می‌شود */
      }
    }
    await this.attach(stream, this.startedRaw);
  }

  private async attach(stream: MediaStream, raw: boolean) {
    this.stream = stream;
    this.raw = raw;
    this.source = this.ctx!.createMediaStreamSource(stream);
    const onChunk = (chunk: Float32Array) => this.handleChunk(chunk);

    if (this.ctx!.audioWorklet && typeof AudioWorkletNode !== "undefined" && !this.forceScriptProcessor) {
      try {
        if (!this.workletUrl) {
          this.workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: "text/javascript" }));
        }
        if (!this.workletAdded) {
          await this.ctx!.audioWorklet.addModule(this.workletUrl);
          this.workletAdded = true;
        }
        const node = new AudioWorkletNode(this.ctx!, "pcm16k-processor");
        node.port.onmessage = (ev) => onChunk(ev.data as Float32Array);
        this.source.connect(node);
        this.node = node;
        this.mode = "worklet";
        return;
      } catch (err) {
        console.warn("AudioWorklet در دسترس نبود؛ ScriptProcessor جایگزین می‌شود:", err);
        this.forceScriptProcessor = true;
        try {
          this.source.disconnect();
        } catch {
          /* ignore */
        }
      }
    }

    const node = this.ctx!.createScriptProcessor(4096, 1, 1);
    const resampler = new StreamResampler(this.ctx!.sampleRate / 16000);
    node.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      const out = resampler.process(ch);
      if (out) onChunk(out);
    };
    this.sink = this.ctx!.createGain();
    this.sink.gain.value = 0;
    this.source.connect(node);
    node.connect(this.sink);
    this.sink.connect(this.ctx!.destination);
    this.node = node;
    this.mode = "scriptprocessor";
  }

  private handleChunk(chunk: Float32Array) {
    if (!this.active) return;
    if (!chunk || !chunk.length) return;
    this.samples += chunk.length;
    let pk = 0;
    for (let i = 0; i < chunk.length; i += 2) {
      const v = Math.abs(chunk[i]);
      if (v > pk) pk = v;
    }
    if (pk > this.peak) this.peak = pk;
    const level = Math.min(1, Math.max(0, (20 * Math.log10(this.peak + 1e-6) + 60) / 60));
    this.onLevel(level);

    // اگر ۲ ثانیهٔ اول با میکروفون «خام» تقریباً سکوت بود، با پردازش پیش‌فرض مرورگر دوباره باز می‌شود
    // (روی iOS/WebKit هرگز: getUserMedia دوباره وسط ضبط می‌تواند پنجرهٔ اجازه را باز کند)
    if (
      this.autoFallback &&
      this.raw &&
      !this.switching &&
      !this.webkit &&
      this.samples >= 32000 &&
      this.peak < 0.001
    ) {
      this.switching = true;
      void this.restartProcessed();
    }
    this.onChunk(chunk);
  }

  private async restartProcessed() {
    if (this.webkit) return;
    try {
      try {
        this.source?.disconnect();
      } catch {
        /* ignore */
      }
      try {
        if (this.node) {
          if ("port" in this.node) (this.node as AudioWorkletNode).port.onmessage = null;
          (this.node as ScriptProcessorNode).onaudioprocess = null;
          this.node.disconnect();
        }
      } catch {
        /* ignore */
      }
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      await this.attach(stream, false);
      this.onNotice("switched-to-processed");
    } catch (err) {
      console.warn("بازکردن مجدد میکروفون با پردازش پیش‌فرض ناموفق بود:", err);
    }
  }

  stop() {
    this.active = false;
    try {
      if (this.node) {
        if ("port" in this.node) (this.node as AudioWorkletNode).port.onmessage = null;
        (this.node as ScriptProcessorNode).onaudioprocess = null;
        this.node.disconnect();
      }
    } catch {
      /* ignore */
    }
    try {
      this.source?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      this.sink?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      this.stream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      if (this.ctx && this.ctx.state !== "closed") void this.ctx.close();
    } catch {
      /* ignore */
    }
    this.node = null;
    this.source = null;
    this.sink = null;
    this.stream = null;
    this.ctx = null;
    if (this.workletUrl) {
      try {
        URL.revokeObjectURL(this.workletUrl);
      } catch {
        /* ignore */
      }
      this.workletUrl = null;
    }
    this.workletAdded = false;
  }
}

/* ---------- کمکی‌های صوتی ---------- */

export function concatFloat32(chunks: Float32Array[]): Float32Array {
  let n = 0;
  for (const c of chunks) n += c.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

const MAX_FILE_SECONDS = 45 * 60;

export async function decodeAudioFile(file: Blob): Promise<{ pcm: Float32Array; durationSec: number }> {
  const arrayBuf = await file.arrayBuffer();
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  let decoded: AudioBuffer;
  const tmp = new AC();
  try {
    decoded = await tmp.decodeAudioData(arrayBuf);
  } catch {
    throw new Error(t("err.decodeAudio"));
  } finally {
    try {
      void tmp.close();
    } catch {
      /* ignore */
    }
  }
  if (decoded.duration > MAX_FILE_SECONDS) {
    throw new Error(t("err.audioTooLong"));
  }
  const length = Math.max(1, Math.ceil(decoded.duration * 16000));
  const OAC = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const off = new OAC(1, length, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return { pcm: rendered.getChannelData(0).slice(), durationSec: decoded.duration };
}

export function encodeWav(chunks: Float32Array | Float32Array[]): Blob {
  const all = chunks instanceof Float32Array ? chunks : concatFloat32(chunks);
  const n = all.length;
  const buffer = new ArrayBuffer(44 + 2 * n);
  const b = new DataView(buffer);
  const writeStr = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  b.setUint32(4, 36 + 2 * n, true);
  writeStr(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true);
  b.setUint32(28, 32000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  writeStr(36, "data");
  b.setUint32(40, 2 * n, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, all[i]));
    b.setInt16(o, v * 32767, true);
    o += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}
