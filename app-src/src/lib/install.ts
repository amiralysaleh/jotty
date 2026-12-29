// تشخیص دستگاه و وضعیت نصب PWA (iOS / Android / دسکتاپ)

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });
}

export function subscribeInstallPrompt(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function canPromptInstall() {
  return !!deferredPrompt;
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const ev = deferredPrompt;
  if (!ev) return "unavailable";
  deferredPrompt = null;
  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    notify();
    return choice.outcome;
  } catch {
    notify();
    return "dismissed";
  }
}

export function isStandalone(): boolean {
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
  } catch {
    /* ignore */
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

export type Platform = "ios" | "android" | "desktop";

export interface DeviceInfo {
  platform: Platform;
  /** مرورگر تشخیص‌داده‌شده برای راهنمای دستی */
  browser: "safari" | "chrome" | "firefox" | "samsung" | "other";
}

export function detectDevice(): DeviceInfo {
  const ua = navigator.userAgent || "";
  const touchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const ios = /iPad|iPhone|iPod/i.test(ua) || touchMac;
  const android = /Android/i.test(ua);
  let browser: DeviceInfo["browser"] = "other";
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = "other";
  else if (/SamsungBrowser/i.test(ua)) browser = "samsung";
  else if (/CriOS|Chrome/i.test(ua) && !/Chromium/i.test(ua)) browser = "chrome";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "firefox";
  else if (/Safari/i.test(ua)) browser = "safari";
  if (ios) return { platform: "ios", browser: /CriOS/i.test(ua) ? "chrome" : browser };
  if (android) return { platform: "android", browser };
  return { platform: "desktop", browser };
}

const DISMISS_KEY = "jotty:install-dismissed";

export function installDismissedForever(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissInstallForever() {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function resetInstallDismissed() {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch {
    /* ignore */
  }
}
