// کنترلر دیکته (ضبط زنده + پاس دوم با دقت بالاتر) که هم توسط تب یادداشت‌ها
// و هم توسط مودال دیکتهٔ تسک‌ها/ریمایندرها استفاده می‌شود.

import { engine, MODEL_PACKS, getModelInfo } from './engine.js';
import { MicRecorder, concatFloat32 } from './recorder.js';

// تبدیل آرایهٔ کلمه‌های TinyASR به متن (با احترام به join و شکست خط)
export function wordsToText(words) {
  let out = '';
  for (const w of words || []) {
    const t = w && w.text != null ? String(w.text) : '';
    if (!t) continue;
    if (t === '\n' || t === '\n\n') {
      out += t;
      continue;
    }
    if (out && !out.endsWith('\n') && !out.endsWith(' ') && !w.join) out += ' ';
    out += t;
  }
  return out;
}

export class DictationController {
  constructor(appEngine = engine) {
    this.engine = appEngine;
    this.active = false;
    this.starting = false;
    this.chunks = [];
    this.committed = [];
    this.partial = { open: [], tail: [] };
    this.mic = null;
    this.listeners = {};
    this.startedAt = 0;
    this._stopPromise = null;
    this._token = 0;

    this.engine.onEvents = (ev) => this._onEvents(ev || []);
    this.engine.onError = (err) => {
      if (this.active || this.starting) {
        this.listeners.onError?.(err.message || String(err));
      }
    };
  }

  get isBusy() {
    return this.active || this.starting;
  }

  currentText() {
    return wordsToText([...this.committed, ...this.partial.open, ...this.partial.tail]);
  }

  _onEvents(ev) {
    let changed = false;
    for (const e of ev) {
      if (!e || !e.type) continue;
      if (e.type === 'commit') {
        this.committed.push(...(e.words || []));
        this.partial = { open: [], tail: [] };
        changed = true;
      } else if (e.type === 'replace') {
        this.committed.splice(0, this.committed.length, ...(e.words || []));
        this.partial = { open: [], tail: [] };
        changed = true;
      } else if (e.type === 'partial') {
        this.partial = { open: e.open || [], tail: e.tail || [] };
        changed = true;
      }
    }
    if (changed) this.listeners.onPartial?.(this.currentText());
  }

