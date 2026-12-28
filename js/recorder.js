// ضبط میکروفون با نرخ نمونه‌برداری ۱۶ کیلوهرتز مونو و رمزگشایی فایل‌های صوتی
// (AudioWorklet با بازنمونه‌برداری خطی؛ برای مرورگرهای قدیمی‌تر ScriptProcessor جایگزین می‌شود)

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
  constructor(ratio) {
    this.r = ratio;
    this.t = 0;
    this.prev = 0;
    this.q = 0;
    this.out = [];
  }

  process(c) {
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

function micErrorMessage(err) {
  const name = err && err.name ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'دسترسی به میکروفون داده نشد. در تنظیمات مرورگر یا گوشی اجازهٔ میکروفون را برای این برنامه فعال کن.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'میکروفونی روی این دستگاه پیدا نشد.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'میکروفون در دسترس نیست؛ ممکن است برنامهٔ دیگری از آن استفاده کند.';
  }
  return 'خطای میکروفون: ' + ((err && err.message) || 'نامشخص');
}

export class MicRecorder {
  /**
   * @param {object} opts
   * @param {(chunk: Float32Array) => void} opts.onChunk قطعه‌های ۴۰ میلی‌ثانیه‌ای ۱۶ کیلوهرتز
   * @param {(peak: number) => void} [opts.onLevel] سطح صدا (۰ تا ۱) برای نمایشگر
   * @param {(kind: string) => void} [opts.onNotice]
   * @param {boolean} [opts.autoFallback] اگر میکروفون خام سکوت بدهد، با پردازش پیش‌فرض مرورگر دوباره باز شود
   */
  constructor(opts = {}) {
    this.onChunk = opts.onChunk || (() => {});
    this.onLevel = opts.onLevel || (() => {});
    this.onNotice = opts.onNotice || (() => {});
    this.autoFallback = opts.autoFallback !== false;
    this.stream = null;
    this.ctx = null;
    this.source = null;
    this.node = null;
    this.sink = null;
    this.mode = null;
    this.active = false;
    this.raw = true;
    this.peak = 0;
    this.samples = 0;
    this._switching = false;
    this._startedRaw = true;
    this._workletUrl = null;
    this._workletAdded = false;
    this._forceScriptProcessor = false;
  }

