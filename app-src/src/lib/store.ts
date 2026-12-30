// ذخیره‌سازی محلی Jotty: وضعیت برنامه در IndexedDB (پایگاه‌دادهٔ «jotty»)
// و فایل‌های صوتی در انبار «audio» همان پایگاه‌داده.
// داده‌های نسخهٔ قبلی (پایگاه‌دادهٔ «tinyasr-voice-notes») به‌صورت خواندنی و بدون تغییر می‌مانند
// و در اولین اجرا یک‌بار به ساختار تازه منتقل می‌شوند.

import { COLOR_CYCLE, autoTitle, guessCategory, newNote } from "./format";
import { getLang, t } from "./i18n";
import { APP_VERSION } from "./version";
import type { AppSettings, AppState, Category, ColorKey, CustomModelEntry, Note, Task } from "./types";

const DB_NAME = "jotty";
const DB_VERSION = 1;
const LS_KEY = "jotty:state";
const OLD_DB_NAME = "tinyasr-voice-notes";
const OLD_LS_KEY = "tinyasr-voice-notes:state";

let db: IDBDatabase | null = null;
let fallbackMode = false;
let saveTimer: number | null = null;
const memAudio = new Map<string, Blob>();

export function defaultSettings(): AppSettings {
  return {
    settingsVersion: 2,
    activeModel: "en-fa",
    langByPack: {},
    refineQuality: "accurate",
    commands: true,
    saveAudio: false,
    notificationsEnabled: false,
    analyticsEnabled: true,
    customModels: [],
  };
}

export function defaultState(): AppState {
  return {
    version: 3,
    settings: defaultSettings(),
    notes: [],
    tasks: [],
    meta: { createdAt: new Date().toISOString() },
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("indexedDB unavailable"));
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      return reject(err);
    }
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
      if (!d.objectStoreNames.contains("audio")) d.createObjectStore("audio");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("indexedDB open failed"));
    req.onblocked = () => reject(new Error("indexedDB blocked"));
  });
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("db closed"));
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(storeName: string, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("db closed"));
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("db closed"));
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------------- نرمال‌سازی ---------------- */

const COLOR_KEYS: ColorKey[] = ["orange", "blue", "yellow", "sky", "green", "cream"];
const CATEGORY_KEYS: Category[] = ["idea", "task", "meeting", "personal"];
const asColor = (v: unknown, i: number): ColorKey =>
  COLOR_KEYS.includes(v as ColorKey) ? (v as ColorKey) : COLOR_CYCLE[i % COLOR_CYCLE.length];
const asCategory = (v: unknown, text: string): Category =>
  CATEGORY_KEYS.includes(v as Category) ? (v as Category) : guessCategory(text);

function toMs(v: unknown, fallback: number): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const t = new Date(v).getTime();
    if (Number.isFinite(t)) return t;
  }
  return fallback;
}

/** یادداشت را از هر شکل قدیمی/تازه‌ای به شکل تازه تبدیل می‌کند */
function normalizeNote(raw: Record<string, unknown>, i: number): Note {
  const body = typeof raw.body === "string" ? raw.body : typeof raw.text === "string" ? raw.text : "";
  const createdAt = toMs(raw.createdAt ?? raw.date, Date.now() - i * 1000);
  const base = newNote({
    id: typeof raw.id === "string" && raw.id ? raw.id : newNote().id,
    title: typeof raw.title === "string" ? raw.title : "",
    body,
    color: asColor(raw.color, i),
    category: asCategory(raw.category, body),
    createdAt,
    updatedAt: toMs(raw.updatedAt, createdAt),
    duration: typeof raw.duration === "number" && Number.isFinite(raw.duration) ? raw.duration : 0,
    favorite: raw.favorite === true,
    pinned: raw.pinned === true,
    archived: raw.archived === true,
    isList: raw.isList === true,
    done: Array.isArray(raw.done) ? (raw.done as unknown[]).map(String) : [],
    highlights: Array.isArray(raw.highlights) ? (raw.highlights as unknown[]).map(String) : [],
    reminderAt: typeof raw.reminderAt === "number" && Number.isFinite(raw.reminderAt) ? raw.reminderAt : null,
    audioId: typeof raw.audioId === "string" ? raw.audioId : null,
  });
  return base;
}

