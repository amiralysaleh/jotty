// آمار ناشناس و تجمیعی مصرف Jotty — فقط شمارش!
// هیچ متن یادداشت، عنوان، متن تسک یا صدای کاربر به سرور فرستاده نمی‌شود؛ فقط
// رویدادهای ثابت (مثل «یادداشت ساخته شد») و چند شمارنده و نسخهٔ اپ.
// صف آفلاین سبک در localStorage نگه داشته می‌شود و ارسال همیشه بی‌صدا و
// بدون بلاک‌کردن UI است؛ هر خطایی بی‌سر‌و‌صدا نادیده گرفته می‌شود.

import { getLang } from "./i18n";
import { detectDevice, isStandalone } from "./install";
import { PUSH_WORKER_URL, getPushIdentity } from "./push";
import { allPacks } from "./tinyasr";
import { APP_VERSION } from "./version";
import type { AppState } from "./types";

export type AnalyticsEventName =
  | "app_open"
  | "app_install"
  | "recording_saved"
  | "note_created"
  | "task_created"
  | "task_completed"
  | "reminder_created"
  | "model_downloaded"
  | "lang_switched"
  | "push_enabled"
  | "push_disabled";

export interface AnalyticsSnapshot {
  platform: "ios" | "android" | "desktop" | "other";
  installed: boolean;
  lang: "fa" | "en";
  appVersion: string;
  pushEnabled: boolean;
  /** فقط کد بستهٔ مدل‌ها مثل "en-fa" یا "fa" */
  modelsDownloaded: string[];
  counts: { notes: number; tasksOpen: number; tasksDone: number; remindersActive: number };
}

interface QueuedEvent {
  name: AnalyticsEventName;
  meta?: Record<string, string>;
}

const ENABLED_KEY = "jotty:analytics:enabled";
const QUEUE_KEY = "jotty:analytics:queue";
const SESSION_KEY = "jotty:analytics:session";
const MAX_QUEUE = 60;
const MAX_EVENTS_PER_SEND = 20;
const REQUEST_TIMEOUT_MS = 8000;
const DEBOUNCE_MS = 2200;
const MIN_SEND_GAP_MS = 5000;
const RETRY_MS = 45000;
const EVENT_NAMES: AnalyticsEventName[] = [
  "app_open",
  "app_install",
  "recording_saved",
  "note_created",
  "task_created",
  "task_completed",
  "reminder_created",
  "model_downloaded",
  "lang_switched",
  "push_enabled",
  "push_disabled",
];
const META_VALUE_RE = /^[A-Za-z0-9._-]{1,24}$/;

let enabled = true;
let snapshot: AnalyticsSnapshot | null = null;
let queue: QueuedEvent[] = [];
let timer: number | null = null;
let sending = false;
let lastAttemptAt = 0;
let listenersAttached = false;

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

function persistEnabled(on: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, string> | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const out: Record<string, string> = {};
  for (const key of ["model", "lang", "kind", "source", "platform"]) {
    const v = meta[key];
    if (typeof v === "string" && META_VALUE_RE.test(v)) out[key] = v;
    if (Object.keys(out).length >= 3) break;
  }
  return Object.keys(out).length ? out : undefined;
}

function readQueue(): QueuedEvent[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: QueuedEvent[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.name !== "string" || !EVENT_NAMES.includes(r.name as AnalyticsEventName)) continue;
      out.push({ name: r.name as AnalyticsEventName, meta: sanitizeMeta(r.meta as Record<string, unknown>) });
      if (out.length >= MAX_QUEUE) break;
    }
    return out;
  } catch {
    return [];
  }
}

function persistQueue() {
  try {
    if (!queue.length) localStorage.removeItem(QUEUE_KEY);
    else localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE)));
  } catch {
    /* ignore */
  }
}

export function isAnalyticsEnabled(): boolean {
  return enabled;
}

export function setAnalyticsEnabled(on: boolean) {
  const next = on === true;
  if (next === enabled) return;
  enabled = next;
  persistEnabled(next);
  if (!next) {
    queue = [];
    persistQueue();
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  } else {
    schedule(600);
  }
}

