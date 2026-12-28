/* Service Worker ویس‌نوت آفلاین
 * - پوستهٔ برنامه (HTML/CSS/JS/WASM/فونت/آیکون + دارایی‌های کوچک VAD و tinypar) در کش نسخه‌دار نگه‌داری می‌شود
 *   تا برنامه در حالت پرواز و بدون اینترنت هم فوراً باز شود.
 * - مدل‌های ~۳۰ مگابایتی در کش جداگانهٔ «tinyasr-models-v1» ذخیره می‌شوند و با به‌روزرسانی
 *   نسخهٔ برنامه هرگز پاک نمی‌شوند (فقط از تنظیمات حذف می‌شوند).
 * - درخواست‌های خارج از دامنه (مثل دانلود مدل از HuggingFace) اصلاً رهگیری نمی‌شوند.
 */

const VERSION = '1.0.0';
const SHELL_PREFIX = 'voice-notes-shell-';
const SHELL_CACHE = SHELL_PREFIX + 'v' + VERSION;
// کش مدل‌ها عمداً بدون نسخهٔ برنامه است تا به‌روزرسانی‌های بعدی آن را پاک نکنند
const MODEL_CACHE = 'tinyasr-models-v1';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',

  './js/app.js',
  './js/util.js',
  './js/store.js',
  './js/engine.js',
  './js/recorder.js',
  './js/dictation.js',
  './js/smart.js',
  './js/ics.js',
  './js/voice-modal.js',
  './js/theme.js',
  './js/notes.js',
  './js/tasks.js',
  './js/reminders.js',
  './js/settings.js',

  './vendor/tinyasr/tinyasr.worker.js',
  './vendor/tinyasr/tinyasr.wasm',
  './vendor/tinyasr/tinyasr-relaxed.wasm',
  './vendor/tinyasr/silero_vad.onnx.gz',
  './vendor/tinyasr/tinypar.tpar.gz',

  './vendor/fonts/Vazirmatn-Regular.woff2',
  './vendor/fonts/Vazirmatn-Medium.woff2',
  './vendor/fonts/Vazirmatn-Bold.woff2',

  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_ASSETS.map(async (url) => {
      const req = new Request(url, { cache: 'reload' });
      const res = await fetch(req);
      if (!res || !res.ok) throw new Error('پیش‌ذخیره‌سازی ناموفق: ' + url + ' (' + (res ? res.status : 'no response') + ')');
      await cache.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(SHELL_PREFIX) && k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      );
      // کش مدل‌ها (MODEL_CACHE) و هر کش دیگری دست‌نخورده می‌ماند
    } catch (err) {
      console.warn('پاکسازی کش قدیمی:', err);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  // درخواست‌های خارج از دامنه (HuggingFace، آینه‌ها و ...) مستقیم از شبکه انجام می‌شوند
  if (url.origin !== self.location.origin) return;

  // کلیدهای مجازی کش مدل‌ها هرگز از طریق fetch درخواست نمی‌شوند؛ رهگیری لازم نیست
  if (url.pathname.includes('__tinyasr_model_cache__')) return;

  // ناوبری‌ها: ابتدا شبکه، در نبود اینترنت یا خطا، نسخهٔ ذخیره‌شدهٔ برنامه
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          try {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put('./index.html', fresh.clone());
          } catch { /* بی‌اهمیت */ }
          return fresh;
        }
      } catch { /* آفلاین */ }
      const cache = await caches.open(SHELL_CACHE);
      const cached = (await cache.match('./index.html')) || (await cache.match('./'));
      if (cached) return cached;
      return new Response('این برنامه هنوز در حافظهٔ آفلاین ذخیره نشده است. یک‌بار با اینترنت بازش کن.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    })());
    return;
  }

  // بقیهٔ درخواست‌های هم‌دامنه: اول کش پوسته، بعد شبکه (و ذخیره در کش)
  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    } catch {
      return new Response('آفلاین', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
