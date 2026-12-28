// موتور تشخیص گفتار TinyASR: مدیریت مدل‌ها (دانلود، بررسی چکسام، ذخیره در Cache Storage،
// وارد کردن فایل محلی) و ارتباط با Web Worker واقعی وب‌اسمبلی.

import { formatMB, faNum } from './util.js';

export const MODEL_CACHE = 'tinyasr-models-v1';
const CACHE_PREFIX = '__tinyasr_model_cache__/';

const MODEL_DIR_HF = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/';
// آینه‌های جایگزین (در صورت مسدود بودن HuggingFace در شبکهٔ کاربر امتحان می‌شوند)
export const MODEL_MIRRORS = [
  MODEL_DIR_HF,
  'https://hf-mirror.com/TelegramMessenger/TinyASR/resolve/main/models/',
];

export const MODEL_PACKS = {
  'en-fa': {
    id: 'en-fa',
    file: 'en-fa.tzf',
    gzName: 'en-fa.tzf.gz',
    size: 30111631, // 30.1 مگابایت
    sha256: '026ec5da9f9eede7619f2c18e1fe2766a389dd6368f998572d2edc7cb9e36411',
    title: 'فارسی + انگلیسی (en-fa)',
    short: 'دوزبانه — پیشنهادی؛ مناسب اصطلاحات فنی انگلیسی داخل جمله فارسی',
    langs: [
      { code: 'fa', label: 'فارسی' },
      { code: 'en', label: 'English' },
    ],
    defaultLang: 'fa',
  },
  fa: {
    id: 'fa',
    file: 'fa.tzf',
    gzName: 'fa.tzf.gz',
    size: 35815690, // 35.8 مگابایت
    sha256: '88dce8f9af55e337f325834222808017fe5764a35e5a8ac52375b4779808e71f',
    title: 'فارسی تک‌زبانه (fa)',
    short: 'مدل اختصاصی فارسی v2 — فقط زبان فارسی (۳۵٫۸ مگابایت)',
    langs: [{ code: 'fa', label: 'فارسی' }],
    defaultLang: 'fa',
  },
};

export const MODEL_IDS = Object.keys(MODEL_PACKS);

// دارایی‌های کوچک موتور که همراه برنامه بسته‌بندی شده‌اند (بدون نیاز به دانلود اولیه)
export const BUNDLED_ASSETS = {
  vad: {
    name: 'silero_vad.onnx.gz',
    fileName: 'silero_vad.onnx.gz',
    url: 'vendor/tinyasr/silero_vad.onnx.gz',
    size: 1936861,
    sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
    label: 'تشخیص فعالیت صوتی Silero VAD',
  },
  para: {
    name: 'tinypar.tpar.gz',
    fileName: 'tinypar.tpar.gz',
    url: 'vendor/tinyasr/tinypar.tpar.gz',
    size: 714826,
    sha256: 'cc84c450dd4e4fd84932e09f1e4154cced22ce2026a2e949d26ceeca072a4d50',
    label: 'بخش‌بندی پاراگراف tinypar',
  },
};

function cacheAvailable() {
  return typeof caches !== 'undefined' && !!caches.open;
}

function cacheKey(name) {
  return new URL(`./${CACHE_PREFIX}${name}`, document.baseURI).href;
}

async function openModelCache() {
  if (!cacheAvailable()) throw new Error('Cache Storage در این مرورگر در دسترس نیست (به HTTPS یا localhost نیاز است).');
  return caches.open(MODEL_CACHE);
}

/* ---------- کمکی‌های باینری ---------- */

