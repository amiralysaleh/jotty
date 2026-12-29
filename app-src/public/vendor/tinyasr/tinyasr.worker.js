/* eslint-disable no-restricted-globals */
/*
 * Web Worker موتور TinyASR (وب‌اسمبلی، تک‌رشته‌ای)
 * ---------------------------------------------------------------
 * این فایل بر اساس پروتکل واقعی worker در پروژه dkaraush/tinyasr
 * (web/index.html، کامیت 39021c5372df3d311c9968583c60331e03ab097b) نوشته شده و
 * از همان توابع صادرشدهٔ C API استفاده می‌کند:
 *   tinyasr_load / tinyasr_set_para / tinyasr_lang_count / tinyasr_lang
 *   tinyasr_session_new / tinyasr_session_push / tinyasr_session_finish / tinyasr_session_free
 *   tinyasr_file_new / tinyasr_file_push / tinyasr_file_next / tinyasr_file_finish / tinyasr_file_free
 *
 * پیام‌های ورودی (main → worker):
 *   { type:'init', vad: ArrayBuffer, para: ArrayBuffer|null }
 *   { type:'model', file: string, buf: ArrayBuffer }   // buf = مدل .tzf از حالت gzip خارج‌شده
 *   { type:'start', file: string, lang: string, beam?: number }
 *   { type:'audio', x: Float32Array }                  // 16kHz mono، قطعه‌های 40ms
 *   { type:'stop' }
 *   { type:'file', file: string, lang: string, x: Float32Array, beam?: number }
 *
 * پیام‌های خروجی (worker → main):
 *   { type:'ready', version: number, wasm: 'relaxed'|'plain' }
 *   { type:'loaded', file, ms, langs: string[] }
 *   { type:'events', ev: [...], final?: boolean }
 *   { type:'stopped' }
 *   { type:'filepiece', words: [...], progress: number, lang: string|null }
 *   { type:'filedone', rtf, lang }
 *   { type:'error', text, where }
 *
 * مجوز: GPL-3.0-or-later (همانند tinyasr)
 */

'use strict';

let x = null;          // صادرات نمونهٔ WebAssembly
let MEM = null;        // حافظهٔ خطی
let wasmKind = 'plain';
let vadBytes = null;
let paraBytes = null;

const models = new Map(); // file -> tinyasr_models pointer
let S = 0;                // نشست زندهٔ فعلی
let M = 0;                // اشاره‌گر مدل نشست فعلی
let fileBusy = false;

const SESSION_BEAM = 1;   // greedy برای پخش زنده (سریع)
const FILE_BEAM_DEFAULT = 0; // ۰ = مقدار پیش‌فرض کتابخانه (beam=4) برای پاس دوم
const BEAM_MAX = 16;      // سقف امن اپ: کتابخانه سقف ندارد، ولی بالاتر از این روی WASM تک‌رشته خیلی کند است
const clampBeam = (b) => Math.max(1, Math.min(BEAM_MAX, Math.floor(b)));

function mem() {
  return new Uint8Array(MEM.buffer);
}

function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}

function put(bytes) {
  const p = x.tinyasr_alloc(bytes.length);
  if (!p) throw new Error('حافظهٔ موتور پر شد');
  mem().set(bytes, p);
  return [p, bytes.length];
}

function cstr(s) {
  return put(new TextEncoder().encode(s + '\0'));
}

function free(pair) {
  if (pair && pair[0]) x.tinyasr_dealloc(pair[0], pair[1]);
}

function withPcm(a, f) {
  const len = a.length * 4;
  const p = x.tinyasr_alloc(Math.max(1, len));
  if (!p) throw new Error('حافظهٔ موتور پر شد');
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try {
    return f(p);
  } finally {
    x.tinyasr_dealloc(p, Math.max(1, len));
  }
}

async function fetchWasm(name) {
  const url = new URL(name, self.location.href);
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`دریافت ${name} ناموفق بود (HTTP ${res.status})`);
  return res.arrayBuffer();
}

