// اعلان پس‌زمینهٔ Jotty (Web Push واقعی) از طریق Cloudflare Worker «jotty-push».
// فقط آدرس عمومی Worker و کلید عمومی VAPID اینجا هستند؛ کلید خصوصی فقط در
// Cloudflare Encrypted Secret (روی سرور) است و هیچ‌وقت به دستگاه نمی‌آید.
//
// هر دستگاه یک clientId (UUID) و clientToken تصادفی در localStorage دارد؛ Worker
// هش SHA-256 توکن را کنار اشتراک نگه می‌دارد و درخواست‌های sync / test / unsubscribe
// را با همان توکن بررسی می‌کند.

import { detectDevice, isStandalone } from "./install";
import { autoTitle, lines } from "./format";
import { t } from "./i18n";
import type { Note } from "./types";

/** آدرس عمومی Worker (Cloudflare Workers) — بدون هیچ سکرتی */
export const PUSH_WORKER_URL = "https://jotty-push.amiralydev24.workers.dev";
/** کلید عمومی VAPID (base64url، ۶۵ بایت uncompressed P-256) */
export const VAPID_PUBLIC_KEY =
  "BFbQRuC_FaS1AAJ81ro_UAGe9XVukBicacXoJ62hL44wYv9q1pi6A31AInOJRoKVgcOjBQ5D10NQatG1tLYaLLY";

const CLIENT_ID_KEY = "jotty:push:clientId";
const CLIENT_TOKEN_KEY = "jotty:push:clientToken";
const SYNC_SIG_KEY = "jotty:push:lastSyncSig";
const REQUEST_TIMEOUT_MS = 8000;

export interface PushReminder {
  id: string;
  title: string;
  body: string;
  /** milliseconds since epoch (UTC) */
  dueAt: number;
  noteId: string | null;
}

export interface PushStatusSnapshot {
  /** آیا مرورگر Push API + Service Worker + Notification دارد */
  supported: boolean;
  /** آیا در آیفون سافاری هستیم ولی اپ نصب نشده (شرط iOS برای وب‌پوش) */
  iosNeedsInstall: boolean;
  /** آیا اشتراک واقعی Web Push روی این دستگاه ثبت شده است */
  subscribed: boolean;
  /** permission مرورگر */
  permission: NotificationPermission | "unsupported";
  /** آخرین همگام‌سازی موفق (میلی‌ثانیه) یا null */
  lastSyncAt: number | null;
}

export type PushActionResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "unsupported"
        | "ios_needs_install"
        | "permission_denied"
        | "permission_default"
        | "subscribe_failed"
        | "server_error"
        | "offline"
        | "not_subscribed"
        | "unknown";
    };

function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function iosNeedsInstallForPush(): boolean {
  return detectDevice().platform === "ios" && !isStandalone();
}

