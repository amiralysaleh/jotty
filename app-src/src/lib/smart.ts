// پیشنهاد هوشمند محلی (کاملاً قطعی و آفلاین — بدون مدل زبانی و بدون اینترنت)
// خطوطی مثل «یادآوری فردا ساعت ۹ جلسه»، «تسک: خرید نان»، «- [ ] پرداخت قبض» را
// به پیشنهاد یادآور/تسک با تاریخ و ساعت استخراج‌شده تبدیل می‌کند.

import { t } from "./i18n";

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function normalizeKeepLength(s: string) {
  let out = "";
  for (const ch of String(s || "")) {
    const code = ch.charCodeAt(0);
    if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (ch === "ي" || ch === "ى") out += "ی";
    else if (ch === "ك") out += "ک";
    else if (ch === "آ" || ch === "أ" || ch === "إ") out += "ا";
    else if (ch === "\u200c" || ch === "\u200d" || ch === "‌") out += " ";
    else out += ch.toLowerCase();
  }
  return out;
}

export function normalizePersian(s: string) {
  return normalizeKeepLength(s).replace(/\s+/g, " ").trim();
}

const REMINDER_PREFIX =
  /^(?:[-*•·]\s*)?(?:یاداوری|یاداور|هشدار|الارم|آلارم|زنگ یاداور|زنگ|reminder|remind me|remind|alert)(?=\s|[:،,\-–—]|$)[\s:،,\-–—]*/i;
const TASK_PREFIX =
  /^(?:[-*•·]\s*)?(?:\[\s*\]\s*)?(?:تسک|کار|وظیفه|todo|to-do|task|یادم باشه|انجام بده)(?=\s|[:،,\-–—]|$)[\s:،,\-–—]*/i;
const CHECKBOX_PREFIX = /^(?:[-*•·]\s*)?(?:\[\s?\]|☐|□|✓)\s*/;

const FA_WEEKDAYS: [string, number][] = [
  ["چهارشنبه", 3],
  ["پنج شنبه", 4],
  ["پنجشنبه", 4],
  ["سه شنبه", 2],
  ["یک شنبه", 0],
  ["دوشنبه", 1],
  ["شنبه", 6],
  ["جمعه", 5],
];
const EN_WEEKDAYS: [string, number][] = [
  ["wednesday", 3],
  ["thursday", 4],
  ["tuesday", 2],
  ["monday", 1],
  ["saturday", 6],
  ["sunday", 0],
  ["friday", 5],
];

const PERIOD_RE_SRC =
  "(نصف شب|بامداد|قبل از ظهر|بعد از ظهر|بعدازظهر|صبح|ظهر|عصر|شب|امشب|midnight|noon|morning|afternoon|evening|tonight|am|pm)";

function periodHour(period: string): number | null {
  switch (period) {
    case "صبح":
    case "بامداد":
    case "morning":
      return 8;
    case "ظهر":
    case "noon":
    case "afternoon":
      return 12;
    case "عصر":
    case "بعد از ظهر":
    case "بعدازظهر":
    case "evening":
      return 17;
    case "شب":
      return 20;
    case "امشب":
    case "tonight":
      return 21;
    case "نصف شب":
    case "midnight":
      return 0;
    default:
      return null;
  }
}

function applyPeriod(hour: number, period: string) {
  if (!period) return hour;
  const p = period.toLowerCase();
  if (p === "pm" || p === "afternoon" || p === "evening" || p === "عصر" || p === "بعد از ظهر" || p === "بعدازظهر" || p === "شب" || p === "tonight") {
    if (hour < 12) return hour + 12;
    return hour;
  }
  if (p === "ظهر" || p === "noon") return hour >= 1 && hour <= 11 ? hour + 12 : hour;
  if (p === "am" || p === "morning" || p === "صبح" || p === "بامداد" || p === "قبل از ظهر") {
    if (hour === 12) return 0;
    return hour;
  }
  return hour;
}

interface TimeSpec {
  hour: number;
  minute: number;
  start: number;
  end: number;
  periodOnly?: string;
}

