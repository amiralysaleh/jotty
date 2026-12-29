/** نسخهٔ فعلی اپ — یک منبع واحد برای تنظیمات، پشتیبان و سوآوایس‌ورکر */
export const APP_VERSION = "2.4.0";

/** همان نسخه با ارقام فارسی برای نمایش به کاربر (مثلاً «۲٫۴٫۰») */
export const APP_VERSION_FA = APP_VERSION.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]).replace(/\./g, "٫");