function normalizeTask(raw: Record<string, unknown>, i: number): Task | null {
  const title = typeof raw.title === "string" ? raw.title.trim() : typeof raw.text === "string" ? raw.text.trim() : "";
  if (!title) return null;
  const createdAt = toMs(raw.createdAt, Date.now() - i * 1000);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "tsk_" + createdAt.toString(36) + i,
    title,
    done: raw.done === true,
    priority: raw.priority === "important" ? "important" : "normal",
    dueAt: typeof raw.dueAt === "number" && Number.isFinite(raw.dueAt) ? raw.dueAt : null,
    createdAt,
    completedAt: raw.done === true ? toMs(raw.completedAt, createdAt) : null,
  };
}

function normalizeCustomModels(raw: unknown): CustomModelEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomModelEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.gzName !== "string") continue;
    out.push({
      id: r.id,
      file: typeof r.file === "string" ? r.file : r.id + ".tzf",
      gzName: r.gzName,
      size: typeof r.size === "number" ? r.size : 0,
      sha256: typeof r.sha256 === "string" ? r.sha256 : "",
      title: typeof r.title === "string" ? r.title : r.id,
      short: typeof r.short === "string" ? r.short : "",
      langs: Array.isArray(r.langs) ? (r.langs as unknown[]).map(String) : [],
      defaultLang: typeof r.defaultLang === "string" ? r.defaultLang : "",
    });
  }
  return out;
}

export function normalizeState(raw: unknown): AppState {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const rs = (r.settings && typeof r.settings === "object" ? r.settings : {}) as Record<string, unknown>;

  // saveAudio فقط وقتی پذیرفته می‌شود که کاربر خودش در نسخهٔ ۲ آن را روشن کرده باشد
  const explicitV2 = rs.settingsVersion === 2;
  const settings: AppSettings = {
    settingsVersion: 2,
    activeModel: typeof rs.activeModel === "string" && rs.activeModel ? rs.activeModel : base.settings.activeModel,
    langByPack: rs.langByPack && typeof rs.langByPack === "object" ? { ...(rs.langByPack as Record<string, string>) } : {},
    refineQuality: rs.refineQuality === "standard" ? "standard" : "accurate",
    commands: rs.commands === undefined ? true : rs.commands === true,
    saveAudio: explicitV2 ? rs.saveAudio === true : false,
    notificationsEnabled: rs.notificationsEnabled === true,
    analyticsEnabled: rs.analyticsEnabled === false ? false : true,
    customModels: normalizeCustomModels(rs.customModels),
  };

  const notes: Note[] = Array.isArray(r.notes)
    ? (r.notes as Record<string, unknown>[]).filter((n) => n && typeof n === "object").map((n, i) => normalizeNote(n, i))
    : [];

  const tasks: Task[] = Array.isArray(r.tasks)
    ? (r.tasks as Record<string, unknown>[])
        .filter((t) => t && typeof t === "object")
        .map((t, i) => normalizeTask(t, i))
        .filter((t): t is Task => t !== null)
    : [];

  return {
    version: 3,
    settings,
    notes,
    tasks,
    meta: {
      createdAt:
        r.meta && typeof r.meta === "object" && typeof (r.meta as Record<string, unknown>).createdAt === "string"
          ? ((r.meta as Record<string, unknown>).createdAt as string)
          : new Date().toISOString(),
    },
  };
}

/* ---------------- انتقال از نسخهٔ قبلی ---------------- */

