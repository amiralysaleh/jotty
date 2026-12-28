// ساخت فایل تقویم .ics برای ریمایندرها (سازگار با Apple Calendar، Google Calendar، Outlook و ...)

function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function icsDate(date) {
  const d = new Date(date);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

// شکستن خطوط بلند طبق RFC 5545 (هر خط حداکثر ~۷۴ کاراکتر)
function foldLine(line) {
  if (line.length <= 72) return line;
  const parts = [];
  let rest = line;
  parts.push(rest.slice(0, 72));
  rest = rest.slice(72);
  while (rest.length > 0) {
    parts.push(' ' + rest.slice(0, 71));
    rest = rest.slice(71);
  }
  return parts.join('\r\n');
}

export function buildIcs({ uid, title, description = '', start, alarmMinutesBefore = 10 }) {
  const startDate = new Date(start);
  const endDate = new Date(startDate.getTime() + 30 * 60 * 1000);
  const stamp = icsDate(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TinyASR Voice Notes//FA//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@tinyasr-voice-notes`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsDate(startDate)}`,
    `DTEND:${icsDate(endDate)}`,
    `SUMMARY:${icsEscape(title || 'یادآور')}`,
    `DESCRIPTION:${icsEscape(description || 'یادآور از برنامه ویس‌نوت آفلاین')}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title || 'یادآور')}`,
    `TRIGGER:-PT${Math.max(0, Math.round(alarmMinutesBefore))}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function icsFilename(reminder) {
  const d = new Date(reminder.dueAt);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `yadavar-${stamp}.ics`;
}