/** base64url → Uint8Array (برای applicationServerKey و توکن‌ها) */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const s = base64String.replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomId(): string {
  try {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getPushIdentity(): { clientId: string; clientToken: string } {
  let clientId = "";
  let clientToken = "";
  try {
    clientId = localStorage.getItem(CLIENT_ID_KEY) || "";
    clientToken = localStorage.getItem(CLIENT_TOKEN_KEY) || "";
  } catch {
    /* ignore */
  }
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) {
    clientId = randomId();
    try {
      localStorage.setItem(CLIENT_ID_KEY, clientId);
    } catch {
      /* ignore */
    }
  }
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(clientToken)) {
    clientToken = randomToken();
    try {
      localStorage.setItem(CLIENT_TOKEN_KEY, clientToken);
    } catch {
      /* ignore */
    }
  }
  return { clientId, clientToken };
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) {
      // اگر هنوز فعال نشده، کمی صبر کن
      if (existing.active) return existing;
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<ServiceWorkerRegistration | null>((resolve) => window.setTimeout(() => resolve(existing), 4000)),
      ]);
    }
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function postJson<T = Record<string, unknown>>(
  path: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; data: T | null; offline: boolean }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(PUSH_WORKER_URL + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      /* ignore */
    }
    return { ok: res.ok, status: res.status, data, offline: false };
  } catch {
    return { ok: false, status: 0, data: null, offline: true };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getPushStatus(): Promise<PushStatusSnapshot> {
  const supported = pushSupported();
  let permission: NotificationPermission | "unsupported" = "unsupported";
  if ("Notification" in (typeof window !== "undefined" ? window : {})) {
    try {
      permission = Notification.permission;
    } catch {
      permission = "unsupported";
    }
  }
  const subscribed = await getPushSubscription();
  let lastSyncAt: number | null = null;
  try {
    const raw = localStorage.getItem(SYNC_SIG_KEY);
    if (raw) lastSyncAt = JSON.parse(raw).at ?? null;
  } catch {
    /* ignore */
  }
  return {
    supported,
    iosNeedsInstall: iosNeedsInstallForPush(),
    subscribed: !!subscribed,
    permission,
    lastSyncAt,
  };
}

/* ---------------- ساخت فهرست یادآورهای در انتظار ---------------- */

/** یادآورهای فعال (یادداشت‌های دارای reminderAt که هنوز اعلان نشده‌اند) برای همگام‌سازی */
export function remindersFromNotes(notes: Note[], notifiedKeys?: Set<string>): PushReminder[] {
  const out: PushReminder[] = [];
  for (const n of notes) {
    if (n.reminderAt == null || !Number.isFinite(n.reminderAt)) continue;
    if (n.archived) continue;
    if (notifiedKeys && notifiedKeys.has(`${n.id}:${n.reminderAt}`)) continue;
    out.push({
      id: `note:${n.id}`,
      title: n.title.trim() || autoTitle(n.body) || t("reminder.default"),
      body: lines(n.body).join(" ") || t("app.reminderDefaultBody"),
      dueAt: n.reminderAt,
      noteId: n.id,
    });
  }
  return out;
}

/* ---------------- فعال/غیرفعال کردن و همگام‌سازی ---------------- */

export async function subscribeBackgroundPush(): Promise<PushActionResult> {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  if (iosNeedsInstallForPush()) return { ok: false, reason: "ios_needs_install" };

  let perm: NotificationPermission = "default";
  try {
    perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
  } catch {
    perm = "default";
  }
  if (perm === "denied") return { ok: false, reason: "permission_denied" };
  if (perm !== "granted") return { ok: false, reason: "permission_default" };

  let reg: ServiceWorkerRegistration | null = null;
  try {
    reg = await getRegistration();
  } catch {
    reg = null;
  }
  if (!reg) return { ok: false, reason: "unsupported" };

  let sub: PushSubscription | null = null;
  try {
    sub = await reg.pushManager.getSubscription();
  } catch {
    sub = null;
  }
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      });
    } catch {
      return { ok: false, reason: "subscribe_failed" };
    }
  }

  const { clientId, clientToken } = getPushIdentity();
  const json = sub.toJSON ? sub.toJSON() : null;
  const subscription =
    json && json.endpoint && json.keys
      ? { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } }
      : { endpoint: sub.endpoint, keys: {} };
  const res = await postJson("/subscribe", { clientId, clientToken, subscription });
  if (res.offline) return { ok: false, reason: "offline" };
  if (!res.ok) return { ok: false, reason: "server_error" };
  return { ok: true };
}

export async function unsubscribeBackgroundPush(): Promise<void> {
  try {
    const { clientId, clientToken } = getPushIdentity();
    const sub = await getPushSubscription();
    if (sub) {
      // اول به سرور بگو اشتراک و یادآورهایش پاک شوند، بعد اشتراک مرورگر را ببند
      await postJson("/unsubscribe", { clientId, clientToken });
      try {
        await sub.unsubscribe();
      } catch {
        /* ignore */
      }
    }
    try {
      localStorage.removeItem(SYNC_SIG_KEY);
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

export async function syncReminders(reminders: PushReminder[], force = false): Promise<PushActionResult> {
  const sub = await getPushSubscription();
  if (!sub) return { ok: false, reason: "not_subscribed" };
  const { clientId, clientToken } = getPushIdentity();
  const sig = JSON.stringify(reminders.map((r) => [r.id, r.dueAt, r.title, r.body, r.noteId]).sort());
  if (!force) {
    try {
      const last = localStorage.getItem(SYNC_SIG_KEY);
      if (last && JSON.parse(last).sig === sig) return { ok: true };
    } catch {
      /* ignore */
    }
  }
  const res = await postJson("/reminders/sync", { clientId, clientToken, reminders });
  if (res.offline) return { ok: false, reason: "offline" };
  if (res.status === 404) {
    // سرور این دستگاه را نمی‌شناسد (مثلاً KV پاک شده) — یک بار دیگر ثبت کن
    await subscribeBackgroundPush();
    const retry = await postJson("/reminders/sync", { clientId, clientToken, reminders });
    if (!retry.ok) return { ok: false, reason: retry.offline ? "offline" : "server_error" };
  } else if (!res.ok) {
    return { ok: false, reason: "server_error" };
  }
  try {
    localStorage.setItem(SYNC_SIG_KEY, JSON.stringify({ sig, at: Date.now() }));
  } catch {
    /* ignore */
  }
  return { ok: true };
}

export async function sendTestPush(): Promise<{ ok: boolean; reason?: string; status?: number; offline?: boolean }> {
  const sub = await getPushSubscription();
  if (!sub) return { ok: false, reason: "not_subscribed" };
  const { clientId, clientToken } = getPushIdentity();
  const res = await postJson<{ ok?: boolean; status?: number; gone?: boolean; error?: string }>("/test", {
    clientId,
    clientToken,
  });
  if (res.offline) return { ok: false, offline: true };
  if (!res.ok) return { ok: false, reason: "server_error" };
  const d = res.data || {};
  if (d.ok) return { ok: true, status: d.status };
  return { ok: false, reason: d.error || (d.gone ? "gone" : "push_rejected"), status: d.status };
}