async function instantiate() {
  let bytes = null;
  try {
    const relaxed = await fetchWasm('tinyasr-relaxed.wasm');
    if (WebAssembly.validate(relaxed)) {
      bytes = relaxed;
      wasmKind = 'relaxed';
    }
  } catch (err) {
    console.warn('tinyasr-relaxed.wasm در دسترس نبود:', err);
  }
  if (!bytes) {
    const plain = await fetchWasm('tinyasr.wasm');
    if (!WebAssembly.validate(plain)) {
      throw new Error('این مرورگر از WebAssembly پشتیبانی نمی‌کند یا فایل wasm آسیب دیده است.');
    }
    bytes = plain;
    wasmKind = 'plain';
  }
  const mod = new WebAssembly.Module(bytes);
  const ex = new WebAssembly.Instance(mod, { env: { now: () => performance.now() / 1000 } }).exports;
  if (!ex.memory || !ex.tinyasr_load || !ex.tinyasr_session_new) {
    throw new Error('فایل wasm با نسخهٔ مورد انتظار TinyASR سازگار نیست.');
  }
  MEM = ex.memory;
  return ex;
}

function loadModel(file, buf) {
  if (models.has(file)) return models.get(file);
  if (!vadBytes) throw new Error('فایل Silero VAD هنوز بارگذاری نشده است.');
  const a = put(new Uint8Array(buf));
  const v = put(vadBytes);
  const err = x.tinyasr_alloc(256);
  let m = 0;
  try {
    mem()[err] = 0;
    m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
    if (!m) throw new Error(str(err) || ('بارگذاری مدل ' + file + ' ناموفق بود'));
    if (paraBytes) {
      const pb = put(paraBytes);
      const pe = x.tinyasr_alloc(256);
      try {
        mem()[pe] = 0;
        const rc = x.tinyasr_set_para(m, pb[0], pb[1], pe, 256);
        if (!rc) console.warn('tinypar اعمال نشد:', str(pe));
      } finally {
        free(pb);
        x.tinyasr_dealloc(pe, 256);
      }
    }
  } finally {
    free(a);
    free(v);
    x.tinyasr_dealloc(err, 256);
  }
  models.set(file, m);
  return m;
}

function modelLangs(m) {
  const out = [];
  try {
    const n = x.tinyasr_lang_count(m);
    for (let i = 0; i < n; i++) {
      const s = str(x.tinyasr_lang(m, i));
      if (s) out.push(s);
    }
  } catch (err) {
    console.warn('خواندن زبان‌های مدل ناموفق بود:', err);
  }
  return out;
}

function createSession(m, lang, beam) {
  const l = cstr(lang || '');
  const err = x.tinyasr_alloc(512);
  try {
    mem()[err] = 0;
    const p = x.tinyasr_session_new(m, l[0], x.tinyasr_clock(), beam, 0, err, 512);
    if (!p) throw new Error(str(err) || 'شروع نشست تشخیص گفتار ناموفق بود');
    return p;
  } finally {
    free(l);
    x.tinyasr_dealloc(err, 512);
  }
}

function freeSession() {
  if (!S) return;
  try { x.tinyasr_session_free(S); } catch (err) { console.warn('free session:', err); }
  S = 0;
}

function finishSession() {
  if (!S) return [];
  let ev = [];
  try {
    const p = x.tinyasr_session_finish(S);
    const s = str(p);
    if (s) ev = JSON.parse(s);
  } finally {
    freeSession();
  }
  return ev;
}

function createFile(m, lang, beam) {
  const l = cstr(lang || '');
  const err = x.tinyasr_alloc(512);
  try {
    mem()[err] = 0;
    const f = x.tinyasr_file_new(m, l[0], beam, err, 512);
    if (!f) throw new Error(str(err) || 'شروع رونویسی فایل ناموفق بود');
    return f;
  } finally {
    free(l);
    x.tinyasr_dealloc(err, 512);
  }
}

