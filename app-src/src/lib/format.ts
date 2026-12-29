import type { Category, ColorKey, Note } from "./types";

export const COLORS: Record<ColorKey, { bg: string; ink: string; paper: string; name: string }> = {
  orange: { bg: "#f8a01c", ink: "#1f1300", paper: "#FDEBD0", name: "نارنجی" },
  blue: { bg: "#0A6CFF", ink: "#ffffff", paper: "#DFEBFF", name: "آبی" },
  yellow: { bg: "#FFD23F", ink: "#1f1700", paper: "#FFF4C7", name: "زرد" },
  sky: { bg: "#40CBFF", ink: "#00202e", paper: "#DDF4FF", name: "آسمانی" },
  green: { bg: "#B5E37A", ink: "#15240a", paper: "#EBF7DA", name: "سبز" },
  cream: { bg: "#F6ECC8", ink: "#211c0a", paper: "#F8F0D2", name: "کرم" },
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
  return d.toLocaleDateString("fa-IR", { month: "long", day: "numeric" });
}

/** Full date + time, e.g. «۸ دی، ۱۴:۳۰» */
export function whenFull(ts: number) {
  const d = new Date(ts);
  const date = d.toLocaleDateString("fa-IR", { month: "long", day: "numeric" });
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  return `${date}، ${time}`;
}

export function reminderLabel(ts: number) {
  const d = new Date(ts);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `امروز ${time}`;
  if (diff === 1) return `فردا ${time}`;
  if (diff === -1) return `دیروز ${time}`;
  return `${d.toLocaleDateString("fa-IR", { month: "long", day: "numeric" })}، ${time}`;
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
    archived: false,
    isList: false,
    done: [],
    highlights: [],
    reminderAt: null,
    audioId: null,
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