function extractTime(str: string): TimeSpec | null {
  let m: RegExpExecArray | null;
  const reSaat = new RegExp(
    `ساعت\\s*([01]?\\d|2[0-3])(?:\\s*[:.]\\s*([0-5]\\d)|\\s*و\\s*(ربع|نیم\\s*ساعت|نیم|([1-5]?\\d))|\\s*(ربع|نیم))?(?:\\s*${PERIOD_RE_SRC})?`,
  );
  m = reSaat.exec(str);
  if (m) {
    let hour = Number(m[1]);
    let minute = 0;
    if (m[2] != null) minute = Number(m[2]);
    else if (m[3] != null) {
      if (m[3].startsWith("ربع")) minute = 15;
      else if (m[3].startsWith("نیم")) minute = 30;
    } else if (m[4] != null) minute = Number(m[4]);
    else if (m[5] != null) minute = m[5] === "ربع" ? 15 : 30;
    if (m[6]) hour = applyPeriod(hour, m[6]);
    return { hour, minute, start: m.index, end: m.index + m[0].length };
  }

  const reColon = new RegExp(
    `(?:^|\\s)([01]?\\d|2[0-3])\\s*[:.]\\s*([0-5]\\d)(?:\\s*${PERIOD_RE_SRC})?(?=$|[\\s،,.:;!؟?])`,
  );
  m = reColon.exec(str);
  if (m) {
    const lead = m[0].length - m[0].trimStart().length;
    let hour = Number(m[1]);
    if (m[3]) hour = applyPeriod(hour, m[3]);
    return { hour, minute: Number(m[2]), start: m.index + lead, end: m.index + m[0].length };
  }

  const reHourPeriod = new RegExp(`(?:^|\\s)([01]?\\d|2[0-3])\\s*${PERIOD_RE_SRC}(?=$|[\\s،,.:;!؟?])`);
  m = reHourPeriod.exec(str);
  if (m) {
    const lead = m[0].length - m[0].trimStart().length;
    return { hour: applyPeriod(Number(m[1]), m[2]), minute: 0, start: m.index + lead, end: m.index + m[0].length };
  }

  const rePeriod = new RegExp(`(?:^|\\s)${PERIOD_RE_SRC}(?=$|[\\s،,.:;!؟?])`);
  m = rePeriod.exec(str);
  if (m) {
    const lead = m[0].length - m[0].trimStart().length;
    const h = periodHour(m[1]);
    if (h != null) return { hour: h, minute: 0, start: m.index + lead, end: m.index + m[0].length, periodOnly: m[1] };
  }
  return null;
}

interface DateSpec {
  off?: number;
  wd?: number;
  tonight?: boolean;
  start: number;
  end: number;
}

function extractDate(str: string): DateSpec | null {
  const patterns: { re: RegExp; off: number; tonight?: boolean }[] = [
    { re: /(?:^|\s)پس\s*فردا(?=$|[\s،,.:;!؟?])/, off: 2 },
    { re: /(?:^|\s)فردا(?=$|[\s،,.:;!؟?])/, off: 1 },
    { re: /(?:^|\s)امروز(?=$|[\s،,.:;!؟?])/, off: 0 },
    { re: /(?:^|\s)امشب(?=$|[\s،,.:;!؟?])/, off: 0, tonight: true },
    { re: /(?:^|\s)tonight(?=$|[\s،,.:;!؟?])/, off: 0, tonight: true },
  ];
  for (const p of patterns) {
    const m = p.re.exec(str);
    if (m) {
      const lead = m[0].length - m[0].trimStart().length;
      return { off: p.off, tonight: !!p.tonight, start: m.index + lead, end: m.index + m[0].length };
    }
  }
  for (const [name, wd] of FA_WEEKDAYS) {
    const re = new RegExp(`(?:^|\\s)${name}(?=$|[\\s،,.:;!؟?])`);
    const m = re.exec(str);
    if (m) {
      const lead = m[0].length - m[0].trimStart().length;
      return { wd, start: m.index + lead, end: m.index + m[0].length };
    }
  }
  for (const [name, wd] of EN_WEEKDAYS) {
    const re = new RegExp(`(?:^|\\s)${name}(?=$|[\\s،,.:;!؟?])`);
    const m = re.exec(str);
    if (m) {
      const lead = m[0].length - m[0].trimStart().length;
      return { wd, start: m.index + lead, end: m.index + m[0].length };
    }
  }
  return null;
}

