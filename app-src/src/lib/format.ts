import { colorKeyName, getLang, num as numByLang, t, type I18nKey } from "./i18n";
import type { Category, ColorKey, Note, Task } from "./types";

export const COLORS: Record<
  ColorKey,
  { bg: string; ink: string; paper: string; name: string; cardBorder: string; cardSoft: string }
> = {
  orange: {
    bg: "#f8a01c",
    ink: "#1f1300",
    paper: "#FDEBD0",
    name: "orange",
    cardBorder: "#f0a64a",
    cardSoft: "#fff4e2",
  },
  blue: {
    bg: "#0A6CFF",
    ink: "#ffffff",
    paper: "#DFEBFF",
    name: "blue",
    cardBorder: "#7aa7ff",
    cardSoft: "#f0f5ff",
  },
  yellow: {
    bg: "#FFD23F",
    ink: "#1f1700",
    paper: "#FFF4C7",
    name: "yellow",
    cardBorder: "#f0c94a",
    cardSoft: "#fffbe8",
  },
  sky: {
    bg: "#40CBFF",
    ink: "#00202e",
    paper: "#DDF4FF",
    name: "sky",
    cardBorder: "#7fd9f7",
    cardSoft: "#f0faff",
  },
  green: {
    bg: "#B5E37A",
    ink: "#15240a",
    paper: "#EBF7DA",
    name: "green",
    cardBorder: "#a8d478",
    cardSoft: "#f4fbe9",
  },
  cream: {
    bg: "#F6ECC8",
    ink: "#211c0a",
    paper: "#F8F0D2",
    name: "cream",
    cardBorder: "#ddc98a",
    cardSoft: "#fdf9ec",
  },
};

export const CATEGORY_KEYS: Category[] = ["idea", "task", "meeting", "personal"];

export function categoryLabel(c: Category): string {
  return t(`cat.${c}` as I18nKey);
}

/** برچسب انگلیسی رنگ کارت برای ARIA */
export function colorName(c: ColorKey): string {
  return colorKeyName(c);
}

/** برای جست‌وجو: هر دو برچسب فارسی و انگلیسی دسته (تا در هر دو زبان پیدا شود) */
export function categorySearchText(c: Category): string {
  const map: Record<Category, [string, string]> = {
    idea: ["ایده", "Idea"],
    task: ["کارها", "Tasks"],
    meeting: ["جلسه", "Meeting"],
    personal: ["شخصی", "Personal"],
  };
  return map[c].join(" ");
}

export const COLOR_CYCLE: ColorKey[] = ["orange", "blue", "yellow", "sky", "green", "cream"];

/** تبدیل ارقام به فارسی (بدون توجه به زبان فعلی) */
export const fa = (n: number | string) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
export const faNum = fa;

/** عدد متناسب با زبان فعلی رابط: ارقام فارسی در fa و لاتین در en */
export const num = (n: number | string) => numByLang(n, getLang());

/** پیام خطای زمان گذشتهٔ یادآور متناسب با زبان فعلی */
export const pastReminderError = () => t("err.pastReminder");

/** ایزوله‌کردن یک قطعهٔ لاتین/عددی در متن فارسی تا پرانتزها و جهت متن برعکس نشوند */
export const ltrIsolate = (s: string | number) => `\u2066${s}\u2069`;
/** ایزوله‌کردن یک قطعهٔ راست‌به‌چپ (مثلاً محتوای داخل پرانتز) */
export const rtlIsolate = (s: string | number) => `\u2067${s}\u2069`;

/** یکسان‌سازی نام روزهای هفتهٔ فارسی که از Intl می‌آیند (پنجشنبه ← پنج‌شنبه، یکشنبه ← یک‌شنبه، سه‌شنبه) */
export function faWeekday(wd: string) {
  return wd
    .replace(/^(یک|سه|پنج)\s?شنبه$/, "$1‌شنبه")
    .replace(/^(دو|چهار)\s?شنبه$/, "$1شنبه");
}

const isSameYear = (d: Date) => d.getFullYear() === new Date().getFullYear();

const locale = () => (getLang() === "fa" ? "fa-IR" : "en-US");

