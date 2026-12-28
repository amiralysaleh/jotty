// ذخیره‌سازی محلی: وضعیت برنامه (یادداشت‌ها، تسک‌ها، ریمایندرها، تنظیمات) در IndexedDB
// و فایل‌های صوتی در همان پایگاه‌داده. اگر IndexedDB در دسترس نباشد، از localStorage استفاده می‌شود.

const DB_NAME = 'tinyasr-voice-notes';
const DB_VERSION = 1;
const LS_KEY = 'tinyasr-voice-notes:state';

let db = null;
let fallbackMode = false;
let saveTimer = null;
let savePromise = null;
let state = null;
const listeners = new Set();
const memAudio = new Map(); // فقط در حالت جایگزین (بدون IndexedDB)

export const APP_ID = 'tinyasr-voice-notes';
export const APP_VERSION = '1.0.0';

export function defaultState() {
  return {
    version: 1,
    settings: {
      theme: 'auto',            // auto | light | dark
      activeModel: 'en-fa',     // en-fa | fa
      saveAudio: true,
      notificationsEnabled: false,
      smartSuggestions: true,
      langByPack: { 'en-fa': 'fa', fa: 'fa' },
    },
    notes: [],
    tasks: [],
    reminders: [],
    meta: { createdAt: new Date().toISOString() },
  };
}

function normalizeLoaded(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const out = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings || {}) },
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
  };
  out.settings.langByPack = { ...base.settings.langByPack, ...(raw.settings?.langByPack || {}) };
  return out;
}

/* ---------- IndexedDB ---------- */

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('indexedDB unavailable'));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
    req.onblocked = () => reject(new Error('indexedDB blocked'));
  });
}

function idbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(storeName, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
  });
}

function idbDelete(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------- راه‌اندازی ---------- */

export async function initStore() {
  let loaded = null;
  try {
    db = await openDB();
    loaded = await idbGet('kv', 'state');
  } catch (err) {
    console.warn('IndexedDB در دسترس نیست؛ حالت جایگزین localStorage:', err);
    fallbackMode = true;
    db = null;
    try {
      const txt = localStorage.getItem(LS_KEY);
      if (txt) loaded = JSON.parse(txt);
    } catch { /* بی‌اهمیت */ }
  }
  state = normalizeLoaded(loaded);
  window.addEventListener('beforeunload', () => { flushState(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushState();
  });
  return state;
}

export function getState() {
  return state;
}

export function isFallbackMode() {
  return fallbackMode;
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(scope) {
  for (const fn of listeners) {
    try { fn(scope); } catch (err) { console.error('listener error', err); }
  }
}

export function update(mutator, scope = 'all') {
  mutator(state);
  emit(scope);
  scheduleSave();
}

export function replaceState(next, scope = 'all') {
  state = normalizeLoaded(next);
  emit(scope);
  return saveNow();
}

export function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveNow(); }, 120);
}

export function flushState() {
  clearTimeout(saveTimer);
  saveTimer = null;
  saveNow();
}

function saveNow() {
  const snapshot = JSON.parse(JSON.stringify(state));
  if (fallbackMode || !db) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(snapshot)); } catch (err) { console.warn('localStorage save failed', err); }
    return Promise.resolve();
  }
  savePromise = idbPut('kv', 'state', snapshot).catch((err) => {
    console.warn('ذخیره وضعیت ناموفق بود:', err);
  });
  return savePromise;
}

/* ---------- فایل‌های صوتی (IndexedDB) ---------- */

export async function putAudio(id, blob) {
  if (!blob) return;
  if (fallbackMode || !db) {
    memAudio.set(id, blob);
    return;
  }
  try {
    await idbPut('audio', id, blob);
  } catch (err) {
    console.warn('ذخیره فایل صوتی ناموفق بود:', err);
    memAudio.set(id, blob);
  }
}

export async function getAudio(id) {
  if (!id) return null;
  if (fallbackMode || !db) return memAudio.get(id) || null;
  try {
    const blob = await idbGet('audio', id);
    return blob || memAudio.get(id) || null;
  } catch {
    return memAudio.get(id) || null;
  }
}

export async function deleteAudio(id) {
  if (!id) return;
  memAudio.delete(id);
  if (fallbackMode || !db) return;
  try { await idbDelete('audio', id); } catch { /* بی‌اهمیت */ }
}

/* ---------- پشتیبان‌گیری ---------- */

export function buildBackup() {
  return {
    app: APP_ID,
    version: 1,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    data: JSON.parse(JSON.stringify(state)),
  };
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('فایل پشتیبان معتبر نیست.');
  const data = obj.data && typeof obj.data === 'object' ? obj.data : (obj.notes || obj.tasks || obj.reminders ? obj : null);
  if (!data) throw new Error('ساختار فایل پشتیبان شناسایی نشد.');
  if (data.notes && !Array.isArray(data.notes)) throw new Error('فهرست یادداشت‌ها در پشتیبان معتبر نیست.');
  if (data.tasks && !Array.isArray(data.tasks)) throw new Error('فهرست تسک‌ها در پشتیبان معتبر نیست.');
  if (data.reminders && !Array.isArray(data.reminders)) throw new Error('فهرست ریمایندرها در پشتیبان معتبر نیست.');
  const clean = normalizeLoaded(data);
  // حذف ارجاع‌های صوتی قدیمی چون فایل‌های صوتی در پشتیبان نیستند
  clean.notes = clean.notes.map((n) => ({ ...n, audioId: null }));
  return clean;
}

export function applyBackup(cleanState) {
  state = cleanState;
  emit('all');
  return saveNow();
}

export function buildMarkdown() {
  const notes = [...state.notes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const lines = [];
  lines.push('# یادداشت‌های صوتی — پشتیبان مارک‌داون');
  lines.push('');
  lines.push(`تاریخ خروجی: ${new Date().toLocaleString('fa-IR')}`);
  lines.push(`تعداد یادداشت‌ها: ${notes.length}`);
  lines.push('');
  for (const n of notes) {
    lines.push('---');
    lines.push('');
    lines.push(`## ${(n.title || 'یادداشت بدون عنوان').replace(/\r?\n/g, ' ')}`);
    lines.push('');
    const meta = [`تاریخ: ${new Date(n.createdAt).toLocaleString('fa-IR')}`];
    if (n.tags && n.tags.length) meta.push(`تگ‌ها: ${n.tags.map((t) => '#' + t).join(' ')}`);
    if (n.pinned) meta.push('سنجاق‌شده');
    lines.push(`> ${meta.join(' · ')}`);
    lines.push('');
    lines.push(n.text || '');
    lines.push('');
  }
  if (!notes.length) lines.push('_هنوز یادداشتی ثبت نشده است._');
  return lines.join('\n');
}