/** یک‌بار در هر نشست (باز شدن اپ) */
export function trackAppOpen() {
  try {
    if (sessionStorage.getItem(SESSION_KEY) === "1") return;
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
  trackEvent("app_open");
}

export function trackEvent(name: AnalyticsEventName, meta?: Record<string, string>) {
  if (!enabled) return;
  if (!EVENT_NAMES.includes(name)) return;
  try {
    queue.push({ name, meta: sanitizeMeta(meta) });
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    persistQueue();
    schedule(900);
  } catch {
    /* ignore */
  }
}

/** عکس فوری وضعیت دستگاه (فقط شمارنده‌ها — هیچ متنی از کاربر) */
export function updateAnalytics(snap: AnalyticsSnapshot) {
  snapshot = snap;
  if (enabled) schedule(DEBOUNCE_MS);
}

export function snapshotFromState(
  state: AppState,
  cachedModels: Set<string>,
  opts?: { noteCount?: number },
): AnalyticsSnapshot {
  const byGz = new Map(allPacks().map((p) => [p.gzName, p.id]));
  const models: string[] = [];
  for (const gz of cachedModels) {
    const rawId = byGz.get(gz) || gz.replace(/\.tzf(\.gz)?$/i, "");
    const id = rawId.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 24);
    if (id && !models.includes(id)) models.push(id);
    if (models.length >= 12) break;
  }
  const dev = detectDevice();
  return {
    platform: dev.platform,
    installed: isStandalone(),
    lang: getLang(),
    appVersion: APP_VERSION,
    pushEnabled: state.settings.notificationsEnabled === true,
    modelsDownloaded: models,
    counts: {
      notes: opts?.noteCount ?? state.notes.filter((n) => !n.archived).length,
      tasksOpen: state.tasks.filter((t) => !t.done).length,
      tasksDone: state.tasks.filter((t) => t.done).length,
      remindersActive: state.notes.filter((n) => !n.archived && n.reminderAt != null).length,
    },
  };
}

function schedule(delay: number) {
  if (!enabled || typeof window === "undefined") return;
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void flushAnalytics();
  }, delay);
}

export async function flushAnalytics(opts?: { keepalive?: boolean }): Promise<void> {
  if (!enabled || sending || !snapshot) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const chunk = queue.slice(0, MAX_EVENTS_PER_SEND);
  const now = Date.now();
  if (!chunk.length && now - lastAttemptAt < MIN_SEND_GAP_MS) {
    schedule(MIN_SEND_GAP_MS - (now - lastAttemptAt) + 100);
    return;
  }
  sending = true;
  lastAttemptAt = now;
  const keepalive = opts?.keepalive === true;
  const controller = keepalive ? null : new AbortController();
  const timeout = keepalive ? null : window.setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
  try {
    const { clientId } = getPushIdentity();
    const res = await fetch(PUSH_WORKER_URL + "/analytics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, ...snapshot, events: chunk }),
      keepalive,
      signal: controller ? controller.signal : undefined,
      cache: "no-store",
    });
    if (res.ok) {
      if (chunk.length) {
        queue = queue.slice(chunk.length);
        persistQueue();
      }
      if (queue.length > 0) schedule(1200);
    } else if (queue.length > 0 || res.status >= 500) {
      schedule(RETRY_MS);
    }
  } catch {
    // آفلاین یا قطع موقت — رویدادها در صف می‌مانند و بعداً (آنلاین شدن) ارسال می‌شوند
    if (queue.length > 0) schedule(RETRY_MS);
  } finally {
    if (timeout !== null) window.clearTimeout(timeout);
    sending = false;
  }
}

export function initAnalytics() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;
  enabled = readEnabled();
  queue = readQueue();
  window.addEventListener("pagehide", () => {
    void flushAnalytics({ keepalive: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushAnalytics({ keepalive: true });
  });
  window.addEventListener("online", () => schedule(1200));
}
