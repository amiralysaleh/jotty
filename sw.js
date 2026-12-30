/* Service Worker Jotty v2.7.1
 * - پوستهٔ برنامه (HTML/JS/CSS/فونت/آیکون + WASM و VAD و tinypar) در کش نسخه‌دار «jotty-shell-v2.7.1»
 *   نگهداری می‌شود تا برنامه در حالت پرواز هم فوراً و کاملاً آفلاین باز شود.
 * - مدل‌های ~۳۰ مگابایتی در کش جداگانهٔ «tinyasr-models-v1» می‌مانند و به‌روزرسانی برنامه هرگز آن‌ها را پاک نمی‌کند؛
 *   در activate هر کش دیگری (کش‌های نسخه‌های قدیمی) پاک می‌شود.
 * - index.html و manifest.json با استراتژی network-first (با fallback کش) می‌آیند تا نام تازهٔ «Jotty» سریع دیده شود.
 * - درخواست‌های خارج از دامنه (دانلود مدل از HuggingFace) اصلاً رهگیری نمی‌شوند.
 * - هندلرهای push / notificationclick / notificationclose برای اعلان‌ها و اتصال آینده به سرور پوش آماده‌اند.
 */

const VERSION = "2.7.1";
const SHELL_PREFIX = "jotty-shell-";
const SHELL_CACHE = SHELL_PREFIX + "v" + VERSION;
// کش مدل‌ها عمداً نسخه‌دار نیست تا به‌روزرسانی‌های بعدی برنامه آن را دست نزنند
const MODEL_CACHE = "tinyasr-models-v1";

const PRECACHE = [
  "./",
  "./assets/index-CFDb0lRD.js",
  "./assets/index-DeBwNQPu.css",
  "./assets/lalezar-arabic-400-normal-jqFRSqPh.woff2",
  "./assets/lalezar-extra-400-normal-Ypaw7umD.woff2",
  "./assets/lalezar-latin-400-normal-CF21JJdm.woff2",
  "./assets/lalezar-latin-ext-400-normal-DCMuZwmX.woff2",
  "./assets/lalezar-vietnamese-400-normal-BqVPaJLf.woff2",
  "./assets/vazirmatn-arabic-wght-normal-DNu_iU-z.woff2",
  "./assets/vazirmatn-extra-wght-normal-B8aCuley.woff2",
  "./assets/vazirmatn-latin-ext-wght-normal-BlTpNCzY.woff2",
  "./assets/vazirmatn-latin-wght-normal-B8sBRHPO.woff2",
  "./icons/apple-touch-icon-180.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon.svg",
  "./icons/maskable-512.png",
  "./index.html",
  "./manifest.json",
  "./vendor/tinyasr/silero_vad.onnx.gz",
  "./vendor/tinyasr/tinyasr-relaxed.wasm",
  "./vendor/tinyasr/tinyasr.wasm",
  "./vendor/tinyasr/tinyasr.worker.js",
  "./vendor/tinyasr/tinypar.tpar.gz"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        PRECACHE.map(async (url) => {
          const req = new Request(url, { cache: "reload" });
          const res = await fetch(req);
          if (!res || !res.ok) {
            throw new Error("پیش‌ذخیره‌سازی ناموفق: " + url + " (" + (res ? res.status : "no response") + ")");
          }
          await cache.put(url, res);
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        // فقط کش مدل‌ها و کش پوستهٔ همین نسخه می‌مانند؛ هر کش قدیمی/ناشناختهٔ دیگری پاک می‌شود
        await Promise.all(
          keys.filter((k) => k !== MODEL_CACHE && k !== SHELL_CACHE).map((k) => caches.delete(k)),
        );
      } catch (err) {
        console.warn("پاک‌سازی کش قدیمی:", err);
      }
      try {
        await self.clients.claim();
      } catch (err) {
        console.warn("claim ناموفق:", err);
      }
    })(),
  );
});

/** network-first با fallback کش (برای index.html و manifest.json) */
async function networkFirst(req, cacheKey) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) {
      try {
        await cache.put(cacheKey, fresh.clone());
      } catch {
        /* ignore */
      }
      return fresh;
    }
  } catch {
    /* آفلاین */
  }
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  if (cacheKey === "./index.html") {
    const root = await cache.match("./");
    if (root) return root;
    return new Response("این برنامه هنوز در حافظهٔ آفلاین ذخیره نشده است. یک‌بار با اینترنت بازش کن.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response("آفلاین", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  // درخواست‌های خارج از دامنه (HuggingFace، آینه‌ها و …) مستقیم از شبکه انجام می‌شوند
  if (url.origin !== self.location.origin) return;

  // کلیدهای مجازی کش مدل‌ها
  if (url.pathname.includes("__tinyasr_model_cache__")) return;

  // ناوبری‌ها: ابتدا شبکه، در نبود اینترنت یا خطا، نسخهٔ ذخیره‌شدهٔ برنامه
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, "./index.html"));
    return;
  }

  // index.html و manifest.json: همیشه اول شبکه تا نام/متای تازهٔ Jotty فوراً برسد
  if (url.pathname.endsWith("/manifest.json")) {
    event.respondWith(networkFirst(req, "./manifest.json"));
    return;
  }
  if (url.pathname.endsWith("/index.html")) {
    event.respondWith(networkFirst(req, "./index.html"));
    return;
  }

  // بقیهٔ درخواست‌های هم‌دامنه: اول کش پوسته، بعد شبکه
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === "basic") {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch {
        return new Response("آفلاین", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })(),
  );
});

/* ---------------- اعلان‌ها (Push) ---------------- */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    if (event.data) {
      try {
        data = event.data.json();
      } catch {
        data = { body: event.data.text() };
      }
    }
  } catch {
    data = {};
  }
  const title = (data && data.title) || "Jotty";
  const options = {
    body: (data && data.body) || "یادآور جدید Jotty",
    icon: "./icons/icon-192.png",
    badge: "./icons/favicon-32.png",
    dir: "rtl",
    lang: "fa",
    tag: (data && data.tag) || "jotty-push",
    data: {
      noteId: data && data.noteId ? data.noteId : null,
      url: data && data.url ? data.url : "./",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const noteId = d.noteId || null;
  const target = noteId ? "./?open=" + encodeURIComponent(noteId) : d.url || "./";

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        try {
          if (new URL(client.url).origin !== self.location.origin) continue;
          await client.focus();
          if (noteId) client.postMessage({ type: "open-note", noteId });
          return;
        } catch {
          /* try next client */
        }
      }
      try {
        await self.clients.openWindow(target);
      } catch {
        /* ignore */
      }
    })(),
  );
});

self.addEventListener("notificationclose", () => {
  // وقتی کاربر اعلان را می‌بندد کاری لازم نیست؛ هندلر برای تمیز نگه‌داشتن چرخهٔ اعلان ثبت شده است
});
