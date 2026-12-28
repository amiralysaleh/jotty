# 🎙️ ویس‌نوت آفلاین — یادداشت صوتی، تسک و ریمایندر با TinyASR

یک وب‌اپ نصب‌پذیر (PWA) و **کاملاً آفلاین** برای یادداشت‌برداری صوتی که روی **GitHub Pages** کار می‌کند و تمام تشخیص گفتار را با موتور واقعی **TinyASR (وب‌اسمبلی)** روی خود دستگاه انجام می‌دهد؛ هیچ صدایی به اینترنت فرستاده نمی‌شود.

- مدل پیش‌فرض: **`en-fa`** (فارسی + انگلیسی، حدود ۳۰٫۱ مگابایت) — مناسب جمله‌های فارسی همراه با اصطلاحات فنی انگلیسی
- مدل اختیاری دوم: **`fa`** (فارسی تک‌زبانه، حدود ۳۵٫۸ مگابایت)
- رابط کاربری فارسی و راست‌به‌چپ (RTL) با پوستهٔ روشن/تیره/خودکار، موبایل‌محور و سازگار با دسکتاپ

## ✨ امکانات

### یادداشت‌ها
- ضبط زندهٔ میکروفون با **متن هم‌زمان (partial)** و سپس **پاس دوم با دقت بالاتر** (رونویسی تمام‌متن با beam پیش‌فرض کتابخانه) به محض توقف ضبط
- رونویسی **فایل صوتی** (`.wav`، `.mp3`، `.m4a`، `.ogg`، `.webm` و هر فرمتی که مرورگر رمزگشایی کند)
- یادداشت متنی، ویرایش درجا، تگ، سنجاق‌کردن، جستجو، فیلتر تگ، شمارش کلمات و مدت، کپی، حذف
- پخش صدای ضبط‌شده در کارت یادداشت (در صورت فعال بودن ذخیرهٔ صدا؛ فایل WAV 16kHz در IndexedDB)
- **تبدیل یک‌لمسی یادداشت به تسک یا ریمایندر**
- **پیشنهاد خودکار محلی** (کاملاً قطعی و آفلاین، بدون هوش مصنوعی و بدون اینترنت): خطوطی مثل «یادآوری فردا ساعت ۹ جلسه»، «تسک: خرید شارژر فوری» یا `- [ ] کار` را تشخیص می‌دهد و دکمهٔ افزودن تسک/ریمایندر با تاریخ و ساعت استخراج‌شده پیشنهاد می‌دهد

### تسک‌ها
- افزودن با تایپ یا **دیکتهٔ صوتی** داخل همان تب
- تیک انجام‌شدن، اولویت (عادی / مهم / فوری)، یادداشت مرجع، فیلتر (همه / باز / انجام‌شده)، ویرایش و حذف

### ریمایندرها
- ساخت با متن یا دیکته + انتخاب تاریخ و ساعت (و دکمه‌های سریع: یک ساعت دیگر، امشب ۲۱:۰۰، فردا ۹:۰۰)
- گروه‌بندی: **عقب‌افتاده / امروز / به‌زودی / انجام‌شده**
- اعلان مرورگر (Notification API) + بررسی خودکار هر ۳۰ ثانیه هنگام باز بودن برنامه
- **دانلود یک‌لمسی فایل `.ics`** برای افزودن مستقیم به تقویم iPhone / Google Calendar (هشدار مطمئن و بومی)
- نکتهٔ صادقانه: اعلان‌های وب فقط وقتی برنامه باز است (یا در برخی مرورگرها/اندروید نصب‌شده تا حدی) کار می‌کنند؛ در iOS Safari برای اعلان پس‌زمینه تضمینی نیستند. برای هشدار همیشگی از `.ics` استفاده کنید.

