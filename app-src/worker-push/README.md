# jotty-push — Cloudflare Worker برای اعلان پس‌زمینه، آمار ناشناس و پنل ادمین Jotty

Web Push واقعی (RFC 8030) با رمزنگاری `aes128gcm` (RFC 8291) و VAPID ES256 (RFC 8292)، فقط با Web Crypto API و بدون هیچ وابستگی npm؛ به‌همراه **آمار ناشناس مصرف روی Cloudflare D1** و **پنل ادمین رمزدار `/admin`** (داشبورد آمار + ارسال پوش همگانی با فیلتر و تاریخچه).

آدرس زنده: `https://jotty-push.amiralydev24.workers.dev` — پنل ادمین: `https://jotty-push.amiralydev24.workers.dev/admin`

## اندپوینت‌ها

| متد | مسیر | کار |
| --- | --- | --- |
| GET | `/health` | `{ ok: true, service: "jotty-push", version: "2.0.0" }` |
| GET | `/vapid-public-key` | کلید عمومی VAPID (base64url) |
| POST | `/subscribe` | ذخیرهٔ اشتراک و هش SHA-256 توکن برای `clientId` |
| POST | `/unsubscribe` | حذف اشتراک و یادآورها (با احراز `clientToken`) |
| POST | `/reminders/sync` | همگام‌سازی آرایهٔ یادآورهای در انتظار `{ id, title, body, dueAt, noteId }` |
| POST | `/test` | ارسال فوری یک پوش واقعی و برگرداندن HTTP واقعی سرویس پوش |
| POST | `/analytics/event` | دریافت آمار ناشناس از اپ (CORS فقط `amiralysaleh.github.io` + localhost؛ اعتبارسنجی سخت‌گیرانهٔ allowlist؛ سقف ۲۰ رویداد و ۸ کیلوبایت) |
| GET | `/admin` | پنل ادمین تک‌فایل (HTML؛ بدون نشست فقط فرم ورود؛ هدرهای `X-Frame-Options: DENY`، `nosniff`، `no-store`، CSP تنگ) |
| POST | `/admin/login` | بررسی رمز با PBKDF2-SHA256 (زمان‌ثابت) → کوکی نشست `HttpOnly; Secure; SameSite=Strict; Max-Age=604800`؛ حداکثر ۵ تلاش ناموفق در ۱۵ دقیقه (429) |
| POST | `/admin/logout` | پاک کردن کوکی نشست |
| GET | `/admin/api/stats` | KPI‌ها (دستگاه‌ها، نصب‌شده، مشترکین پوش، DAU/WAU/MAU)، پلتفرم/زبان، مدل‌ها، مصرف امروز/کل، روند ۱۴ روزه، نسخه‌ها |
| GET | `/admin/api/broadcasts` | تاریخچهٔ ارسال‌های همگانی |
| POST | `/admin/api/broadcast/preview` | شمارش تعداد مشترکین هدف با فیلتر `filterLang` / `filterPlatform` |
| POST | `/admin/api/broadcast` | ارسال پوش همگانی (دسته‌های ۱۰تایی با `broadcastId`+`cursor`، حذف اشتراک‌های ۴۰۴/۴۱۰ از KV و `push_enabled=0` در D1، ثبت گزارش) |

Cron هر دقیقه (`* * * * *`): یادآورهای `dueAt <= now` را می‌فرستد، `sent` را علامت می‌زند و اشتراک‌های `404/410` را پاک می‌کند. برای صرفه‌جویی در سهمیهٔ رایگان KV، Cron فقط وقتی چیزی فرستاده شود یا اشتراکی حذف شود در KV می‌نویسد.

## پیکربندی Cloudflare (پلن رایگان)

- KV namespace: `JOTTY_PUSH_KV` با بایندینگ `JOTTY_PUSH_KV`
- D1 database: `jotty-analytics` با بایندینگ `ANALYTICS_DB` (اسکیما: `schema.sql`)
- Plaintext vars: `VAPID_PUBLIC_KEY`، `VAPID_SUBJECT`، `ALLOWED_ORIGINS`
- Secret (encrypted): `VAPID_PRIVATE_JWK` (JSON Web Key)، `ADMIN_PASSWORD_HASH` (`pbkdf2-sha256$<iterations>$<salt>$<hash>` ساخته‌شده در محیط امن از رمز ادمین)، `ADMIN_SESSION_SECRET` (رشتهٔ تصادفی ۳۲ بایتی)
- Cron Trigger: `* * * * *`

هیچ کلید خصوصی، رمز ادمین یا توکنی در این پوشه یا مخزن نیست.

## فایل‌ها

- `worker.js` — کل Worker (پوش + آمار + ادمین)
- `admin.html` — سورس صفحهٔ پنل ادمین (تک‌فایل، بدون CDN خارجی)
- `admin-page.js` — تولیدشده از `admin.html` با `gen-admin.mjs` (به‌عنوان ماژول متنی import می‌شود؛ بعد از هر تغییر در `admin.html` اجرا کن: `node app-src/worker-push/gen-admin.mjs`)
- `schema.sql` — جدول‌های `devices`، `events`، `broadcasts` و ایندکس‌ها
- `test.mjs` — تست‌های Node (SQLite درون‌حافظه‌ای برای شبیه‌سازی D1؛ Node 22.13+ آزمایشی)

## تست لوکال

```bash
node app-src/worker-push/test.mjs
```

۳۱ تست: وکتور رسمی RFC 8291 Appendix A (بایت‌به‌بایت)، ساختار و امضای VAPID ES256، جریان subscribe → sync → cron → رمزگشایی پوش → پاک‌سازی 410 → CORS → احراز توکن؛ و برای بخش تازه: اعتبارسنجی سخت‌گیرانهٔ `/analytics/event` (حذف فیلدها/متن‌های ناشناس، سقف ۲۰ رویداد)، ورود ادمین (۴۰۱/۴۲۹/کوکی `HttpOnly; Secure; SameSite=Strict`)، بسته‌بودن API بدون کوکی، آمار KPI/روند/مدل‌ها، پیش‌نمایش و ارسال پوش همگانی با فیلتر زبان/پلتفرم، دسته‌بندی ارسال بزرگ، پاک‌سازی ۴۱۰ از KV و D1، و خروج.
