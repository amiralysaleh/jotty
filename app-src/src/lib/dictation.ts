// کنترلر دیکته (ضبط زنده + پاس دوم با دقت بالاتر) روی موتور واقعی TinyASR

import { engine, getModelInfo, getPack } from "./tinyasr";
import { MicRecorder, concatFloat32 } from "./recorder";
import { t } from "./i18n";
import type { DownloadState } from "./types";

export interface AsrWord {
  text?: string;
  join?: boolean;
  [k: string]: unknown;
}

/** تبدیل آرایهٔ کلمه‌های TinyASR به متن (با احترام به join و شکست خط) */
export function wordsToText(words: AsrWord[]): string {
  let out = "";
  for (const w of words || []) {
    const t = w && w.text != null ? String(w.text) : "";
    if (!t) continue;
    if (t === "\n" || t === "\n\n") {
      out += t;
      continue;
    }
    if (out && !out.endsWith("\n") && !out.endsWith(" ") && !w.join) out += " ";
    out += t;
  }
  return out;
}

export type DictationPhase =
  | "preparing"
  | "downloading"
  | "loading-model"
  | "listening"
  | "error";

export interface DictationStateEvent {
  phase: DictationPhase;
  loaded?: number;
  total?: number;
  percent?: number;
  notice?: string;
}

export interface StartOptions {
  packId: string;
  lang: string;
  onState?: (ev: DictationStateEvent) => void;
  onPartial?: (fullText: string) => void;
  onLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

export class DictationController {
  active = false;
  starting = false;
  private chunks: Float32Array[] = [];
  private committed: AsrWord[] = [];
  private partial: { open: AsrWord[]; tail: AsrWord[] } = { open: [], tail: [] };
  private mic: MicRecorder | null = null;
  private listeners: Required<Pick<StartOptions, "onState" | "onPartial" | "onLevel" | "onError">> = {
    onState: () => {},
    onPartial: () => {},
    onLevel: () => {},
    onError: () => {},
  };
  startedAt = 0;
  private token = 0;

  constructor() {
    engine.onEvents = (ev) => this.onEvents(ev || []);
    engine.onError = (err) => {
      if (this.active || this.starting) this.listeners.onError(err.message || String(err));
    };
  }

  get isBusy() {
    return this.active || this.starting;
  }

  finalText(): string {
    return wordsToText(this.committed);
  }

  interimText(): string {
    return wordsToText([...this.partial.open, ...this.partial.tail]);
  }

  currentText(): string {
    return wordsToText([...this.committed, ...this.partial.open, ...this.partial.tail]);
  }

  private onEvents(ev: any[]) {
    let changed = false;
    for (const e of ev) {
      if (!e || !e.type) continue;
      if (e.type === "commit") {
        this.committed.push(...(e.words || []));
        this.partial = { open: [], tail: [] };
        changed = true;
      } else if (e.type === "replace") {
        this.committed.splice(0, this.committed.length, ...(e.words || []));
        this.partial = { open: [], tail: [] };
        changed = true;
      } else if (e.type === "partial") {
        this.partial = { open: e.open || [], tail: e.tail || [] };
        changed = true;
      }
    }
    if (changed) this.listeners.onPartial(this.currentText());
  }

