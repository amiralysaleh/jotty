# jotty-push — Cloudflare Worker برای اعلان پس‌زمینهٔ Jotty

Web Push واقعی (RFC 8030) با رمزنگاری `aes128gcm` (RFC 8291) و VAPID ES256 (RFC 8292)، فقط با Web Crypto API و بدون هیچ وابستگی npm.
سازگار با Apple Push (`web.push.apple.com`)، FCM و Mozilla autopush.

آدرس زنده: `https://jotty-push.amiralydev24.workers.dev`

## اندپوینت‌ها

| متد | مسیر | کار |
| --- | --- | --- |
| GET | `/health` | `{ ok: true, service: "jotty-push", version: "1.0.0" }` |
| GET | `/vapid-public-key` | کلید عمومی VAPID (base64url) |
| POST | `/subscribe` | ذخیرهٔ اشتراک و هش SHA-256 توکن برای `clientId` |
| POST | `/unsubscribe` | حذف اشتراک و یادآورها (با احراز `clientToken`) |
| POST | `/reminders/sync` | همگام‌سازی آرایهٔ یادآورهای در انتظار `{ id, title, body, dueAt, noteId }` |
| POST | `/test` | ارسال فوری یک پوش واقعی و برگرداندن HTTP واقعی سرویس پوش |

Cron هر دقیقه (`* * * * *`): یادآورهای `dueAt <= now` را می‌فرستد، `sent` را علامت می‌زند و اشتراک‌های `404/410` را پاک می‌کند. برای صرفه‌جویی در سهمیهٔ رایگان KV، Cron فقط وقتی چیزی فرستاده شود یا اشتراکی حذف شود در KV می‌نویسد.

## پیکربندی Cloudflare (پلن رایگان)

- KV namespace: `JOTTY_PUSH_KV` با بایندینگ `JOTTY_PUSH_KV`
- Plaintext vars: `VAPID_PUBLIC_KEY`، `VAPID_SUBJECT`، `ALLOWED_ORIGINS`
- Secret (encrypted): `VAPID_PRIVATE_JWK` (JSON Web Key)
- Cron Trigger: `* * * * *`

هیچ کلید خصوصی یا توکنی در این پوشه یا مخزن نیست.

## تست لوکال

```bash
node app-src/worker-push/test.mjs
```

۱۵ تست: وکتور رسمی RFC 8291 Appendix A (بایت‌به‌بایت)، ساختار و امضای VAPID ES256، و کل جریان subscribe → sync → cron → رمزگشایی پوش → پاک‌سازی 410 → CORS → احراز توکن.