  /**
   * شروع ضبط. اگر مدل هنوز دانلود نشده باشد، ابتدا دانلود می‌شود و شروع ضبط به یک لمس دوباره موکول می‌شود.
   * @param {object} opts { packId, lang, onState, onPartial, onLevel, onError }
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async start(opts) {
    const { packId, lang, onState = () => {}, onPartial = () => {}, onLevel = () => {}, onError = () => {} } = opts || {};
    if (this.isBusy) return { ok: false, reason: 'busy' };
    const pack = MODEL_PACKS[packId];
    if (!pack) {
      onError('بستهٔ مدل انتخاب‌شده معتبر نیست.');
      return { ok: false, reason: 'bad-pack' };
    }
    this.listeners = { onState, onPartial, onLevel, onError };
    this.starting = true;
    const token = ++this._token;
    onState({ phase: 'preparing' });
    try {
      await this.engine.init();
      if (token !== this._token) {
        this.starting = false;
        return { ok: false, reason: 'cancelled' };
      }
      const wasLoaded = this.engine.isModelLoaded(packId);
      if (!wasLoaded) {
        const info = await getModelInfo(packId);
        if (token !== this._token) {
          this.starting = false;
          return { ok: false, reason: 'cancelled' };
        }
        if (!info.cached) {
          onState({ phase: 'downloading', loaded: 0, total: pack.size, percent: 0 });
          await this.engine.ensureModel(packId, {
            onProgress: (p) => onState({ phase: 'downloading', ...p }),
          });
          this.starting = false;
          if (token !== this._token) return { ok: false, reason: 'cancelled' };
          onState({ phase: 'model-ready' });
          return { ok: false, reason: 'model-downloaded' };
        }
        onState({ phase: 'loading-model' });
        await this.engine.ensureModel(packId);
        if (token !== this._token) {
          this.starting = false;
          return { ok: false, reason: 'cancelled' };
        }
      }
      // از این پس ضبط واقعاً شروع می‌شود
      this.chunks = [];
      this.committed = [];
      this.partial = { open: [], tail: [] };
      this.mic = new MicRecorder({
        onChunk: (chunk) => this._onChunk(chunk),
        onLevel: (level) => this.listeners.onLevel?.(level),
        onNotice: (kind) => {
          if (kind === 'switched-to-processed') {
            this.listeners.onState?.({ phase: 'listening', notice: 'mic-processed' });
          }
        },
      });
      try {
        await this.mic.start();
      } catch (err) {
        this.mic = null;
        this.starting = false;
        if (token !== this._token) return { ok: false, reason: 'cancelled' };
        onError(err.message || String(err));
        return { ok: false, reason: 'mic' };
      }
      if (token !== this._token) {
        try { this.mic?.stop(); } catch { /* بی‌اهمیت */ }
        this.mic = null;
        this.starting = false;
        return { ok: false, reason: 'cancelled' };
      }
      this.engine.startSession(pack.file, lang);
      this.startedAt = Date.now();
      this.active = true;
      this.starting = false;
      onState({ phase: 'listening' });
      return { ok: true };
    } catch (err) {
      this.starting = false;
      try { this.mic?.stop(); } catch { /* بی‌اهمیت */ }
      this.mic = null;
      this.active = false;
      if (token !== this._token) return { ok: false, reason: 'cancelled' };
      onError((err && err.message) || String(err));
      return { ok: false, reason: 'error' };
    }
  }

  _onChunk(chunk) {
    if (!this.active) return;
    this.chunks.push(chunk.slice());
    try {
      this.engine.pushAudio(chunk);
    } catch (err) {
      console.warn('ارسال صدا به موتور ناموفق بود:', err);
    }
  }

  /**
   * توقف ضبط و برگرداندن متن زنده و کل صدای ضبط‌شده
   * @returns {Promise<{liveText:string, chunks:Float32Array[], pcm:Float32Array, durationSec:number}>}
   */
  async stop() {
    this._token++; // شروع در جریان (در حال آماده‌سازی) را لغو می‌کند
    if (!this.active && !this.starting) {
      return { liveText: '', chunks: [], pcm: new Float32Array(0), durationSec: 0 };
    }
    this.active = false;
    this.starting = false;
    const mic = this.mic;
    this.mic = null;
    try { mic?.stop(); } catch { /* بی‌اهمیت */ }
    try {
      if (this.engine.ready && this.engine.worker) await this.engine.stopSession();
    } catch (err) {
      console.warn('توقف نشست ضبط با خطا مواجه شد:', err);
    }
    const liveText = this.currentText().trim();
    const chunks = this.chunks;
    this.chunks = [];
    const pcm = concatFloat32(chunks);
    return {
      liveText,
      chunks,
      pcm,
      durationSec: pcm.length / 16000,
    };
  }

  /**
   * پاس دوم: رونویسی کل صدای ضبط‌شده با مدل تمام‌متن (دقت بالاتر، beam پیش‌فرض کتابخانه)
   * @returns {Promise<{text:string, words:any[], lang:string, rtf:number}>}
   */
  async refine(pcm, packId, lang, { onProgress = null } = {}) {
    const pack = MODEL_PACKS[packId];
    if (!pack) throw new Error('بستهٔ مدل نامعتبر است.');
    const copy = pcm.slice();
    const res = await this.engine.transcribePcm(pack.file, lang, copy, {
      onPiece: (piece) => {
        if (typeof piece.progress === 'number') onProgress?.(piece.progress);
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

export const dictation = new DictationController(engine);