function addDays(date: Date, n: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function computeDue(now: Date, dateSpec: DateSpec | null, timeSpec: TimeSpec | null) {
  const today = startOfDay(now);
  let day: Date | null = null;
  if (dateSpec) {
    if (dateSpec.off != null) day = addDays(today, dateSpec.off);
    else if (dateSpec.wd != null) {
      const diff = (dateSpec.wd - now.getDay() + 7) % 7;
      day = addDays(today, diff);
    }
  }
  let hour: number;
  let minute: number;
  if (timeSpec) {
    hour = timeSpec.hour;
    minute = timeSpec.minute;
  } else if (dateSpec && dateSpec.tonight) {
    hour = 21;
    minute = 0;
  } else {
    hour = 9;
    minute = 0;
  }
  let due = new Date((day || today).getTime());
  due.setHours(hour, minute, 0, 0);
  const nowMs = now.getTime();
  if (day) {
    if (due.getTime() <= nowMs) {
      if (dateSpec && dateSpec.wd != null) due = addDays(due, 7);
      else if (dateSpec && dateSpec.off === 0) due = addDays(due, 1);
      else due = new Date(nowMs + 60 * 60 * 1000);
    }
  } else if (due.getTime() <= nowMs + 30000) {
    due = addDays(due, 1);
  }
  return due;
}

function splitSentences(line: string) {
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const isEnd = ch === "!" || ch === "؟" || ch === "?" || ch === ";" || ch === "؛" || ch === "." || ch === "۔";
    if (isEnd) {
      const prev = line[i - 1] || "";
      const next = line[i + 1] || "";
      if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue;
      if (next && !/\s/.test(next)) continue;
      parts.push(line.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < line.length) parts.push(line.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

export interface SmartSuggestion {
  kind: "task" | "reminder";
  title: string;
  priority: "normal" | "important" | "urgent";
  dueAt: number | null;
  raw: string;
}

/** استخراج پیشنهادها از متن یادداشت */
export function extractSuggestions(text: string, now = new Date()): SmartSuggestion[] {
  const out: SmartSuggestion[] = [];
  const seen = new Set<string>();
  const srcLines = String(text || "").split(/\r?\n/);
  for (const line of srcLines) {
    for (const sentence of splitSentences(line)) {
      const norm = normalizeKeepLength(sentence);
      if (!norm.trim()) continue;

      let kind: "task" | "reminder" | null = null;
      let prefixLen = 0;
      let m = REMINDER_PREFIX.exec(norm);
      if (m && m[0].length) {
        kind = "reminder";
        prefixLen = m[0].length;
      } else {
        m = TASK_PREFIX.exec(norm);
        if (m && m[0].length) {
          kind = "task";
          prefixLen = m[0].length;
        } else {
          m = CHECKBOX_PREFIX.exec(norm);
          if (m && m[0].length) {
            kind = "task";
            prefixLen = m[0].length;
          }
        }
      }
      if (!kind) continue;

      const remOrig = sentence.slice(prefixLen);
      const remNorm = norm.slice(prefixLen);
      if (!remNorm.trim()) continue;

      const cuts: [number, number][] = [];
      let dueAt: number | null = null;

      let priority: "normal" | "important" | "urgent" = "normal";
      const urgentRe = /(?:^|\s)(?:فوری|خیلی مهم|urgent|asap)(?=$|[\s،,.:;!؟?])/i;
      const importantRe = /(?:^|\s)(?:مهم|important)(?=$|[\s،,.:;!؟?])/i;
      let pm = urgentRe.exec(remNorm);
      if (pm) {
        priority = "urgent";
        const lead = pm[0].length - pm[0].trimStart().length;
        cuts.push([pm.index + lead, pm.index + pm[0].length]);
      } else {
        pm = importantRe.exec(remNorm);
        if (pm) {
          priority = "important";
          const lead = pm[0].length - pm[0].trimStart().length;
          cuts.push([pm.index + lead, pm.index + pm[0].length]);
        }
      }

      if (kind === "reminder") {
        const dateSpec = extractDate(remNorm);
        const timeSpec = extractTime(remNorm);
        dueAt = computeDue(now, dateSpec, timeSpec).getTime();
        if (dateSpec) cuts.push([dateSpec.start, dateSpec.end]);
        if (timeSpec) cuts.push([timeSpec.start, timeSpec.end]);
      }

      const mask = remOrig.split("");
      for (const [s, e] of cuts) {
        for (let i = Math.max(0, s); i < Math.min(mask.length, e); i++) mask[i] = " ";
      }
      let title = mask
        .join("")
        .replace(/\s+/g, " ")
        .replace(/^[\s،,.:;؛\-–—]+/, "")
        .replace(/[\s،,.:;؛\-–—]+$/, "")
        .trim();
      if (!title) title = remOrig.trim() || (kind === "reminder" ? t("smart.fallbackReminder") : t("smart.fallbackTask"));

      const key = kind + "|" + title + "|" + (dueAt || "");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind, title, priority, dueAt, raw: sentence });
      if (out.length >= 12) return out;
    }
  }
  return out;
}

export function firstReminderSuggestion(text: string, now = new Date()): SmartSuggestion | null {
  return extractSuggestions(text, now).find((s) => s.kind === "reminder") || null;
}
