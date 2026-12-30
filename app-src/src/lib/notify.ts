// کمک‌کننده‌های اعلان: وضعیت مجوز مرورگر، ارسال اعلان سیستم (Service Worker یا fallback)
// و نگه‌دانی شناسهٔ یادآورهای اعلان‌شده تا اعلان تکراری نیاید.

import { detectDevice, isStandalone } from "./install";
import { getLang, t } from "./i18n";

export type NotifyPermission = "granted" | "denied" | "default" | "unsupported";

export function notifySupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getNotifyPermission(): NotifyPermission {
  if (!notifySupported()) return "unsupported";
  try {
    return Notification.permission as NotifyPermission;
  } catch {
    return "unsupported";
  }
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (!notifySupported()) return "unsupported";
  try {
    const res = await Notification.requestPermission();
    return res as NotifyPermission;
  } catch {
    return getNotifyPermission();
  }
}

export function notifyPermissionLabel(p: NotifyPermission): string {
  switch (p) {
    case "granted":
      return t("notify.granted");
    case "denied":
      return t("notify.denied");
    case "default":
      return t("notify.default");
    default:
      return t("notify.unsupported");
  }
}

export function isIOSBrowserNotInstalled(): boolean {
  return detectDevice().platform === "ios" && !isStandalone();
}

function assetUrl(path: string): string {
  try {
    return new URL(path, document.baseURI).href;
  } catch {
    return path;
  }
}

export async function showSystemNotification(
  title: string,
  body: string,
  opts: { tag?: string; noteId?: string } = {},
): Promise<boolean> {
  if (getNotifyPermission() !== "granted") return false;
  const options: NotificationOptions = {
    body,
    icon: assetUrl("./icons/icon-192.png"),
    badge: assetUrl("./icons/favicon-32.png"),
    tag: opts.tag || "jotty",
    dir: getLang() === "fa" ? "rtl" : "ltr",
    lang: getLang(),
    data: { noteId: opts.noteId || null, url: opts.noteId ? "./?open=" + encodeURIComponent(opts.noteId) : "./" },
  };
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch (err) {
    console.warn("showNotification از Service Worker ناموفق بود:", err);
  }
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      n.close();
    };
    return true;
  } catch (err) {
    console.warn("new Notification ناموفق بود:", err);
    return false;
  }
}

export async function sendTestNotification(): Promise<boolean> {
  return showSystemNotification("Jotty", t("notify.testBody"), {
    tag: "jotty-test",
  });
}

/* ---------------- یادآورهای اعلان‌شده ---------------- */

const NOTIFIED_KEY = "jotty:notified";
let notifiedCache: Set<string> | null = null;

export function getNotifiedKeys(): Set<string> {
  if (!notifiedCache) {
    try {
      const raw = localStorage.getItem(NOTIFIED_KEY);
      const arr = raw ? (JSON.parse(raw) as unknown[]) : [];
      notifiedCache = new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      notifiedCache = new Set();
    }
  }
  return notifiedCache;
}

export function addNotifiedKey(key: string) {
  const set = getNotifiedKeys();
  set.add(key);
  try {
    const arr = [...set].slice(-300);
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(arr));
  } catch {
    /* ignore */
  }
}
