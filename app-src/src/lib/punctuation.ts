// فرمان‌های صوتی نقطه‌گذاری (کاملاً محلی و قطعی)
// «نقطه» → «.» ، «ویرگول» → «،» ، «علامت سوال» → «؟» ، «خط بعد» → خط تازه و …

const FA_COMMANDS: [RegExp, string][] = [
  [/\s*(^|\s)علامت\s*سؤال(?=\s|$|[.؟!?])/g, "؟"],
  [/\s*(^|\s)علامت\s*سوال(?=\s|$|[.؟!?])/g, "؟"],
  [/\s*(^|\s)علامت\s*تعجب(?=\s|$|[.؟!?])/g, "!"],
  [/\s*(^|\s)دو\s*نقطه(?=\s|$|[.؟!?])/g, ":"],
  [/\s*(^|\s)(خط|سطر)\s*بعدی?(?=\s|$)\s*/g, "\n"],
  [/\s*(^|\s)ویرگول(?=\s|$|[.؟!?])/g, "،"],
  [/\s*(^|\s)نقطه(?=\s|$|[.؟!?])/g, "."],
];

const EN_COMMANDS: [RegExp, string][] = [
  [/\s*(^|\s)question\s+mark(?=\s|$)/gi, "?"],
  [/\s*(^|\s)exclamation\s+(?:mark|point)(?=\s|$)/gi, "!"],
  [/\s*(^|\s)colon(?=\s|$)/gi, ":"],
  [/\s*(^|\s)(?:new|next)\s+line(?=\s|$)\s*/gi, "\n"],
  [/\s*(^|\s)full\s+stop(?=\s|$)/gi, "."],
  [/\s*(^|\s)comma(?=\s|$)/gi, ","],
  [/\s*(^|\s)period(?=\s|$)/gi, "."],
];

export function applyCommands(text: string, lang: string, enabled: boolean): string {
  if (!enabled || !text) return text;
  const list = lang && /^en/i.test(lang) ? EN_COMMANDS : FA_COMMANDS;
  let out = text.trim();
  for (const [re, to] of list) out = out.replace(re, to);
  // بعد از علائم، فاصله‌های اضافه را جمع کن ولی خط‌های تازه را نگه دار
  out = out
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .join("\n");
  return out;
}

export const PUNCTUATION_HINT_FA = "مثلاً «نقطه» ← .، «ویرگول» ← ،، «علامت سوال» ← ؟، «خط بعد» ← ↵";
export const PUNCTUATION_HINT_EN = "e.g. “period” → . , “comma” → , , “question mark” → ? , “new line” → ↵";