function transcribeFile(m, lang, pcm, beam) {
  const totalSec = pcm.length / 16000;
  const t0 = performance.now();
  const f = createFile(m, lang, beam);
  let lastProgress = -1;
  let lastLang = null;
  const drain = () => {
    for (let r; (r = x.tinyasr_file_next(f));) {
      const words = JSON.parse(str(r));
      const pos = x.tinyasr_file_position(f);
      const progress = totalSec > 0 ? Math.min(1, Math.max(0, pos / totalSec)) : 1;
      lastLang = str(x.tinyasr_file_lang(f)) || lastLang;
      self.postMessage({ type: 'filepiece', words, progress, lang: lastLang });
      lastProgress = progress;
    }
  };
  try {
    const CHUNK = 80000; // ۵ ثانیه، همانند worker مرجع
    for (let off = 0; off < pcm.length; off += CHUNK) {
      const ch = pcm.subarray(off, Math.min(off + CHUNK, pcm.length));
      withPcm(ch, (p) => x.tinyasr_file_push(f, p, ch.length));
      drain();
      const pos = x.tinyasr_file_position(f);
      const progress = totalSec > 0 ? Math.min(1, Math.max(0, pos / totalSec)) : 1;
      if (progress - lastProgress > 0.02) {
        lastProgress = progress;
        if (!lastLang) lastLang = str(x.tinyasr_file_lang(f)) || null;
        self.postMessage({ type: 'filepiece', words: [], progress, lang: lastLang });
      }
    }
    x.tinyasr_file_finish(f);
    drain();
    const finalLang = str(x.tinyasr_file_lang(f)) || lastLang || lang;
    const elapsed = (performance.now() - t0) / 1000;
    x.tinyasr_file_free(f);
    self.postMessage({
      type: 'filedone',
      rtf: totalSec > 0 ? elapsed / totalSec : 0,
      lang: finalLang,
      elapsed,
      totalSec,
    });
  } catch (err) {
    try { x.tinyasr_file_free(f); } catch { /* بی‌اهمیت */ }
    throw err;
  }
}

self.onmessage = async (evt) => {
  const m = evt.data;
  try {
    if (m.type === 'init') {
      vadBytes = new Uint8Array(m.vad);
      paraBytes = m.para ? new Uint8Array(m.para) : null;
      x = await instantiate();
      let version = 0;
      try { version = x.tinyasr_version(); } catch { /* اختیاری */ }
      self.postMessage({ type: 'ready', version, wasm: wasmKind });
    } else if (m.type === 'model') {
      if (!x) throw new Error('موتور هنوز راه‌اندازی نشده است.');
      const t = performance.now();
      const mptr = loadModel(m.file, m.buf);
      const langs = modelLangs(mptr);
      self.postMessage({ type: 'loaded', file: m.file, ms: performance.now() - t, langs });
    } else if (m.type === 'start') {
      if (!x) throw new Error('موتور هنوز راه‌اندازی نشده است.');
      freeSession();
      M = models.get(m.file);
      if (!M) throw new Error('مدل ' + m.file + ' در موتور بارگذاری نشده است.');
      S = createSession(M, m.lang, typeof m.beam === 'number' && Number.isFinite(m.beam) ? clampBeam(m.beam) : SESSION_BEAM);
      self.postMessage({ type: 'started', file: m.file, lang: m.lang });
    } else if (m.type === 'audio') {
      if (!S) return;
      if (fileBusy) return;
      const s = withPcm(m.x, (p) => x.tinyasr_session_push(S, p, m.x.length));
      const ev = s ? JSON.parse(str(s)) : [];
      if (ev.length) self.postMessage({ type: 'events', ev });
    } else if (m.type === 'stop') {
      const ev = finishSession();
      self.postMessage({ type: 'events', ev, final: true });
      self.postMessage({ type: 'stopped' });
    } else if (m.type === 'unload') {
      if (fileBusy || S) return;
      const mp = models.get(m.file);
      if (mp) {
        try { x.tinyasr_free(mp); } catch (err) { console.warn('free model:', err); }
        models.delete(m.file);
      }
    } else if (m.type === 'file') {
      if (!x) throw new Error('موتور هنوز راه‌اندازی نشده است.');
      freeSession();
      M = models.get(m.file);
      if (!M) throw new Error('مدل ' + m.file + ' در موتور بارگذاری نشده است.');
      fileBusy = true;
      try {
        transcribeFile(M, m.lang, m.x, typeof m.beam === 'number' && Number.isFinite(m.beam) ? clampBeam(m.beam) : FILE_BEAM_DEFAULT);
      } finally {
        fileBusy = false;
      }
    } else {
      console.warn('پیام ناشناخته برای worker:', m.type);
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      where: m && m.type ? m.type : 'unknown',
      text: String((err && err.stack) || err),
    });
  }
};
