/* Service Worker Jotty v2
 * - پوستهٔ برنامه (HTML/JS/CSS/فونت/آیکون + WASM و VAD و tinypar) در کش نسخه‌دار «jotty-shell-v2.0.0»
 *   نگهداری می‌شود تا برنامه در حالت پرواز هم فوراً و کاملاً آفلاین باز شود.
 * - مدل‌های ~۳۰ مگابایتی در کش جداگانهٔ «tinyasr-models-v1» می‌مانند و به‌روزرسانی برنامه هرگز آن‌ها را پاک نمی‌کند.
 * - درخواست‌های خارج از دامنه (دانلود مدل از HuggingFace) اصلاً رهگیری نمی‌شوند.
 */

const VERSION = "__VERSION__";
const SHELL_PREFIX = "jotty-shell-";
const SHELL_CACHE = SHELL_PREFIX + "v" + VERSION;
const LEGACY_PREFIX = "voice-notes-shell-";
// کش مدل‌ها عمداً نسخه‌دار نیست تا به‌روزرسانی‌های بعدی برنامه آن را دست نزنند
const MODEL_CACHE = "tinyasr-models-v1";

const PRECACHE = __PRECACHE__;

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
        await Promise.all(
          keys
            .filter((k) => (k.startsWith(SHELL_PREFIX) || k.startsWith(LEGACY_PREFIX)) && k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        );
        // MODEL_CACHE و هر کش دیگری دست‌نخورده می‌ماند
      } catch (err) {
        console.warn("پاک‌سازی کش قدیمی:", err);
      }
      await self.clients.claim();
    })(),
  );
});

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
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            try {
              const cache = await caches.open(SHELL_CACHE);
              await cache.put("./index.html", fresh.clone());
            } catch {
              /* ignore */
            }
            return fresh;
          }
        } catch {
          /* آفلاین */
        }
        const cache = await caches.open(SHELL_CACHE);
        const cached = (await cache.match("./index.html")) || (await cache.match("./"));
        if (cached) return cached;
        return new Response("این برنامه هنوز در حافظهٔ آفلاین ذخیره نشده است. یک‌بار با اینترنت بازش کن.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })(),
    );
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