  /**
   * شروع ضبط. اگر مدل هنوز دانلود نشده باشد، ابتدا دانلود می‌شود و نتیجه model-downloaded برمی‌گردد.
   */
  async start(opts: StartOptions): Promise<{ ok: boolean; reason?: string }> {
    const pack = getPack(opts.packId);
    const onState = opts.onState || (() => {});
    const onPartial = opts.onPartial || (() => {});
    const onLevel = opts.onLevel || (() => {});
    const onError = opts.onError || (() => {});
    if (this.isBusy) return { ok: false, reason: "busy" };
    if (!pack) {
      onError(t("err.badPack"));
      return { ok: false, reason: "bad-pack" };
    }
    this.listeners = { onState, onPartial, onLevel, onError };
    this.starting = true;
    const token = ++this.token;
    onState({ phase: "preparing" });
    try {
      await engine.init();
      if (token !== this.token) {
        this.starting = false;
        return { ok: false, reason: "cancelled" };
      }
      const wasLoaded = engine.isModelLoaded(pack.id);
      if (!wasLoaded) {
        const info = await getModelInfo(pack.id);
        if (token !== this.token) {
          this.starting = false;
          return { ok: false, reason: "cancelled" };
        }
        if (!info.cached) {
          onState({ phase: "downloading", loaded: 0, total: pack.size, percent: 0 });
          await engine.ensureModel(pack.id, {
            onProgress: (p: DownloadState) =>
              onState({ phase: "downloading", loaded: p.loaded, total: p.total, percent: p.percent }),
          });
          this.starting = false;
          if (token !== this.token) return { ok: false, reason: "cancelled" };
          onState({ phase: "preparing" });
          return { ok: false, reason: "model-downloaded" };
        }
        onState({ phase: "loading-model" });
        await engine.ensureModel(pack.id);
        if (token !== this.token) {
          this.starting = false;
          return { ok: false, reason: "cancelled" };
        }
      }
      this.chunks = [];
      this.committed = [];
      this.partial = { open: [], tail: [] };
      this.mic = new MicRecorder({
        onChunk: (chunk) => this.onChunk(chunk),
        onLevel: (level) => this.listeners.onLevel(level),
        onNotice: (kind) => {
          if (kind === "switched-to-processed") {
            this.listeners.onState({ phase: "listening", notice: "mic-processed" });
          }
        },
      });
      try {
        await this.mic.start();
      } catch (err) {
        this.mic = null;
        this.starting = false;
        if (token !== this.token) return { ok: false, reason: "cancelled" };
        onError((err as Error).message || String(err));
        return { ok: false, reason: "mic" };
      }
      if (token !== this.token) {
        try {
          this.mic?.stop();
        } catch {
          /* ignore */
        }
        this.mic = null;
        this.starting = false;
        return { ok: false, reason: "cancelled" };
      }
      const lang = opts.lang || pack.defaultLang || "";
      engine.startSession(pack.file, lang);
      this.startedAt = Date.now();
      this.active = true;
      this.starting = false;
      onState({ phase: "listening" });
      return { ok: true };
    } catch (err) {
      this.starting = false;
      try {
        this.mic?.stop();
      } catch {
        /* ignore */
      }
      this.mic = null;
      this.active = false;
      if (token !== this.token) return { ok: false, reason: "cancelled" };
      onError(err instanceof Error ? err.message : String(err));
      return { ok: false, reason: "error" };
    }
  }

  private onChunk(chunk: Float32Array) {
    if (!this.active) return;
    this.chunks.push(chunk.slice());
    try {
      engine.pushAudio(chunk);
    } catch (err) {
      console.warn("ارسال صدا به موتور ناموفق بود:", err);
    }
  }

  /** توقف ضبط و برگرداندن متن زنده و کل صدای ضبط‌شده */
  async stop(): Promise<{ liveText: string; chunks: Float32Array[]; pcm: Float32Array; durationSec: number }> {
    this.token++;
    if (!this.active && !this.starting) {
      return { liveText: "", chunks: [], pcm: new Float32Array(0), durationSec: 0 };
    }
    this.active = false;
    this.starting = false;
    const mic = this.mic;
    this.mic = null;
    try {
      mic?.stop();
    } catch {
      /* ignore */
    }
    try {
      if (engine.ready && engine.worker) await engine.stopSession();
    } catch (err) {
      console.warn("توقف نشست ضبط با خطا مواجه شد:", err);
    }
    const liveText = this.currentText().trim();
    const chunks = this.chunks;
    this.chunks = [];
    const pcm = concatFloat32(chunks);
    return { liveText, chunks, pcm, durationSec: pcm.length / 16000 };
  }

  /**
   * پاس دوم: رونویسی کل صدای ضبط‌شده با دقت بالاتر.
   * beam را از تنظیمات «دقت بازبینی نهایی» می‌گیرد (۴ استاندارد / ۸ دقیق)؛ پیش‌فرض کتابخانه ۴ است.
   */
  async refine(
    pcm: Float32Array,
    packId: string,
    lang: string,
    {
      beam,
      onProgress = null,
      onPreview = null,
    }: {
      beam?: number;
      onProgress?: ((p: number) => void) | null;
      onPreview?: ((text: string) => void) | null;
    } = {},
  ) {
    const pack = getPack(packId);
    if (!pack) throw new Error(t("err.badPackShort"));
    const copy = pcm.slice();
    const acc: AsrWord[] = [];
    let lastPreview = "";
    let lastProgress = -1;
    const res = await engine.transcribePcm(pack.file, lang || pack.defaultLang || "", copy, {
      beam,
      onPiece: (piece) => {
        if (Array.isArray(piece.words) && piece.words.length) {
          acc.push(...piece.words);
          const text = wordsToText(acc).trim();
          if (text && text !== lastPreview) {
            lastPreview = text;
            onPreview?.(text);
          }
        }
        if (typeof piece.progress === "number" && piece.progress !== lastProgress) {
          lastProgress = piece.progress;
          onProgress?.(piece.progress);
        }
      },
    });
    return {
      text: wordsToText(res.words).trim(),
      words: res.words,
      lang: res.lang || lang,
      rtf: res.rtf,
    };
  }
}

export const dictation = new DictationController();
