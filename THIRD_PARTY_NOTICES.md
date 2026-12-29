# Third-Party Notices — اعلان‌های شخص ثالث

این برنامه از موتور و مدل‌های متن‌باز زیر استفاده می‌کند. فایل‌های موتور (WASM) و مدل‌ها بدون هیچ تغییری بازتوزیع شده‌اند؛ تنها کد Worker (که پیام‌ها و صدا را جابه‌جا می‌کند) با الگوگیری از Worker مرجع پروژهٔ TinyASR برای این برنامه بازنویسی شده است.

## 1. TinyASR — موتور تشخیص گفتار (WebAssembly)

- **پروژه:** dkaraush/tinyasr — https://github.com/dkaraush/tinyasr
- **نویسنده / کپی‌رایت:** dkaraush (و مشارکت‌کنندگان پروژه)
- **مجوز:** GNU General Public License v3.0 or later (GPL-3.0-or-later) — متن کامل در `LICENSE`
- **نسخهٔ مرجع:** کامیت `39021c5372df3d311c9968583c60331e03ab097b` (۲۰۲۶-۱۲-۲۳)، نسخهٔ API کتابخانه: ۱۰
- **فایل‌های بازتوزیع‌شده در `vendor/tinyasr/`:**
  - `tinyasr.wasm` — ۸۸۵٬۹۷۷ بایت — SHA-256: `feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7`
    - منبع: https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web/tinyasr.wasm
  - `tinyasr-relaxed.wasm` — ۸۸۱٬۲۰۱ بایت — SHA-256: `02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d`
    - منبع: https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/web/tinyasr-relaxed.wasm
  - `tinyasr.worker.js` — بازنویسی این پروژه از پروتکل Worker در `web/index.html` همان کامیت (صادرات C API: `tinyasr_load`، `tinyasr_set_para`، `tinyasr_session_*`، `tinyasr_file_*`، `tinyasr_lang_count`، `tinyasr_lang`، `tinyasr_clock`، `tinyasr_version`). مجوز این فایل نیز GPL-3.0-or-later است.
  - `silero_vad.onnx.gz` — ۱٬۹۳۶٬۸۶۱ بایت — SHA-256: `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13`
    - منبع: https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz
  - `tinypar.tpar.gz` — ۷۱۴٬۸۲۶ بایت — SHA-256: `cc84c450dd4e4fd84932e09f1e4154cced22ce2026a2e949d26ceeca072a4d50`
    - منبع: https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/tinypar.tpar.gz

## 2. مدل‌های TinyASR (TelegramMessenger/TinyASR)

- **مخزن:** https://huggingface.co/TelegramMessenger/TinyASR
- **مجوز:** GPL-3.0 (مدل‌ها بخشی از پروژهٔ TinyASR هستند)
- **مدل‌هایی که هنگام استفاده توسط کاربر دانلود می‌شوند (در مخزن برنامه نیستند):**
  - `models/en-fa.tzf.gz` — ۳۰٬۱۱۱٬۶۳۱ بایت — SHA-256: `026ec5da9f9eede7619f2c18e1fe2766a389dd6368f998572d2edc7cb9e36411`
  - `models/fa.tzf.gz` — ۳۵٬۸۱۵٬۶۹۰ بایت — SHA-256: `88dce8f9af55e337f325834222808017fe5764a35e5a8ac52375b4779808e71f`
  - ۳۶ مدل زبان دیگر (ar، tr-az، fr-de، zh، ja، ko، …) هم در فهرست کامل `app-src/src/lib/models.data.ts` آمده‌اند و فقط وقتی کاربر از تنظیمات دانلودشان کند دریافت می‌شوند.
- بررسی درستی فایل‌های دانلودی در مرورگر با همین SHA-256 انجام می‌شود (`app-src/src/lib/tinyasr.ts`).
- پشتیبانی داده‌های آموزشی: YODAS v3 (ESPnet، CC BY 3.0) — مطابق README پروژهٔ TinyASR.

## 3. Silero VAD

- **پروژه:** https://github.com/snakers4/silero-vad
- **مجوز:** MIT License
- **استفاده:** مدل `silero_vad.onnx` برای تشخیص فعالیت صوتی (VAD) در موتور TinyASR؛ فایل فشردهٔ آن همراه برنامه است.

## 4. قلم‌ها

- **Vazirmatn** — https://github.com/rastikerdar/vazirmatn — صابر راستی‌کردار و مشارکت‌کنندگان — SIL Open Font License 1.1 — نسخهٔ متغیر ۶.۰.۱ از بستهٔ `@fontsource-variable/vazirmatn`
- **Lalezar** — https://github.com/BornaIz/Lalezar — Borna Izadpanah — SIL Open Font License 1.1 — از بستهٔ `@fontsource/lalezar`
- فایل‌های woff2 هر دو قلم هنگام build همراه برنامه بسته‌بندی می‌شوند (`assets/*.woff2`) تا آفلاین و بدون CDN کار کنند.

## 5. کتابخانه‌های رابط کاربری

- **open-bot-avatar** — https://github.com/DominikScholz/open-bot-avatar — Dominik Scholz — MIT License — مسکات «brain» با متریال `fluffy` و آیکون‌های برنامه از روی آن ساخته شده‌اند (`app-src/src/components/Mascot.tsx`).
- **React** و **React DOM** — Meta — MIT License
- **lucide-react** (Lucide icons) — Lucide Contributors — ISC License
- **Vite**، **Tailwind CSS**، **TypeScript** — MIT / Apache-2.0 — فقط ابزار build هستند و در خروجی نهایی نیستند.

## 6. کد برنامه

- کد رابط کاربری Jotty (React + TypeScript در `app-src/`، به‌جز `public/vendor/tinyasr/`) به‌عنوان اثر مشتق‌شده از TinyASR تحت **GPL-3.0-or-later** منتشر می‌شود؛ اگر این برنامه را بازتوزیع یا روی سرور عمومی قرار می‌دهید، کد منبع آن را نیز در دسترس بگذارید.
