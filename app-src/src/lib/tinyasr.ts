// موتور تشخیص گفتار TinyASR (وب‌اسمبلی واقعی، تک‌رشته‌ای در Web Worker)
// مدیریت مدل‌ها: دانلود از HuggingFace با بررسی SHA-256، ذخیره در Cache Storage،
// وارد کردن فایل محلی، حذف، و ارتباط با worker.

import { formatMB, num } from "./format";
import { getLang, t } from "./i18n";
import { LANG_LABELS, LANG_LABELS_EN, MODEL_CATALOG } from "./models.data";
import type { DownloadState, ModelInfo } from "./types";

export type ModelPack = typeof MODEL_CATALOG[number] & { custom?: boolean };

export const MODEL_CACHE = "tinyasr-models-v1";
const CACHE_PREFIX = "__tinyasr_model_cache__/";

/* ---------- beam پاس دوم (بازبینی نهایی) ----------
   قرارداد TinyASR: ۰ = پیش‌فرض کتابخانه (beam=4)، ۱ = حریصانه/سریع برای پخش زنده.
   موتور سقف سختی برای beam ندارد؛ برای «استاندارد» همان ۴ و برای «دقیق (پیش‌فرض)» ۸ (دو برابر پهنای جست‌وجو) —
   دو برابر پهن‌تر از پیش‌فرض ولی هنوز چند ثانیه‌ای روی WASM تک‌رشته. worker هم با سقف BEAM_MAX=16 مهارش می‌کند. */
export const REFINE_BEAM_STANDARD = 4;
export const REFINE_BEAM_ACCURATE = 8;
export const REFINE_BEAM_MAX = 16;

export function refineBeamFor(quality?: string | null): number {
  return quality === "standard" ? REFINE_BEAM_STANDARD : REFINE_BEAM_ACCURATE;
}

const MODEL_DIR_HF = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/";
export const MODEL_MIRRORS = [MODEL_DIR_HF, "https://hf-mirror.com/TelegramMessenger/TinyASR/resolve/main/models/"];

const registry = new Map<string, ModelPack>();
for (const m of MODEL_CATALOG) registry.set(m.id, { ...m });

