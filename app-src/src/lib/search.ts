// نرمال‌سازی متن برای جست‌وجوی فارسی:
// «ي/ى/ئ» عربی → «ی» فارسی، «ك» عربی → «ک» فارسی، ارقام عربی/فارسی → ۰-۹ استاندارد،
// حذف اعراب و نیم‌فاصله/کنترل‌های جهت‌دهی، یکسان‌سازی فاصله‌ها و حروف کوچک انگلیسی.

const ARABIC_DIACRITICS = /[\u064b-\u065f\u0670\u0640]/g;
const BIDI_AND_JOINERS = /[\u200c\u200d\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function normalizeSearchText(input: string): string {
  const s = String(input ?? "");
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) as number;
    if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (ch === "ي" || ch === "ى" || ch === "ئ") out += "ی";
    else if (ch === "ك") out += "ک";
    else if (ch === "ة" || ch === "ۀ") out += "ه";
    else if (ch === "أ" || ch === "إ" || ch === "آ" || ch === "ٱ") out += "ا";
    else if (ch === "ؤ") out += "و";
    else out += ch;
  }
  return out
    .replace(ARABIC_DIACRITICS, "")
    .replace(BIDI_AND_JOINERS, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

export function searchIncludes(haystack: string, query: string): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  return normalizeSearchText(haystack).includes(q);
}