function readOldIDB(): Promise<unknown | null> {
  return new Promise((resolve) => {
    try {
      if (!("indexedDB" in window)) return resolve(null);
      const req = indexedDB.open(OLD_DB_NAME, 1);
      let missing = false;
      req.onupgradeneeded = () => {
        // پایگاه‌دادهٔ قدیمی وجود ندارد؛ بدون ساختن آن صرف‌نظر می‌کنیم
        missing = true;
        try {
          req.transaction?.abort();
        } catch {
          /* ignore */
        }
      };
      req.onsuccess = () => {
        const old = req.result;
        try {
          if (!old.objectStoreNames.contains("kv")) {
            old.close();
            return resolve(null);
          }
          const tx = old.transaction("kv", "readonly");
          const g = tx.objectStore("kv").get("state");
          g.onsuccess = () => {
            const val = g.result;
            old.close();
            resolve(val ?? null);
          };
          g.onerror = () => {
            old.close();
            resolve(null);
          };
        } catch {
          try {
            old.close();
          } catch {
            /* ignore */
          }
          resolve(null);
        }
      };
      req.onerror = () => resolve(missing ? null : null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function migrateOld(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const oldNotes = Array.isArray(r.notes) ? (r.notes as Record<string, unknown>[]) : [];
  const oldTasks = Array.isArray(r.tasks) ? (r.tasks as Record<string, unknown>[]) : [];
  const oldReminders = Array.isArray(r.reminders) ? (r.reminders as Record<string, unknown>[]) : [];
  if (!oldNotes.length && !oldTasks.length && !oldReminders.length) return null;

  const state = defaultState();
  state.meta.createdAt =
    r.meta && typeof r.meta === "object" && typeof (r.meta as Record<string, unknown>).createdAt === "string"
      ? ((r.meta as Record<string, unknown>).createdAt as string)
      : new Date().toISOString();

  state.notes = oldNotes.map((n, i) => normalizeNote(n, i));
  state.tasks = [];

  for (const t of oldTasks) {
    const title = typeof t.title === "string" ? t.title : "";
    if (!title) continue;
    const createdAt = toMs(t.createdAt, Date.now());
    state.notes.push(
      newNote({
        title: "کارها",
        body: title,
        isList: true,
        done: t.done === true ? [title] : [],
        category: "task",
        color: COLOR_CYCLE[state.notes.length % COLOR_CYCLE.length],
        createdAt,
        updatedAt: createdAt,
      }),
    );
  }

  // تسک‌های ساخته‌شده از یادداشت‌ها را به یک چک‌لیست واحد به‌ازای هر «کارها» تبدیل کن
  const taskNotes = state.notes.filter((n) => n.title === "کارها" && n.isList);
  if (taskNotes.length > 1) {
    const first = taskNotes[0];
    const rest = taskNotes.slice(1);
    const seen = new Set<string>();
    const items: string[] = [];
    const done: string[] = [];
    for (const n of taskNotes) {
      const line = n.body.trim();
      if (!line || seen.has(line)) continue;
      seen.add(line);
      items.push(line);
      if (n.done.includes(line)) done.push(line);
    }
    first.body = items.join("\n");
    first.done = done;
    const restIds = new Set(rest.map((n) => n.id));
    state.notes = state.notes.filter((n) => !restIds.has(n.id));
  }

  for (const rem of oldReminders) {
    const title = typeof rem.title === "string" ? rem.title : "";
    if (!title) continue;
    const dueAt = toMs(rem.dueAt, Date.now() + 3600000);
    const createdAt = toMs(rem.createdAt, dueAt);
    const doneWord = rem.done === true ? "انجام شد: " : "";
    state.notes.push(
      newNote({
        title: "یادآور: " + title,
        body: doneWord + title,
        category: "personal",
        color: "orange",
        createdAt,
        updatedAt: createdAt,
        reminderAt: dueAt,
      }),
    );
  }

  return state;
}

async function migrateFromOld(): Promise<AppState | null> {
  let old: unknown = null;
  try {
    old = await readOldIDB();
  } catch {
    old = null;
  }
  if (!old) {
    try {
      const txt = localStorage.getItem(OLD_LS_KEY);
      if (txt) old = JSON.parse(txt);
    } catch {
      old = null;
    }
  }
  if (!old) return null;
  const migrated = migrateOld(old);
  if (migrated && migrated.notes.length) {
    // داده‌های قدیمی دست‌نخورده می‌مانند؛ فقط یک نسخهٔ تازه در پایگاه‌دادهٔ jotty ذخیره می‌شود
    await saveStateNow(migrated);
  }
  return migrated;
}

/* ---------------- راه‌اندازی ---------------- */

export async function loadState(): Promise<AppState> {
  let loaded: unknown = null;
  try {
    db = await openDB();
    loaded = await idbGet<AppState>("kv", "state");
  } catch (err) {
    console.warn("IndexedDB در دسترس نیست؛ حالت جایگزین localStorage:", err);
    fallbackMode = true;
    db = null;
    try {
      const txt = localStorage.getItem(LS_KEY);
      if (txt) loaded = JSON.parse(txt);
    } catch {
      /* ignore */
    }
  }
  if (loaded) return normalizeState(loaded);

  const migrated = await migrateFromOld();
  if (migrated) return migrated;

  const fresh = defaultState();
  await saveStateNow(fresh);
  return fresh;
}

function saveStateNow(state: AppState): Promise<void> {
  const snapshot = JSON.parse(JSON.stringify(state)) as AppState;
  if (fallbackMode || !db) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(snapshot));
    } catch (err) {
      console.warn("localStorage save failed", err);
    }
    return Promise.resolve();
  }
  return idbPut("kv", "state", snapshot).catch((err) => console.warn("ذخیرهٔ وضعیت ناموفق بود:", err));
}

export function scheduleSave(state: AppState) {
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void saveStateNow(state);
  }, 150);
}