### تنظیمات و آفلاین
- مدیریت بسته‌های مدل: دانلود/حذف/انتخاب مدل فعال برای `en-fa` و `fa`، نمایش حجم واقعی، نمایش پیشرفت دانلود و بررسی SHA-256
- وارد کردن مدل از حافظهٔ دستگاه (`en-fa.tzf.gz`، `fa.tzf.gz`، یا فایل از حالت فشرده خارج‌شدهٔ `.tzf`) — راه‌حل جایگزین اگر HuggingFace کند یا مسدود باشد
- نمایش مصرف حافظه (`navigator.storage.estimate`) و درخواست ذخیره‌سازی پایدار
- کلید ذخیرهٔ فایل صوتی، پوسته (روشن/تیره/خودکار)، کلید پیشنهاد هوشمند محلی
- خروجی پشتیبان `.json`، ورود پشتیبان `.json`، خروجی همهٔ یادداشت‌ها `.md`
- دربارهٔ برنامه و مجوزها

## 📦 مدل‌ها و دارایی‌های موتور

| فایل | حجم | منبع | نکته |
|---|---|---|---|
| `en-fa.tzf.gz` | ۳۰٬۱۱۱٬۶۳۱ بایت (۳۰٫۱ مگابایت) | [TelegramMessenger/TinyASR · models](https://huggingface.co/TelegramMessenger/TinyASR/tree/main/models) | مدل پیش‌فرض؛ در اولین استفاده دانلود می‌شود (زبان‌های داخل مدل: `fa` و `en`) |
| `fa.tzf.gz` | ۳۵٬۸۱۵٬۶۹۰ بایت (۳۵٫۸ مگابایت) | همان | اختیاری؛ فقط فارسی |
| `silero_vad.onnx.gz` | ۱٬۹۳۶٬۸۶۱ بایت | همان | **همراه برنامه** در `vendor/tinyasr/` (بدون دانلود جداگانه) |
| `tinypar.tpar.gz` | ۷۱۴٬۸۲۶ بایت | همان | **همراه برنامه** در `vendor/tinyasr/` |
| `tinyasr.wasm` / `tinyasr-relaxed.wasm` | ۸۸۵٬۹۷۷ / ۸۸۱٬۲۰۱ بایت | [dkaraush/tinyasr · web](https://github.com/dkaraush/tinyasr/tree/main/web) | نسخهٔ تک‌رشته‌ای (بدون نیاز به COOP/COEP)؛ اگر مرورگر Relaxed SIMD داشته باشد نسخهٔ سریع‌تر به‌صورت خودکار انتخاب می‌شود |

- مدل‌های `en-fa` و `fa` در **Cache Storage** جداگانه‌ای (`tinyasr-models-v1`) ذخیره می‌شوند؛ به‌روزرسانی نسخهٔ برنامه پوسته (`voice-notes-shell-*`) هرگز آن‌ها را پاک نمی‌کند.
- یادداشت‌ها، تسک‌ها، ریمایندرها و تنظیمات در **IndexedDB** و فایل‌های صوتی در همان پایگاه‌داده ذخیره می‌شوند.
- حجم نهایی دانلود اولین بار: پوستهٔ برنامه حدود ۴٫۵ مگابایت (WASM + VAD + tinypar + فونت + کد) + مدل ~۳۰ مگابایت. بعد از آن، بدون اینترنت همه‌چیز کار می‌کند.
- مدل‌ها و موتور **GPL-3.0-or-later** هستند؛ فهرست کامل منابع، هش‌ها و مجوزها در [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) و متن کامل مجوز در [`LICENSE`](./LICENSE) قرار دارد.

## 🖥️ اجرای محلی (برای تست)

به‌خاطر Service Worker و ماژول‌های ES، باید از طریق HTTP(S) باز شود (باز کردن مستقیم `file://` کار نمی‌کند):

```bash
cd tinyasr-voice-notes
python3 -m http.server 8080
# سپس در مرورگر: http://localhost:8080/
```

## 🚀 انتشار روی GitHub Pages

1. یک مخزن جدید در GitHub بسازید (مثلاً `voice-notes`) و **محتوای پوشهٔ `tinyasr-voice-notes`** را در ریشهٔ آن قرار دهید (یعنی `index.html` و `manifest.json` و `sw.js` مستقیماً در ریشهٔ مخزن باشند، نه در یک زیرپوشهٔ اضافه):
   - روش ساده: در صفحهٔ مخزن → **Add file → Upload files** → همهٔ فایل‌ها و پوشه‌ها را بکشید و رها کنید → Commit
   - یا با خط فرمان:
     ```bash
     cd tinyasr-voice-notes
     git init
     git add -A
     git commit -m "Deploy TinyASR Voice Notes"
     git branch -M main
     git remote add origin https://github.com/<username>/<repo>.git
     git push -u origin main
     ```
2. در مخزن به **Settings → Pages** بروید.
3. در بخش **Build and deployment**، منبع را **Deploy from a branch** بگذارید و شاخهٔ `main` و پوشهٔ **`/ (root)`** را انتخاب و **Save** کنید.
4. پس از ۱ تا ۲ دقیقه آدرس زیر فعال می‌شود:
   `https://<username>.github.io/<repo>/`
5. همهٔ مسیرهای برنامه نسبی (`./`) هستند؛ هم در ریشهٔ دامنه و هم در زیرمسیر مخزن کار می‌کند. فایل خالی `.nojekyll` هم گذاشته شده تا GitHub Pages فایل‌ها را دست‌کاری نکند.
6. در اولین باز کردن، مرورگر پوستهٔ برنامه را برای حالت آفلاین ذخیره می‌کند؛ دکمهٔ «دانلود مدل» را بزنید تا مدل `en-fa` (~۳۰ مگابایت) هم در حافظهٔ دستگاه بنشیند.

> اگر HuggingFace در شبکه‌تان کند یا مسدود است: فایل `en-fa.tzf.gz` را از هر جای دیگری (مثلاً از مخزن گیت‌هاب `dkaraush/tinyasr` در پوشهٔ `models/` یا با آینه) تهیه کنید و در کارت مدل روی «وارد کردن فایل مدل از دستگاه» بزنید. فایل `.tzf` خارج‌شده از فشرده هم پذیرفته می‌شود.

## 📲 نصب روی گوشی و دسکتاپ

- **iPhone / iPad (Safari):** صفحهٔ برنامه را باز کنید → دکمهٔ Share (اشتراک‌گذاری) → **Add to Home Screen** → Add. از این پس با آیکون «ویس‌نوت» مثل یک برنامه باز می‌شود و در حالت آفلاین هم اجرا می‌شود.
- **Android (Chrome):** منوی سه‌نقطه → **Install app / Add to Home screen** (یا دکمهٔ نصب در نوار بالای برنامه).
- **دسکتاپ (Chrome / Edge):** آیکون نصب در نوار آدرس، یا منوی مرورگر → Install.
- در نوار بالای برنامه، دکمهٔ نصب فقط وقتی مرورگر آن را پیشنهاد دهد نمایش داده می‌شود.

### پیش‌نیازهای مرورگر
- مرورگر مدرن با WebAssembly (همهٔ مرورگرهای امروزی)، `DecompressionStream` (Chrome 80+، Firefox 113+، **Safari 16.4+**)، Service Worker (فقط HTTPS یا localhost) و `AudioWorklet` (Safari 14.5+؛ در مرورگرهای قدیمی‌تر به‌صورت خودکار ScriptProcessor جایگزین می‌شود).
- دسترسی میکروفون: بار اول مرورگر اجازه می‌خواهد.

## ⚠️ نکات و محدودیت‌های صادقانه

- **تشخیص زبان خودکار نداریم:** مدل `en-fa` هر دو زبان را می‌شناسد اما کتابخانهٔ TinyASR برای هر نشست یک کد زبان می‌گیرد؛ در کنار دکمهٔ ضبط، زبان «فارسی» یا «English» را انتخاب کنید (فارسی به‌صورت پیش‌فرض). اصطلاحات انگلیسی داخل جملهٔ فارسی با حالت فارسی هم نوشته می‌شوند.
- **اولین استفاده به اینترنت نیاز دارد** (دانلود پوسته و مدل)؛ بعد از آن، تا وقتی حافظهٔ برنامه را پاک نکنید، کاملاً آفلاین است.
- **اعلان‌ها:** اعلان مرورگر فقط هنگام باز بودن برنامه (یا تا حدی در اندروید نصب‌شده) کار می‌کند؛ برای ریمایندرهای مطمئن از دکمهٔ «افزودن به تقویم (.ics)» استفاده کنید.
- **به‌روزرسانی نسخه:** نسخهٔ پوسته در `sw.js` (ثابت `VERSION`) تعیین می‌شود؛ اگر بعداً فایل‌های برنامه را تغییر دادید، این عدد را بالا ببرید تا مرورگر نسخهٔ جدید را بگیرد. کش مدل‌ها دست‌نخورده می‌ماند.
- **پشتیبان `.json`** شامل یادداشت‌ها، تسک‌ها، ریمایندرها و تنظیمات است؛ فایل‌های صوتی در آن نیستند.
- در حالت عادی هیچ درخواست شبکه‌ای برای صدا انجام نمی‌شود؛ تنها درخواست خارجی، دانلود همان مدل از HuggingFace (یا آینه) است که فقط با کلیک شما شروع می‌شود.

## 📄 مجوز

این پروژه به‌دلیل استفاده از موتور و مدل‌های TinyASR تحت مجوز **GNU General Public License v3.0 or later (GPL-3.0-or-later)** منتشر می‌شود. متن کامل در [`LICENSE`](./LICENSE) است.

- موتور تشخیص گفتار: [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) — WebAssembly، نسخهٔ کتابخانه ۱۰ (GPL-3.0-or-later)
- مدل‌ها و `tinypar`: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) (GPL-3.0)
- تشخیص فعالیت صوتی: [Silero VAD](https://github.com/snakers4/silero-vad) (MIT)
- قلم فارسی: [Vazirmatn](https://github.com/rastikerdar/vazirmatn) (OFL-1.1)

---

## English (short)

**TinyASR Voice Notes** is an offline-first, installable PWA for **GitHub Pages**. It bundles the real `dkaraush/tinyasr` WebAssembly engine (single-threaded build — no COOP/COEP headers needed) plus the Silero VAD and tinypar assets, and downloads the `en-fa` (Persian + English, ~30.1 MB) or optional `fa` (~35.8 MB) model pack once from HuggingFace into a separate Cache Storage (`tinyasr-models-v1`). A local model-file import fallback (`.tzf.gz` / `.tzf`) is provided for networks where HuggingFace is slow or blocked.

Features: live microphone transcription with partials + a higher-accuracy full-context second pass on stop, audio-file transcription, text notes with tags/pin/search/edit/playback, tasks with voice dictation, reminders with browser notifications and one-tap `.ics` export, JSON backup/restore, Markdown export, light/dark themes, and IndexedDB storage for notes and audio. Everything stays on the device; no audio is uploaded.

**Deploy:** push the contents of this folder to a GitHub repository root (keep `.nojekyll`), then enable **Settings → Pages → Deploy from a branch → `main` / `/ (root)`**. Open `https://<user>.github.io/<repo>/`, tap download on the model card once, and install via *Add to Home Screen* (iOS Safari) or *Install app* (Android/Desktop).

**Browser support:** modern browsers with WebAssembly, `DecompressionStream` (Safari 16.4+), Service Worker over HTTPS, and AudioWorklet (ScriptProcessor fallback included). Browser notifications only fire while the app is open; use `.ics` for reliable native calendar alerts.

**License:** GPL-3.0-or-later (see `LICENSE` and `THIRD_PARTY_NOTICES.md`). TinyASR engine & models © dkaraush / TelegramMessenger, GPL-3.0; Silero VAD MIT; Vazirmatn OFL-1.1.