const LEARNED_KEY = "jotty:learned-langs";
function readLearned(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(LEARNED_KEY);
    const obj = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(obj)) if (Array.isArray(v)) out[k] = (v as unknown[]).map(String);
    return out;
  } catch {
    return {};
  }
}
function rememberLangs(id: string, langs: string[]) {
  try {
    const all = readLearned();
    all[id] = langs;
    localStorage.setItem(LEARNED_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function getPack(id: string): ModelPack | undefined {
  return registry.get(id);
}

export function allPacks(): ModelPack[] {
  return [...registry.values()];
}

export function registerCustomPack(pack: ModelPack) {
  const learned = readLearned()[pack.id];
  if ((!pack.langs || !pack.langs.length) && learned && learned.length) {
    registry.set(pack.id, { ...pack, langs: learned, defaultLang: pack.defaultLang || learned[0], custom: true });
  } else {
    registry.set(pack.id, { ...pack, custom: true });
  }
}

export function langLabel(code: string): string {
  if (getLang() === "en") return LANG_LABELS_EN[code] || LANG_LABELS[code] || code.toUpperCase();
  return LANG_LABELS[code] || code.toUpperCase();
}

/** عنوان مدل متناسب با زبان فعلی رابط */
export function packDisplayTitle(pack: ModelPack): string {
  if (pack.custom) {
    if (getLang() === "en" && pack.title.startsWith("مدل محلی ")) {
      return "Local model " + pack.title.slice("مدل محلی ".length);
    }
    return pack.title;
  }
  return getLang() === "en" ? pack.titleEn || pack.title : pack.title;
}

/** توضیح کوتاه مدل متناسب با زبان فعلی رابط */
export function packDisplayShort(pack: ModelPack): string {
  if (pack.custom) {
    if (getLang() === "en" && (!pack.short || pack.short === "وارد‌شده از حافظهٔ دستگاه" || pack.short === "Imported from device storage")) {
      return t("model.localShort");
    }
    return pack.short;
  }
  return getLang() === "en" ? pack.shortEn || "" : pack.short;
}

/* ---------- کمکی‌های کش ---------- */

function cacheAvailable() {
  return typeof caches !== "undefined" && !!caches.open;
}

function cacheKey(name: string) {
  return new URL(`./${CACHE_PREFIX}${name}`, document.baseURI).href;
}

/** نام فایل‌های مدل ذخیره‌شده در کش (مثل en-fa.tzf.gz) */
export async function listCachedModelFiles(): Promise<Set<string>> {
  const out = new Set<string>();
  if (!cacheAvailable()) return out;
  try {
    const cache = await caches.open(MODEL_CACHE);
    const keys = await cache.keys();
    for (const req of keys) {
      const u = new URL(req.url);
      const idx = u.pathname.indexOf(CACHE_PREFIX);
      if (idx >= 0) out.add(decodeURIComponent(u.pathname.slice(idx + CACHE_PREFIX.length)));
    }
  } catch {
    /* ignore */
  }
  return out;
}

async function getCachedResponse(name: string): Promise<Response | null> {
  if (!cacheAvailable()) return null;
  try {
    const cache = await caches.open(MODEL_CACHE);
    return (await cache.match(cacheKey(name))) || null;
  } catch {
    return null;
  }
}

export async function getModelInfo(packId: string): Promise<ModelInfo> {
  const pack = registry.get(packId);
  if (!pack) return { cached: false, size: 0, expectedSize: 0, plain: false, source: "unknown" };
  const res = await getCachedResponse(pack.gzName);
  if (!res) return { cached: false, size: pack.size, expectedSize: pack.size, plain: false, source: "none" };
  const size = Number(res.headers.get("X-TinyASR-Size")) || pack.size;
  const plain = res.headers.get("X-TinyASR-Plain") === "1";
  const source = res.headers.get("X-TinyASR-Source") || "cache";
  return { cached: true, size, expectedSize: pack.size, plain, source };
}

async function storeModel(name: string, bytes: Uint8Array, meta: { source: string; plain: boolean; contentType: string }) {
  if (!cacheAvailable()) throw new Error(t("err.cacheUnavailable"));
  const cache = await caches.open(MODEL_CACHE);
  const blob = new Blob([bytes as unknown as BlobPart], { type: meta.contentType || "application/octet-stream" });
  const headers = {
    "Content-Type": meta.contentType || "application/octet-stream",
    "Content-Length": String(bytes.byteLength),
    "X-TinyASR-Size": String(bytes.byteLength),
    "X-TinyASR-Plain": meta.plain ? "1" : "0",
    "X-TinyASR-Source": meta.source || "unknown",
    "X-TinyASR-StoredAt": new Date().toISOString(),
  };
  await cache.put(cacheKey(name), new Response(blob, { status: 200, headers }));
}

async function readCachedBytes(name: string): Promise<ArrayBuffer | null> {
  const res = await getCachedResponse(name);
  if (!res) return null;
  return await res.arrayBuffer();
}

/* ---------- کمکی‌های باینری ---------- */

async function sha256Hex(buf: ArrayBuffer): Promise<string | null> {
  if (!(globalThis.crypto && crypto.subtle && crypto.subtle.digest)) return null;
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (buf.byteLength < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  if (typeof DecompressionStream === "undefined") {
    throw new Error(t("err.gzipUnsupported"));
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).arrayBuffer();
}

export async function readModelUncompressed(packId: string): Promise<ArrayBuffer> {
  const pack = registry.get(packId);
  if (!pack) throw new Error(t("err.modelUnknown"));
  const buf = await readCachedBytes(pack.gzName);
  if (!buf) throw new Error(t("err.modelNotDownloaded", { title: packDisplayTitle(pack) }));
  return await gunzipIfNeeded(buf);
}

/* ---------- دانلود مدل ---------- */

export type ProgressFn = (p: DownloadState) => void;

export async function downloadModel(packId: string, { onProgress }: { onProgress?: ProgressFn } = {}) {
  const pack = registry.get(packId);
  if (!pack) throw new Error(t("err.modelUnknown"));
  let lastErr: Error | null = null;
  for (const base of MODEL_MIRRORS) {
    try {
      const url = base + pack.gzName;
      onProgress?.({ phase: "connecting", loaded: 0, total: pack.size, percent: 0 });
      const res = await fetch(url, { mode: "cors", cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length")) || pack.size;
      const reader = res.body?.getReader();
      if (!reader) throw new Error(t("err.readResponse"));
      const parts: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          parts.push(value);
          loaded += value.length;
        }
        onProgress?.({
          phase: "downloading",
          loaded,
          total,
          percent: total > 0 ? Math.min(1, loaded / total) : 0,
        });
      }
      const buf = await new Blob(parts as unknown as BlobPart[]).arrayBuffer();
      if (pack.size > 0 && Math.abs(buf.byteLength - pack.size) > 1024) {
        throw new Error(
          t("err.sizeMismatch", { got: formatMB(buf.byteLength), expected: formatMB(pack.size) }),
        );
      }
      onProgress?.({ phase: "verifying", loaded: pack.size, total: pack.size, percent: 1 });
      const digest = await sha256Hex(buf);
      if (pack.sha256 && digest && digest !== pack.sha256) {
        throw new Error(t("err.shaFailed"));
      }
      await storeModel(pack.gzName, new Uint8Array(buf), {
        source: base,
        plain: false,
        contentType: "application/gzip",
      });
      onProgress?.({ phase: "done", loaded: pack.size, total: pack.size, percent: 1 });
      return { packId, size: pack.size, mirror: base };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      console.warn("دانلود از", base, "ناموفق:", err);
    }
  }
  const detail = lastErr && lastErr.message ? ` (${lastErr.message})` : "";
  throw new Error(t("err.allMirrorsFailed", { detail }));
}

/* ---------- وارد کردن فایل مدل ---------- */

export async function importModelFile(packId: string, file: File, { onProgress }: { onProgress?: ProgressFn } = {}) {
  const pack = registry.get(packId);
  if (!pack) throw new Error(t("err.modelUnknown"));
  if (!file) throw new Error(t("err.noFile"));
  onProgress?.({ phase: "reading", loaded: 0, total: file.size, percent: 0 });
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isGz = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  onProgress?.({ phase: "verifying", loaded: file.size, total: file.size, percent: 0.6 });
  let head: Uint8Array;
  if (isGz) {
    const plain = await gunzipIfNeeded(buf.slice(0));
    head = new Uint8Array(plain, 0, Math.min(4, plain.byteLength));
  } else {
    head = bytes.subarray(0, Math.min(4, bytes.length));
  }
  const magic = String.fromCharCode(...head);
  if (!magic.startsWith("TZF")) {
    throw new Error(t("err.notTzf"));
  }
  await storeModel(pack.gzName, bytes, {
    source: "local:" + (file.name || pack.gzName),
    plain: !isGz,
    contentType: isGz ? "application/gzip" : "application/octet-stream",
  });
  onProgress?.({ phase: "done", loaded: bytes.byteLength, total: bytes.byteLength, percent: 1 });
  return { size: bytes.byteLength, plain: !isGz };
}

/** هر فایل مدلی را وارد می‌کند: اگر نامش با یک مدل فهرست بخواند همان را استفاده می‌کند، وگرنه مدل محلی می‌سازد */
export async function importAnyModelFile(file: File, { onProgress }: { onProgress?: ProgressFn } = {}) {
  const baseName = (file.name || "model").replace(/\.gz$/i, "").replace(/\.tzf$/i, "");
  const slug = baseName
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "local-model";
  const known = registry.get(slug);
  if (known) {
    await importModelFile(known.id, file, { onProgress });
    return known;
  }
  // حدس زبان‌ها از نام فایل (مثل ar.tzf.gz یا tr-az.tzf.gz)
  const tokens = slug.split("-").filter((t) => t in LANG_LABELS);
  const pack: ModelPack = {
    id: slug,
    file: `${slug}.tzf`,
    gzName: `${slug}.tzf.gz`,
    size: file.size,
    sha256: "",
    title: t("model.localTitle", { name: file.name || slug }),
    short: t("model.localShort"),
    langs: tokens,
    defaultLang: tokens[0] || "",
    custom: true,
  };
  registerCustomPack(pack);
  await importModelFile(pack.id, file, { onProgress });
  return registry.get(pack.id) || pack;
}

export async function deleteModel(packId: string) {
  const pack = registry.get(packId);
  if (!pack) return;
  if (cacheAvailable()) {
    try {
      const cache = await caches.open(MODEL_CACHE);
      await cache.delete(cacheKey(pack.gzName));
    } catch (err) {
      console.warn("حذف مدل از حافظه ناموفق بود:", err);
    }
  }
  engine.forgetModel(pack.file);
}

/* ---------- دارایی‌های همراه برنامه (VAD و tinypar) ---------- */

async function loadBundledAsset(name: string, url: string, label: string): Promise<ArrayBuffer> {
  const cached = await readCachedBytes(name);
  if (cached) return await gunzipIfNeeded(cached);
  try {
    const res = await fetch(new URL(url, document.baseURI));
    if (res.ok) {
      const buf = await res.arrayBuffer();
      return await gunzipIfNeeded(buf);
    }
  } catch (err) {
    console.warn("دارایی همراه برنامه در دسترس نبود:", name, err);
  }
  let lastErr: Error | null = null;
  for (const base of MODEL_MIRRORS) {
    try {
      const res = await fetch(base + name, { mode: "cors", cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = await res.arrayBuffer();
      await storeModel(name, new Uint8Array(buf), { source: base, plain: false, contentType: "application/gzip" });
      return await gunzipIfNeeded(buf);
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw new Error(t("err.assetFail", { label, msg: lastErr?.message || t("err.unknown") }));
}

function loadVadBuffer() {
  return loadBundledAsset("silero_vad.onnx.gz", "vendor/tinyasr/silero_vad.onnx.gz", t("err.assetVad"));
}

function loadParaBuffer() {
  return loadBundledAsset("tinypar.tpar.gz", "vendor/tinyasr/tinypar.tpar.gz", t("err.assetPara"));
}

/* ---------- کلاس موتور ---------- */

function cleanWorkerError(text: string) {
  const first = String(text || "").split("\n")[0];
  return first.replace(/^Error:\s*/, "") || t("err.unknownEngine");
}

interface LoadWaiter {
  resolve: (m: { file: string; langs: string[]; ms: number }) => void;
  reject: (err: Error) => void;
}

interface FileWaiter {
  words: any[];
  onPiece: ((piece: any) => void) | null;
  resolve: (res: { words: any[]; lang: string; rtf: number; elapsed: number; totalSec: number }) => void;
  reject: (err: Error) => void;
}

class TinyAsrEngine {
  worker: Worker | null = null;
  ready = false;
  private initPromise: Promise<void> | null = null;
  wasmKind: string | null = null;
  version: number | null = null;
  private loadedFiles = new Set<string>();
  private loadPromises = new Map<string, Promise<void>>();
  private loadWaiters = new Map<string, LoadWaiter>();
  private stopWaiter: { resolve: () => void; reject: (err: Error) => void } | null = null;
  private fileWaiter: FileWaiter | null = null;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((err: Error) => void) | null = null;
  private readyTimer: number | null = null;
  private listeners = new Set<(ev: Record<string, unknown>) => void>();

  onEvents: ((ev: any[]) => void) | null = null;
  onError: ((err: Error) => void) | null = null;

  on(fn: (ev: Record<string, unknown>) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(ev: Record<string, unknown>) {
    for (const fn of this.listeners) {
      try {
        fn(ev);
      } catch (err) {
        console.error("engine listener error", err);
      }
    }
  }

  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      this.emit({ type: "init-stage", stage: "assets" });
      const [vad, para] = await Promise.all([
        loadVadBuffer(),
        loadParaBuffer().catch((err) => {
          console.warn("tinypar در دسترس نیست (ادامه بدون بخش‌بندی پاراگراف):", err);
          return null;
        }),
      ]);
      this.emit({ type: "init-stage", stage: "wasm" });
      const workerUrl = new URL("vendor/tinyasr/tinyasr.worker.js", document.baseURI);
      this.worker = new Worker(workerUrl);
      this.worker.onmessage = (ev) => this.onMessage(ev.data);
      this.worker.onerror = (ev) => {
        const msg = (ev && ev.message) || t("err.workerInit");
        const err = new Error(msg);
        this.failPending(err);
        this.emit({ type: "engine-error", error: err.message });
      };
      await new Promise<void>((resolve, reject) => {
        this.readyResolve = resolve;
        this.readyReject = reject;
        this.readyTimer = window.setTimeout(() => {
          reject(new Error(t("err.engineInitTimeout")));
        }, 25000);
        try {
          this.worker!.postMessage({ type: "init", vad, para }, para ? [vad, para] : [vad]);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
      this.ready = true;
      this.emit({ type: "ready", version: this.version, wasm: this.wasmKind });
    })().catch((err) => {
      this.initPromise = null;
      const message = (err && err.message) || String(err);
      this.emit({ type: "engine-error", error: message });
      throw err instanceof Error ? err : new Error(message);
    });
    return this.initPromise;
  }

  private failPending(err: Error) {
    if (this.readyReject) {
      const rej = this.readyReject;
      this.readyReject = null;
      rej(err);
    }
    for (const w of this.loadWaiters.values()) w.reject(err);
    this.loadWaiters.clear();
    if (this.stopWaiter) {
      const w = this.stopWaiter;
      this.stopWaiter = null;
      w.reject(err);
    }
    if (this.fileWaiter) {
      const w = this.fileWaiter;
      this.fileWaiter = null;
      w.reject(err);
    }
  }

  private rememberWorkerLangs(file: string, langs: string[]) {
    if (!langs || !langs.length) return;
    for (const pack of registry.values()) {
      if (pack.file === file) {
        const merged = Array.from(new Set([...langs, ...pack.langs]));
        registry.set(pack.id, {
          ...pack,
          langs: merged,
          defaultLang: pack.defaultLang && merged.includes(pack.defaultLang) ? pack.defaultLang : merged[0],
        });
        if (pack.custom || !pack.langs.length) rememberLangs(pack.id, merged);
      }
    }
  }

  private onMessage(m: any) {
    if (!m || typeof m !== "object") return;
    switch (m.type) {
      case "ready":
        this.version = typeof m.version === "number" ? m.version : null;
        this.wasmKind = m.wasm || null;
        if (this.readyTimer) window.clearTimeout(this.readyTimer);
        this.readyTimer = null;
        if (this.readyResolve) {
          const res = this.readyResolve;
          this.readyResolve = null;
          this.readyReject = null;
          res();
        }
        break;
      case "loaded": {
        this.loadedFiles.add(m.file);
        this.rememberWorkerLangs(m.file, Array.isArray(m.langs) ? m.langs : []);
        const w = this.loadWaiters.get(m.file);
        this.loadWaiters.delete(m.file);
        if (w) w.resolve(m);
        this.emit({ type: "loaded", file: m.file, langs: m.langs || [], ms: m.ms });
        break;
      }
      case "events":
        if (typeof this.onEvents === "function") {
          try {
            this.onEvents(m.ev || []);
          } catch (err) {
            console.error("onEvents error", err);
          }
        }
        break;
      case "stopped":
        if (this.stopWaiter) {
          const w = this.stopWaiter;
          this.stopWaiter = null;
          w.resolve();
        }
        break;
      case "filepiece": {
        const fw = this.fileWaiter;
        if (fw) {
          if (m.words && m.words.length) fw.words.push(...m.words);
          if (typeof fw.onPiece === "function") {
            try {
              fw.onPiece(m);
            } catch (err) {
              console.error("onPiece error", err);
            }
          }
        }
        break;
      }
      case "filedone": {
        const fw = this.fileWaiter;
        this.fileWaiter = null;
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
      case "error": {
        const err = new Error(cleanWorkerError(m.text));
        this.emit({ type: "error", error: err.message, where: m.where });
        if (m.where === "file" && this.fileWaiter) {
          const w = this.fileWaiter;
          this.fileWaiter = null;
          w.reject(err);
        } else if (m.where === "model" && this.loadWaiters.size) {
          for (const w of this.loadWaiters.values()) w.reject(err);
          this.loadWaiters.clear();
        } else if (m.where === "stop" && this.stopWaiter) {
          const w = this.stopWaiter;
          this.stopWaiter = null;
          w.reject(err);
        } else if (m.where === "init" && this.readyReject) {
          const rej = this.readyReject;
          this.readyReject = null;
          rej(err);
        } else if (typeof this.onError === "function") {
          this.onError(err);
        }
        break;
      }
      default:
        break;
    }
  }

  isModelLoaded(packId: string) {
    const pack = registry.get(packId);
    return !!pack && this.loadedFiles.has(pack.file);
  }

  forgetModel(file: string) {
    this.loadedFiles.delete(file);
    if (this.worker && this.ready) {
      try {
        this.worker.postMessage({ type: "unload", file });
      } catch {
        /* ignore */
      }
    }
  }

  async ensureModel(packId: string, { onProgress, onStage }: { onProgress?: ProgressFn; onStage?: (stage: string) => void } = {}) {
    const pack = registry.get(packId);
    if (!pack) throw new Error(t("err.modelUnknownId", { id: packId }));
    await this.init();
    if (this.loadedFiles.has(pack.file)) return;
    if (this.loadPromises.has(pack.file)) return this.loadPromises.get(pack.file);

    const task = (async () => {
      const info = await getModelInfo(packId);
      if (!info.cached) {
        onStage?.("downloading");
        this.emit({ type: "model-progress", packId, phase: "downloading", loaded: 0, total: pack.size, percent: 0 });
        await downloadModel(packId, {
          onProgress: (p) => {
            onProgress?.(p);
            this.emit({ type: "model-progress", packId, ...p });
          },
        });
      }
      onStage?.("loading");
      this.emit({ type: "model-stage", packId, stage: "loading" });
      const raw = await readModelUncompressed(packId);
      await new Promise<void>((resolve, reject) => {
        this.loadWaiters.set(pack.file, {
          resolve: () => resolve(),
          reject,
        });
        try {
          this.worker!.postMessage({ type: "model", file: pack.file, buf: raw }, [raw]);
        } catch (err) {
          this.loadWaiters.delete(pack.file);
          reject(err instanceof Error ? err : new Error(String(err)));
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

  startSession(file: string, lang: string, beam?: number) {
    const msg: Record<string, unknown> = { type: "start", file, lang };
    if (typeof beam === "number") msg.beam = beam;
    this.worker!.postMessage(msg);
  }

  pushAudio(chunk: Float32Array) {
    if (!this.worker) return;
    this.worker.postMessage({ type: "audio", x: chunk }, [chunk.buffer]);
  }

  stopSession(timeoutMs = 12000) {
    return new Promise<void>((resolve, reject) => {
      if (!this.worker) return resolve();
      let done = false;
      const timer = window.setTimeout(() => {
        if (!done) {
          done = true;
          this.stopWaiter = null;
          resolve();
        }
      }, timeoutMs);
      this.stopWaiter = {
        resolve: () => {
          if (!done) {
            done = true;
            window.clearTimeout(timer);
            resolve();
          }
        },
        reject: (err) => {
          if (!done) {
            done = true;
            window.clearTimeout(timer);
            reject(err);
          }
        },
      };
      this.worker.postMessage({ type: "stop" });
    });
  }

  transcribePcm(
    file: string,
    lang: string,
    pcm: Float32Array,
    { beam = undefined, onPiece = null }: { beam?: number; onPiece?: ((piece: any) => void) | null } = {},
  ) {
    return new Promise<{ words: any[]; lang: string; rtf: number; elapsed: number; totalSec: number }>((resolve, reject) => {
      if (!this.worker) return reject(new Error(t("err.engineNotReady")));
      this.fileWaiter = { words: [], onPiece, resolve, reject };
      const msg: Record<string, unknown> = { type: "file", file, lang, x: pcm };
      if (typeof beam === "number") msg.beam = beam;
      try {
        this.worker.postMessage(msg, [pcm.buffer]);
      } catch (err) {
        this.fileWaiter = null;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}

export const engine = new TinyAsrEngine();

/* ---------- پیام‌های خوانای پیشرفت ---------- */

export function progressLabel(p: DownloadState | undefined) {
  if (!p) return "";
  switch (p.phase) {
    case "connecting":
      return t("prog.connecting");
    case "downloading":
      return t("prog.downloading", {
        loaded: formatMB(p.loaded),
        total: formatMB(p.total),
        percent: num(Math.round((p.percent || 0) * 100)),
      });
    case "verifying":
      return t("prog.verifying");
    case "reading":
      return t("prog.reading");
    case "storing":
      return t("prog.storing");
    case "loading":
      return t("prog.loading");
    case "done":
      return t("prog.done");
    case "error":
      return p.error || t("prog.error");
    default:
      return "";
  }
}