async function sha256Hex(buf) {
  if (!(globalThis.crypto && crypto.subtle && crypto.subtle.digest)) return null;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function gunzipIfNeeded(buf) {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (buf.byteLength < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('مرورگر شما از بازکردن gzip در مرورگر (DecompressionStream) پشتیبانی نمی‌کند؛ Safari 16.4 یا جدیدتر لازم است.');
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

/* ---------- حافظهٔ مدل‌ها ---------- */

async function getCachedResponse(name) {
  if (!cacheAvailable()) return null;
  try {
    const cache = await caches.open(MODEL_CACHE);
    return (await cache.match(cacheKey(name))) || null;
  } catch {
    return null;
  }
}

export async function getModelInfo(packId) {
  const pack = MODEL_PACKS[packId];
  if (!pack) return { cached: false, size: pack?.size || 0 };
  const res = await getCachedResponse(pack.gzName);
  if (!res) return { cached: false, size: pack.size, expectedSize: pack.size };
  const size = Number(res.headers.get('X-TinyASR-Size')) || pack.size;
  const plain = res.headers.get('X-TinyASR-Plain') === '1';
  const source = res.headers.get('X-TinyASR-Source') || 'cache';
  return { cached: true, size, expectedSize: pack.size, plain, source };
}

async function storeModel(name, bytes, meta) {
  const cache = await openModelCache();
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const headers = {
    'Content-Type': meta.contentType || 'application/octet-stream',
    'Content-Length': String(bytes.byteLength),
    'X-TinyASR-Size': String(bytes.byteLength),
    'X-TinyASR-Plain': meta.plain ? '1' : '0',
    'X-TinyASR-Source': meta.source || 'unknown',
    'X-TinyASR-StoredAt': new Date().toISOString(),
  };
  await cache.put(cacheKey(name), new Response(blob, { status: 200, headers }));
}

async function readCachedBytes(name) {
  const res = await getCachedResponse(name);
  if (!res) return null;
  return await res.arrayBuffer();
}

export async function readModelUncompressed(packId) {
  const pack = MODEL_PACKS[packId];
  const buf = await readCachedBytes(pack.gzName);
  if (!buf) throw new Error('مدل ' + pack.title + ' هنوز دانلود نشده است.');
  return await gunzipIfNeeded(buf);
}

/* ---------- دانلود مدل ---------- */

export async function downloadModel(packId, { onProgress = null } = {}) {
  const pack = MODEL_PACKS[packId];
  let lastErr = null;
  for (const base of MODEL_MIRRORS) {
    try {
      const url = base + pack.gzName;
      onProgress?.({ phase: 'connecting', loaded: 0, total: pack.size, percent: 0, mirror: base });
      const res = await fetch(url, { mode: 'cors', cache: 'no-store', credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('content-length')) || pack.size;
      const reader = res.body.getReader();
      const parts = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        loaded += value.length;
        onProgress?.({
          phase: 'downloading',
          loaded,
          total,
          percent: total > 0 ? Math.min(1, loaded / total) : 0,
          mirror: base,
        });
      }
      const buf = await new Blob(parts).arrayBuffer();
      if (buf.byteLength !== pack.size) {
        throw new Error(`حجم فایل دریافت‌شده (${formatMB(buf.byteLength)}) با مقدار مورد انتظار (${formatMB(pack.size)}) برابر نیست`);
      }
      onProgress?.({ phase: 'verifying', loaded: pack.size, total: pack.size, percent: 1, mirror: base });
      const digest = await sha256Hex(buf);
      if (pack.sha256 && digest && digest !== pack.sha256) {
        throw new Error('بررسی سلامت فایل (SHA-256) ناموفق بود؛ دانلود ناقص یا خراب است.');
      }
      await storeModel(pack.gzName, new Uint8Array(buf), {
        source: base,
        plain: false,
        contentType: 'application/gzip',
      });
      onProgress?.({ phase: 'done', loaded: pack.size, total: pack.size, percent: 1, mirror: base });
      return { packId, size: pack.size, mirror: base };
    } catch (err) {
      lastErr = err;
      console.warn('دانلود از', base, 'ناموفق:', err);
    }
  }
  const detail = lastErr && lastErr.message ? ` (${lastErr.message})` : '';
  throw new Error('دانلود مدل از همهٔ منابع ناموفق بود' + detail + ' — می‌توانی فایل مدل را از دستگاه وارد کنی.');
}

/* ---------- وارد کردن فایل مدل از دستگاه ---------- */

export async function importModelFile(packId, file, { onProgress = null } = {}) {
  const pack = MODEL_PACKS[packId];
  if (!file) throw new Error('فایلی انتخاب نشده است.');
  onProgress?.({ phase: 'reading', loaded: 0, total: file.size, percent: 0 });
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isGz = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  onProgress?.({ phase: 'verifying', loaded: file.size, total: file.size, percent: 0.6 });
  let head;
  if (isGz) {
    const plain = await gunzipIfNeeded(buf.slice(0));
    head = new Uint8Array(plain, 0, Math.min(4, plain.byteLength));
  } else {
    head = bytes.subarray(0, Math.min(4, bytes.length));
  }
  const magic = String.fromCharCode(...head);
  if (!magic.startsWith('TZF')) {
    throw new Error('این فایل یک مدل معتبر TinyASR نیست (فایل‌های مدل با TZF شروع می‌شوند). فایل «' + pack.gzName + '» یا «' + pack.file + '» را انتخاب کن.');
  }
  await storeModel(pack.gzName, bytes, {
    source: 'local:' + (file.name || pack.gzName),
    plain: !isGz,
    contentType: isGz ? 'application/gzip' : 'application/octet-stream',
  });
  onProgress?.({ phase: 'done', loaded: bytes.byteLength, total: bytes.byteLength, percent: 1 });
  return { size: bytes.byteLength, plain: !isGz };
}

export async function deleteModel(packId) {
  const pack = MODEL_PACKS[packId];
  if (!cacheAvailable()) return;
  try {
    const cache = await caches.open(MODEL_CACHE);
    await cache.delete(cacheKey(pack.gzName));
  } catch (err) {
    console.warn('حذف مدل از حافظه ناموفق بود:', err);
  }
  engine.forgetModel(pack.file);
}

/* ---------- دارایی‌های همراه برنامه (VAD و tinypar) ---------- */

async function loadBundledAsset(asset) {
  // ۱) نسخهٔ واردشده در حافظهٔ مدل‌ها (در صورت وجود)
  const cached = await readCachedBytes(asset.name);
  if (cached) return await gunzipIfNeeded(cached);
  // ۲) نسخهٔ بسته‌بندی‌شده همراه برنامه
  try {
    const res = await fetch(new URL(asset.url, document.baseURI));
    if (res.ok) {
      const buf = await res.arrayBuffer();
      return await gunzipIfNeeded(buf);
    }
  } catch (err) {
    console.warn('دارایی همراه برنامه در دسترس نبود:', asset.name, err);
  }
  // ۳) دانلود از منابع مدل
  let lastErr = null;
  for (const base of MODEL_MIRRORS) {
    try {
      const res = await fetch(base + asset.name, { mode: 'cors', cache: 'no-store', credentials: 'omit' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      await storeModel(asset.name, new Uint8Array(buf), {
        source: base,
        plain: false,
        contentType: 'application/gzip',
      });
      return await gunzipIfNeeded(buf);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error('دریافت ' + asset.label + ' ناموفق بود: ' + (lastErr?.message || 'خطای نامشخص'));
}

export function loadVadBuffer() {
  return loadBundledAsset(BUNDLED_ASSETS.vad);
}

export function loadParaBuffer() {
  return loadBundledAsset(BUNDLED_ASSETS.para);
}

/* ---------- کلاس موتور ---------- */

function cleanWorkerError(text) {
  const first = String(text || '').split('\n')[0];
  return first.replace(/^Error:\s*/, '') || 'خطای نامشخص در موتور تشخیص گفتار';
}

class TinyAsrEngine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.wasmKind = null;
    this.version = null;
    this.loadedFiles = new Set();
    this.loadPromises = new Map();
    this._loadWaiters = new Map();
    this._stopWaiter = null;
    this._fileWaiter = null;
    this._readyResolve = null;
    this._readyReject = null;
    this._readyTimer = null;
    this.listeners = new Set();

    // callbackهای نشست زنده (توسط کنترلر دیکته تنظیم می‌شوند)
    this.onEvents = null;
    this.onError = null;
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(ev) {
    for (const fn of this.listeners) {
      try { fn(ev); } catch (err) { console.error('engine listener error', err); }
    }
  }

  init() {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      this.emit({ type: 'init-stage', stage: 'assets' });
      const [vad, para] = await Promise.all([
        loadVadBuffer(),
        loadParaBuffer().catch((err) => {
          console.warn('tinypar در دسترس نیست (ادامه بدون بخش‌بندی پاراگراف):', err);
          return null;
        }),
      ]);
      this.emit({ type: 'init-stage', stage: 'wasm' });
      const workerUrl = new URL('../vendor/tinyasr/tinyasr.worker.js', import.meta.url);
      this.worker = new Worker(workerUrl);
      this.worker.onmessage = (ev) => this._onMessage(ev.data);
      this.worker.onerror = (ev) => {
        const msg = (ev && ev.message) || 'خطای Web Worker موتور تشخیص گفتار';
        const err = new Error(msg);
        this._failPending(err);
        this.emit({ type: 'engine-error', error: err.message });
      };
      await new Promise((resolve, reject) => {
        this._readyResolve = resolve;
        this._readyReject = reject;
        this._readyTimer = setTimeout(() => {
          reject(new Error('راه‌اندازی موتور تشخیص گفتار بیش از حد طول کشید.'));
        }, 25000);
        try {
          this.worker.postMessage({ type: 'init', vad, para }, para ? [vad, para] : [vad]);
        } catch (err) {
          reject(err);
        }
      });
      this.ready = true;
      this.emit({ type: 'ready', version: this.version, wasm: this.wasmKind });
    })().catch((err) => {
      this.initPromise = null;
      this.emit({ type: 'engine-error', error: err.message || String(err) });
      throw err;
    });
    return this.initPromise;
  }

  _failPending(err) {
    if (this._readyReject) {
      const rej = this._readyReject;
      this._readyReject = null;
      rej(err);
    }
    for (const w of this._loadWaiters.values()) w.reject(err);
    this._loadWaiters.clear();
    if (this._stopWaiter) {
      const w = this._stopWaiter;
      this._stopWaiter = null;
      w.reject(err);
    }
    if (this._fileWaiter) {
      const w = this._fileWaiter;
      this._fileWaiter = null;
      w.reject(err);
    }
  }

  _onMessage(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'ready':
        this.version = m.version;
        this.wasmKind = m.wasm;
        clearTimeout(this._readyTimer);
        if (this._readyResolve) {
          const res = this._readyResolve;
          this._readyResolve = null;
          res();
        }
        break;
      case 'loaded': {
        this.loadedFiles.add(m.file);
        const w = this._loadWaiters.get(m.file);
        this._loadWaiters.delete(m.file);
        if (w) w.resolve(m);
        this.emit({ type: 'loaded', file: m.file, langs: m.langs || [], ms: m.ms });
        break;
      }
      case 'started':
        break;
      case 'events':
        if (typeof this.onEvents === 'function') {
          try { this.onEvents(m.ev || [], m); } catch (err) { console.error('onEvents error', err); }
        }
        break;
      case 'stopped':
        if (this._stopWaiter) {
          const w = this._stopWaiter;
          this._stopWaiter = null;
          w.resolve();
        }
        break;
      case 'filepiece': {
        const fw = this._fileWaiter;
        if (fw) {
          if (m.words && m.words.length) fw.words.push(...m.words);
          if (typeof fw.onPiece === 'function') {
            try { fw.onPiece(m); } catch (err) { console.error('onPiece error', err); }
          }
        }
        break;
      }
      case 'filedone': {
        const fw = this._fileWaiter;
        this._fileWaiter = null;
        if (fw) {
          fw.resolve({
            words: fw.words,
            lang: m.lang,
            rtf: m.rtf,
            elapsed: m.elapsed,
            totalSec: m.totalSec,
          });
        }
        break;
      }
      case 'error': {
        const err = new Error(cleanWorkerError(m.text));
        err.where = m.where;
        this.emit({ type: 'error', error: err, where: m.where });
        if (m.where === 'file' && this._fileWaiter) {
          const w = this._fileWaiter;
          this._fileWaiter = null;
          w.reject(err);
        } else if (m.where === 'model' && this._loadWaiters.size) {
          for (const w of this._loadWaiters.values()) w.reject(err);
          this._loadWaiters.clear();
        } else if (m.where === 'stop' && this._stopWaiter) {
          const w = this._stopWaiter;
          this._stopWaiter = null;
          w.reject(err);
        } else if (m.where === 'init' && this._readyReject) {
          const rej = this._readyReject;
          this._readyReject = null;
          rej(err);
        } else if (typeof this.onError === 'function') {
          this.onError(err);
        }
        break;
      }
      default:
        break;
    }
  }

  isModelLoaded(packId) {
    const pack = MODEL_PACKS[packId];
    return !!pack && this.loadedFiles.has(pack.file);
  }

  forgetModel(file) {
    this.loadedFiles.delete(file);
    if (this.worker && this.ready) {
      try { this.worker.postMessage({ type: 'unload', file }); } catch { /* بی‌اهمیت */ }
    }
  }

  // اطمینان از آماده بودن موتور + دانلود (در صورت نیاز) و بارگذاری مدل در Worker
  async ensureModel(packId, { onProgress = null } = {}) {
    const pack = MODEL_PACKS[packId];
    if (!pack) throw new Error('بستهٔ مدل ناشناخته: ' + packId);
    await this.init();
    if (this.loadedFiles.has(pack.file)) return;
    if (this.loadPromises.has(pack.file)) return this.loadPromises.get(pack.file);

    const task = (async () => {
      const info = await getModelInfo(packId);
      if (!info.cached) {
        this.emit({ type: 'model-progress', packId, phase: 'downloading', loaded: 0, total: pack.size, percent: 0 });
        await downloadModel(packId, {
          onProgress: (p) => {
            onProgress?.(p);
            this.emit({ type: 'model-progress', packId, ...p });
          },
        });
      }
      this.emit({ type: 'model-stage', packId, stage: 'loading' });
      const raw = await readModelUncompressed(packId);
      this.emit({ type: 'model-stage', packId, stage: 'loading', loaded: raw.byteLength });
      await new Promise((resolve, reject) => {
        this._loadWaiters.set(pack.file, { resolve, reject });
        try {
          this.worker.postMessage({ type: 'model', file: pack.file, buf: raw }, [raw]);
        } catch (err) {
          this._loadWaiters.delete(pack.file);
          reject(err);
        }
      });
    })();

    this.loadPromises.set(pack.file, task);
    try {
      await task;
    } finally {
      this.loadPromises.delete(pack.file);
    }
  }

  startSession(file, lang, beam) {
    const msg = { type: 'start', file, lang };
    if (typeof beam === 'number') msg.beam = beam;
    this.worker.postMessage(msg);
  }

  pushAudio(chunk) {
    if (!this.worker) return;
    this.worker.postMessage({ type: 'audio', x: chunk }, [chunk.buffer]);
  }

  stopSession(timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      if (!this.worker) return resolve();
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          this._stopWaiter = null;
          resolve();
        }
      }, timeoutMs);
      this._stopWaiter = {
        resolve: () => { if (!done) { done = true; clearTimeout(timer); resolve(); } },
        reject: (err) => { if (!done) { done = true; clearTimeout(timer); reject(err); } },
      };
      this.worker.postMessage({ type: 'stop' });
    });
  }

  transcribePcm(file, lang, pcm, { beam = undefined, onPiece = null } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.worker) return reject(new Error('موتور آماده نیست.'));
      this._fileWaiter = { words: [], onPiece, resolve, reject };
      const msg = { type: 'file', file, lang, x: pcm };
      if (typeof beam === 'number') msg.beam = beam;
      try {
        this.worker.postMessage(msg, [pcm.buffer]);
      } catch (err) {
        this._fileWaiter = null;
        reject(err);
      }
    });
  }
}

export const engine = new TinyAsrEngine();

/* ---------- پیام‌های خوانا برای وضعیت مدل ---------- */

export function modelProgressLabel(p) {
  if (!p) return '';
  if (p.phase === 'connecting') return 'در حال اتصال به منبع دانلود…';
  if (p.phase === 'downloading') {
    return `${formatMB(p.loaded)} از ${formatMB(p.total)} — ${faNum(Math.round((p.percent || 0) * 100), 0)}٪`;
  }
  if (p.phase === 'verifying') return 'بررسی سلامت فایل…';
  if (p.phase === 'done') return 'دانلود کامل شد';
  if (p.phase === 'reading') return 'خواندن فایل…';
  if (p.phase === 'storing') return 'ذخیره در حافظه دستگاه…';
  return '';
}
