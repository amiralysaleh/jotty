// ساخت فایل تقویم .ics برای یادآورها (سازگار با Apple Calendar، Google Calendar، Outlook و …)

import { t } from "./i18n";

function icsEscape(text: string) {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function icsDate(date: Date | number) {
  const d = new Date(date);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function foldLine(line: string) {
  if (line.length <= 72) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 72));
  rest = rest.slice(72);
  while (rest.length > 0) {
    parts.push(" " + rest.slice(0, 71));
    rest = rest.slice(71);
  }
  return parts.join("\r\n");
}

export function buildIcs({
  uid,
  title,
  description = "",
  start,
  alarmMinutesBefore = 10,
}: {
  uid: string;
  title: string;
  description?: string;
  start: number | Date;
  alarmMinutesBefore?: number;
}) {
  const startDate = new Date(start);
  const endDate = new Date(startDate.getTime() + 30 * 60 * 1000);
  const stamp = icsDate(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Jotty//FA//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}@jotty`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsDate(startDate)}`,
    `DTEND:${icsDate(endDate)}`,
    `SUMMARY:${icsEscape(title || t("ics.defaultTitle"))}`,
    `DESCRIPTION:${icsEscape(description || t("ics.defaultDesc"))}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(title || t("ics.defaultTitle"))}`,
    `TRIGGER:-PT${Math.max(0, Math.round(alarmMinutesBefore))}M`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function icsFilename(reminderAt: number) {
  const d = new Date(reminderAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `jotty-reminder-${stamp}.ics`;
}

export function downloadIcs(uid: string, title: string, description: string, reminderAt: number) {
  const content = buildIcs({ uid, title, description, start: reminderAt });
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = icsFilename(reminderAt);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
