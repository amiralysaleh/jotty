import type { Category, ColorKey, Note, Task } from "./types";

export const COLORS: Record<
  ColorKey,
  { bg: string; ink: string; paper: string; name: string; cardBorder: string; cardSoft: string }
> = {
  orange: {
    bg: "#f8a01c",
    ink: "#1f1300",
    paper: "#FDEBD0",
    name: "نارنجی",
    cardBorder: "#f0a64a",
    cardSoft: "#fff4e2",
  },
  blue: {
    bg: "#0A6CFF",
    ink: "#ffffff",
    paper: "#DFEBFF",
    name: "آبی",
    cardBorder: "#7aa7ff",
    cardSoft: "#f0f5ff",
  },
  yellow: {
    bg: "#FFD23F",
    ink: "#1f1700",
    paper: "#FFF4C7",
    name: "زرد",
    cardBorder: "#f0c94a",
    cardSoft: "#fffbe8",
  },
  sky: {
    bg: "#40CBFF",
    ink: "#00202e",
    paper: "#DDF4FF",
    name: "آسمانی",
    cardBorder: "#7fd9f7",
    cardSoft: "#f0faff",
  },
  green: {
    bg: "#B5E37A",
    ink: "#15240a",
    paper: "#EBF7DA",
    name: "سبز",
    cardBorder: "#a8d478",
    cardSoft: "#f4fbe9",
  },
  cream: {
    bg: "#F6ECC8",
    ink: "#211c0a",
    paper: "#F8F0D2",
    name: "کرم",
    cardBorder: "#ddc98a",
    cardSoft: "#fdf9ec",
  },
};

export const CATEGORIES: Record<Category, string> = {
  idea: "ایده",
  task: "کارها",
  meeting: "جلسه",
  personal: "شخصی",
};

export const COLOR_CYCLE: ColorKey[] = ["orange", "blue", "yellow", "sky", "green", "cream"];

export const fa = (n: number | string) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
export const faNum = fa;

export const PAST_REMINDER_ERROR = "زمان یادآور نمی‌تواند در گذشته باشد";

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

/** تاریخ شمسی با ماه/روز — اگر سال با سال جاری فرق داشت، سال هم می‌آید */
export function dateLabel(d: Date, withWeekday = false) {
  const opts: Intl.DateTimeFormatOptions = withWeekday
    ? { weekday: "long", day: "numeric", month: "long", ...(isSameYear(d) ? {} : { year: "numeric" }) }
    : { day: "numeric", month: "long", ...(isSameYear(d) ? {} : { year: "numeric" }) };
  try {
    if (!withWeekday) return d.toLocaleDateString("fa-IR", opts);
    const parts = new Intl.DateTimeFormat("fa-IR", opts).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const wd = faWeekday(get("weekday"));
    const md = [get("day"), get("month"), get("year")].filter(Boolean).join(" ");
    if (wd && md) return `${wd}، ${md}`;
    return md || wd || d.toLocaleDateString("fa-IR", opts);
  } catch {
    return d.toLocaleDateString("fa-IR", opts);
  }
}

export const clock = (s: number) => {
  const sec = Math.max(0, Math.round(s));
  return fa(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`);
};

export const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
export const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

export function dayGroup(ts: number) {
  const today = new Date().setHours(0, 0, 0, 0);
  if (ts >= today) return "امروز";
  return ts >= today - 86400000 ? "دیروز" : "قبلاً";
}

export function when(ts: number) {
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `امروز، ${time}`;
  if (diff === 1) return "دیروز";
  return dateLabel(d);
}

/** تاریخ کوتاه مثل «سه‌شنبه، ۹ دی» برای فوتر کارت‌ها (با سال اگر سال دیگری باشد) */
export function shortDate(ts: number) {
  return dateLabel(new Date(ts), true);
}

/** Full date + time, e.g. «۸ دی، ۱۴:۳۰» (با سال اگر سال دیگری باشد) */
export function whenFull(ts: number) {
  const d = new Date(ts);
  const date = dateLabel(d);
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  return `${date}، ${time}`;
}

export function reminderLabel(ts: number) {
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `امروز ${time}`;
  if (diff === -1) return `فردا ${time}`;
  if (diff === 1) return `دیروز ${time}`;
  return `${dateLabel(d)}، ${time}`;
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
  if (!Number.isFinite(bytes) || bytes <= 0) return "۰ مگابایت";
  const mb = bytes / 1000000;
  const txt = mb >= 100 ? mb.toFixed(0) : mb.toFixed(1);
  return `${fa(txt.replace(".", "٫"))} مگابایت`;
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "۰";
  if (bytes >= 1000000) return formatMB(bytes);
  if (bytes >= 1000) return `${fa((bytes / 1000).toFixed(0))} کیلوبایت`;
  return `${fa(bytes)} بایت`;
}

export function guessCategory(text: string): Category {
  if (/جلسه|تیم|مشتری|قرار|meeting/i.test(text)) return "meeting";
  if (/بخرم|خرید|باید|یادم|انجام|تماس|بفرستم|todo|buy/i.test(text)) return "task";
  if (/ایده|پروژه|طرح|idea/i.test(text)) return "idea";
  return "personal";
}

export const autoTitle = (t: string) => {
  const first = t.trim().split(/[.؟!?\n،]/)[0].trim().split(/\s+/);
  const head = first.slice(0, 5).join(" ") + (first.length > 5 ? "…" : "");
  return head || "یادداشت صوتی";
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