/** ساعت با ارقام و قالب زبان فعلی (۲۴ساعته) */
function timeLabel(d: Date) {
  return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** تاریخ شمسی (fa) یا میلادی (en) با ماه/روز — اگر سال با سال جاری فرق داشت، سال هم می‌آید */
export function dateLabel(d: Date, withWeekday = false) {
  const lang = getLang();
  const opts: Intl.DateTimeFormatOptions = withWeekday
    ? { weekday: "long", day: "numeric", month: "long", ...(isSameYear(d) ? {} : { year: "numeric" }) }
    : { day: "numeric", month: "long", ...(isSameYear(d) ? {} : { year: "numeric" }) };
  try {
    if (lang === "fa") {
      if (!withWeekday) return d.toLocaleDateString("fa-IR", opts);
      const parts = new Intl.DateTimeFormat("fa-IR", opts).formatToParts(d);
      const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
      const wd = faWeekday(get("weekday"));
      const md = [get("day"), get("month"), get("year")].filter(Boolean).join(" ");
      if (wd && md) return `${wd}، ${md}`;
      return md || wd || d.toLocaleDateString("fa-IR", opts);
    }
    if (!withWeekday) return d.toLocaleDateString("en-US", opts);
    const parts = new Intl.DateTimeFormat("en-US", opts).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const wd = get("weekday");
    const md = [get("month"), get("day"), get("year")].filter(Boolean).join(" ");
    if (wd && md) return `${wd}, ${md}`;
    return md || wd || d.toLocaleDateString("en-US", opts);
  } catch {
    return d.toLocaleDateString(lang === "fa" ? "fa-IR" : "en-US", opts);
  }
}

export const clock = (s: number) => {
  const sec = Math.max(0, Math.round(s));
  return num(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`);
};

export const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
export const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

export function dayGroup(ts: number) {
  const today = new Date().setHours(0, 0, 0, 0);
  if (ts >= today) return t("common.today");
  return ts >= today - 86400000 ? t("common.yesterday") : t("common.earlier");
}

export function when(ts: number) {
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = timeLabel(d);
  if (diff === 0) return getLang() === "fa" ? `امروز، ${time}` : `Today, ${time}`;
  if (diff === 1) return t("common.yesterday");
  return dateLabel(d);
}

/** تاریخ کوتاه مثل «سه‌شنبه، ۹ دی» / "Tuesday, January 9" برای فوتر کارت‌ها (با سال اگر سال دیگری باشد) */
export function shortDate(ts: number) {
  return dateLabel(new Date(ts), true);
}

/** Full date + time, e.g. «۸ دی، ۱۴:۳۰» / "January 8, 14:30" (با سال اگر سال دیگری باشد) */
export function whenFull(ts: number) {
  const d = new Date(ts);
  const date = dateLabel(d);
  const time = timeLabel(d);
  return getLang() === "fa" ? `${date}، ${time}` : `${date}, ${time}`;
}

export function reminderLabel(ts: number) {
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = timeLabel(d);
  if (diff === 0) return getLang() === "fa" ? `امروز ${time}` : `Today ${time}`;
  if (diff === -1) return getLang() === "fa" ? `فردا ${time}` : `Tomorrow ${time}`;
  if (diff === 1) return getLang() === "fa" ? `دیروز ${time}` : `Yesterday ${time}`;
  return getLang() === "fa" ? `${dateLabel(d)}، ${time}` : `${dateLabel(d)}, ${time}`;
}

export function toLocalInput(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function atTime(base: Date, addDays: number, hour: number, minute = 0) {
  const d = new Date(base);
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

export function formatMB(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return getLang() === "fa" ? "۰ مگابایت" : "0 MB";
  const mb = bytes / 1000000;
  const txt = mb >= 100 ? mb.toFixed(0) : mb.toFixed(1);
  return getLang() === "fa" ? `${fa(txt.replace(".", "٫"))} مگابایت` : `${txt} MB`;
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return getLang() === "fa" ? "۰" : "0";
  if (bytes >= 1000000) return formatMB(bytes);
  if (bytes >= 1000) {
    return getLang() === "fa" ? `${fa((bytes / 1000).toFixed(0))} کیلوبایت` : `${(bytes / 1000).toFixed(0)} KB`;
  }
  return getLang() === "fa" ? `${fa(bytes)} بایت` : `${Math.round(bytes)} B`;
}

export function guessCategory(text: string): Category {
  if (/جلسه|تیم|مشتری|قرار|meeting/i.test(text)) return "meeting";
  if (/بخرم|خرید|باید|یادم|انجام|تماس|بفرستم|todo|buy/i.test(text)) return "task";
  if (/ایده|پروژه|طرح|idea/i.test(text)) return "idea";
  return "personal";
}

export const autoTitle = (tStr: string) => {
  const first = tStr.trim().split(/[.؟!?\n،]/)[0].trim().split(/\s+/);
  const head = first.slice(0, 5).join(" ") + (first.length > 5 ? "…" : "");
  return head || t("note.voiceFallback");
};

export const newNote = (p: Partial<Note> = {}): Note => {
  const now = Date.now();
  return {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    title: "",
    body: "",
    color: "cream",
    category: "personal",
    createdAt: now,
    updatedAt: now,
    duration: 0,
    favorite: false,
    pinned: false,
    archived: false,
    isList: false,
    done: [],
    highlights: [],
    reminderAt: null,
    audioId: null,
    ...p,
  };
};

export const newTask = (title: string, p: Partial<Task> = {}): Task => {
  const now = Date.now();
  return {
    id: "tsk_" + now.toString(36) + Math.random().toString(36).slice(2, 6),
    title: title.trim(),
    done: false,
    priority: "normal",
    dueAt: null,
    createdAt: now,
    completedAt: null,
    ...p,
  };
};

export function join(a: string, b: string) {
  if (!a) return b.replace(/^\s+/, "");
  if (!b) return a;
  const glue = a.endsWith("\n") || /^[\n.،,؟?!:]/.test(b) ? "" : " ";
  return a + glue + b;
}

export const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