export function flushSave(state: AppState | null) {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (state) void saveStateNow(state);
}

/* ---------------- فایل‌های صوتی ---------------- */

export async function putAudio(id: string, blob: Blob) {
  if (!blob) return;
  if (fallbackMode || !db) {
    memAudio.set(id, blob);
    return;
  }
  try {
    await idbPut("audio", id, blob);
  } catch (err) {
    console.warn("ذخیرهٔ فایل صوتی ناموفق بود:", err);
    memAudio.set(id, blob);
  }
}

export async function getAudio(id: string): Promise<Blob | null> {
  if (!id) return null;
  if (fallbackMode || !db) return memAudio.get(id) || null;
  try {
    const blob = await idbGet<Blob>("audio", id);
    return blob || memAudio.get(id) || null;
  } catch {
    return memAudio.get(id) || null;
  }
}

export async function deleteAudio(id: string) {
  if (!id) return;
  memAudio.delete(id);
  if (fallbackMode || !db) return;
  try {
    await idbDelete("audio", id);
  } catch {
    /* ignore */
  }
}

export async function listAudioIds(): Promise<string[]> {
  if (fallbackMode || !db) return [...memAudio.keys()];
  return new Promise((resolve) => {
    try {
      const tx = db!.transaction("audio", "readonly");
      const req = tx.objectStore("audio").getAllKeys();
      req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String));
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearAllAudio() {
  memAudio.clear();
  if (fallbackMode || !db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db!.transaction("audio", "readwrite");
      tx.objectStore("audio").clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* ---------------- پشتیبان‌گیری ---------------- */

export function buildBackup(state: AppState) {
  return {
    app: "jotty",
    appVersion: APP_VERSION,
    version: 3,
    exportedAt: new Date().toISOString(),
    data: JSON.parse(JSON.stringify(state)) as AppState,
  };
}

export function parseBackup(text: string): AppState {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error(t("err.backupJson"));
  }
  if (!obj || typeof obj !== "object") throw new Error(t("err.backupStructure"));
  const r = obj as Record<string, unknown>;
  const data = r.data && typeof r.data === "object" ? (r.data as Record<string, unknown>) : r;
  if (!Array.isArray(data.notes) && !Array.isArray(data.tasks) && !Array.isArray(data.reminders)) {
    throw new Error(t("err.backupNoNotes"));
  }
  // پشتیبان نسخهٔ قبل فقط یادداشت داشت و ممکن است آرایهٔ tasks نداشته باشد
  // پشتیبان نسخهٔ قدیمی هم پذیرفته می‌شود
  const isOld = r.app !== "jotty";
  const state = isOld ? migrateOld(data) : normalizeState(data);
  if (!state) throw new Error(t("err.backupNoNotes"));
  state.notes = state.notes.map((n) => ({ ...n, audioId: null }));
  return state;
}

export function buildMarkdown(state: AppState) {
  const lang = getLang();
  const loc = lang === "fa" ? "fa-IR" : "en-US";
  const notes = [...state.notes].sort((a, b) => b.createdAt - a.createdAt);
  const out: string[] = [];
  out.push(t("md.title"));
  out.push("");
  out.push(t("md.exportedAt", { date: new Date().toLocaleString(loc) }));
  out.push(t("md.count", { n: notes.length }));
  out.push("");
  for (const n of notes) {
    out.push("---");
    out.push("");
    out.push(`## ${(n.title || autoTitle(n.body) || t("md.untitled")).replace(/\r?\n/g, " ")}`);
    out.push("");
    const meta = [t("md.date", { date: new Date(n.createdAt).toLocaleString(loc) })];
    if (n.reminderAt) meta.push(t("md.reminder", { date: new Date(n.reminderAt).toLocaleString(loc) }));
    if (n.favorite) meta.push(t("md.favorite"));
    if (n.pinned) meta.push(t("md.pinned"));
    if (n.archived) meta.push(t("md.archived"));
    out.push(`> ${meta.join(" · ")}`);
    out.push("");
    if (n.isList) {
      for (const line of n.body.split("\n").filter((l) => l.trim())) {
        out.push(`- [${n.done.includes(line.trim()) ? "x" : " "}] ${line.trim()}`);
      }
    } else {
      out.push(n.body);
    }
    out.push("");
  }
  if (!notes.length) out.push(t("md.empty"));
  return out.join("\n");
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