  async start() {
    if (this.active) return;
    this.active = true;
    this.samples = 0;
    this.peak = 0;
    this._switching = false;
    this._startedRaw = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (err) {
      // برخی دستگاه‌ها/مرورگرها با محدودیت‌های خام مشکل دارند؛ با تنظیمات پیش‌فرض دوباره تلاش می‌شود
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this._startedRaw = false;
      } catch (err2) {
        this.active = false;
        throw new Error(micErrorMessage(err2));
      }
    }
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch { /* با اولین لمس از سر گرفته می‌شود */ }
    }
    await this._attach(stream, this._startedRaw);
  }

  async _attach(stream, raw) {
    this.stream = stream;
    this.raw = raw;
    this.source = this.ctx.createMediaStreamSource(stream);
    const onChunk = (chunk) => this._handleChunk(chunk);

    if (this.ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined' && !this._forceScriptProcessor) {
      try {
        if (!this._workletUrl) {
          this._workletUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'text/javascript' }));
        }
        if (!this._workletAdded) {
          await this.ctx.audioWorklet.addModule(this._workletUrl);
          this._workletAdded = true;
        }
        this.node = new AudioWorkletNode(this.ctx, 'pcm16k-processor');
        this.node.port.onmessage = (ev) => onChunk(ev.data);
        this.source.connect(this.node);
        this.mode = 'worklet';
        return;
      } catch (err) {
        console.warn('AudioWorklet در دسترس نبود؛ ScriptProcessor جایگزین می‌شود:', err);
        this._forceScriptProcessor = true;
        try { this.source.disconnect(); } catch { /* بی‌اهمیت */ }
      }
    }

    // جایگزین: ScriptProcessorNode
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    const resampler = new StreamResampler(this.ctx.sampleRate / 16000);
    this.node.onaudioprocess = (ev) => {
      const ch = ev.inputBuffer.getChannelData(0);
      const out = resampler.process(ch);
      if (out) onChunk(out);
    };
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0; // بی‌صدا، فقط برای فعال ماندن پردازش
    this.source.connect(this.node);
    this.node.connect(this.sink);
    this.sink.connect(this.ctx.destination);
    this.mode = 'scriptprocessor';
  }

  _handleChunk(chunk) {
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
    if (this.autoFallback && this.raw && !this._switching && this.samples >= 32000 && this.peak < 0.001) {
      this._switching = true;
      this._restartProcessed();
    }
    this.onChunk(chunk);
  }

  async _restartProcessed() {
    try {
      try { this.source.disconnect(); } catch { /* بی‌اهمیت */ }
      try { this.node.port.onmessage = null; this.node.onaudioprocess = null; this.node.disconnect(); } catch { /* بی‌اهمیت */ }
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      await this._attach(stream, false);
      this.onNotice('switched-to-processed');
    } catch (err) {
      console.warn('بازکردن مجدد میکروفون با پردازش پیش‌فرض ناموفق بود:', err);
    }
  }

  stop() {
    this.active = false;
    try { if (this.node) { this.node.port && (this.node.port.onmessage = null); this.node.onaudioprocess = null; this.node.disconnect(); } } catch { /* بی‌اهمیت */ }
    try { if (this.source) this.source.disconnect(); } catch { /* بی‌اهمیت */ }
    try { if (this.sink) this.sink.disconnect(); } catch { /* بی‌اهمیت */ }
    try { if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); } catch { /* بی‌اهمیت */ }
    try { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close(); } catch { /* بی‌اهمیت */ }
    this.node = null;
    this.source = null;
    this.sink = null;
    this.stream = null;
    this.ctx = null;
    if (this._workletUrl) {
      try { URL.revokeObjectURL(this._workletUrl); } catch { /* بی‌اهمیت */ }
      this._workletUrl = null;
    }
    this._workletAdded = false;
  }
}

/* ---------- کمکی‌های صوتی ---------- */

export function concatFloat32(chunks) {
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

// رمزگشایی هر فایل صوتی/تصویری قابل پخش در مرورگر و تبدیل به PCM مونو ۱۶ کیلوهرتز
export async function decodeAudioFile(file) {
  const arrayBuf = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  let decoded;
  const tmp = new AC();
  try {
    decoded = await tmp.decodeAudioData(arrayBuf);
  } catch (err) {
    throw new Error('رمزگشایی فایل صوتی ناموفق بود؛ فرمت آن پشتیبانی نمی‌شود یا فایل خراب است.');
  } finally {
    try { tmp.close(); } catch { /* بی‌اهمیت */ }
  }
  if (decoded.duration > MAX_FILE_SECONDS) {
    throw new Error('فایل بیش از حد طولانی است (حداکثر ۴۵ دقیقه).');
  }
  const length = Math.max(1, Math.ceil(decoded.duration * 16000));
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new OAC(1, length, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return { pcm: rendered.getChannelData(0).slice(), durationSec: decoded.duration };
}

// خروجی WAV 16kHz مونو 16 بیتی از قطعه‌های ضبط‌شده
export function encodeWav(chunks) {
  const all = chunks instanceof Float32Array ? chunks : concatFloat32(chunks);
  const n = all.length;
  const buffer = new ArrayBuffer(44 + 2 * n);
  const b = new DataView(buffer);
  const writeStr = (o, t) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  b.setUint32(4, 36 + 2 * n, true);
  writeStr(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true);
  b.setUint32(28, 32000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  writeStr(36, 'data');
  b.setUint32(40, 2 * n, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, all[i]));
    b.setInt16(o, v * 32767, true);
    o += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
