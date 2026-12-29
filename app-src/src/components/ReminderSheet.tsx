import { useMemo, useState } from "react";
import Sheet from "./Sheet";
import { PAST_REMINDER_ERROR, atTime, reminderLabel, toLocalInput } from "../lib/format";
import { firstReminderSuggestion } from "../lib/smart";

interface Props {
  noteTitle?: string;
  body?: string;
  initialAt: number | null;
  onSave: (ts: number | null) => void;
  onClose: () => void;
}

export default function ReminderSheet({ body = "", initialAt, onSave, onClose }: Props) {
  const suggestion = useMemo(() => (body ? firstReminderSuggestion(body) : null), [body]);
  const now = Date.now();
  const tonight = atTime(new Date(now), new Date(now).getHours() < 21 ? 0 : 1, 21, 0);
  const tomorrow = atTime(new Date(now), 1, 9, 0);
  const [value, setValue] = useState(() => toLocalInput(initialAt || suggestion?.dueAt || now + 3600000));
  const parsed = new Date(value).getTime();
  const isPast = Number.isFinite(parsed) && parsed < now;
  const [error, setError] = useState(() => (initialAt && initialAt < now ? PAST_REMINDER_ERROR : ""));

  const changeValue = (v: string) => {
    setValue(v);
    const t = new Date(v).getTime();
    if (!v || !Number.isFinite(t)) setError("زمان یادآور را مشخص کن");
    else if (t < Date.now()) setError(PAST_REMINDER_ERROR);
    else setError("");
  };

  const apply = () => {
    const t = new Date(value).getTime();
    if (!value || !Number.isFinite(t)) {
      setError("زمان یادآور را مشخص کن");
      return;
    }
    if (t < Date.now()) {
      setError(PAST_REMINDER_ERROR);
      return;
    }
    onSave(t);
    onClose();
  };

  const quick = (ts: number) => changeValue(toLocalInput(ts));

  return (
    <Sheet label="یادآور" onClose={onClose}>
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />
      <h2 className="text-lg font-extrabold text-white">یادآور</h2>
      <p className="mt-1 text-xs leading-5 text-white/65">
        وقتش رو انتخاب کن یا فایل تقویم (<bdi dir="ltr">.ics</bdi>) رو به تقویم گوشی اضافه کن.
      </p>

      <input
        type="datetime-local"
        aria-label="تاریخ و ساعت یادآور"
        value={value}
        min={toLocalInput(now)}
        onChange={(e) => changeValue(e.target.value)}
        style={{ colorScheme: "dark", WebkitTextFillColor: "#fff" }}
        className="mt-4 w-full rounded-2xl border border-white/15 bg-[#111] px-4 py-3 text-base text-white outline-none [color-scheme:dark]"
      />

      {(error || isPast) && (
        <p data-error="past-reminder" role="alert" className="mt-2 text-xs font-medium leading-5 text-[#ff8a8f]">
          {error || PAST_REMINDER_ERROR}
        </p>
      )}

      <div className="no-scrollbar scroll-x -mx-1 mt-3 flex gap-2 px-1">
        <button
          type="button"
          onClick={() => quick(now + 3600000)}
          className="shrink-0 rounded-full border border-white/20 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85 active:scale-95"
        >
          ۱ ساعت دیگر
        </button>
        <button
          type="button"
          onClick={() => quick(tonight)}
          className="shrink-0 rounded-full border border-white/20 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85 active:scale-95"
        >
          امشب ۲۱:۰۰
        </button>
        <button
          type="button"
          onClick={() => quick(tomorrow)}
          className="shrink-0 rounded-full border border-white/20 bg-white/[0.06] px-3 py-1.5 text-xs text-white/85 active:scale-95"
        >
          فردا ۹:۰۰
        </button>
      </div>

      {suggestion && suggestion.dueAt && (
        <button
          type="button"
          onClick={() => quick(suggestion.dueAt!)}
          className="mt-3 flex w-full items-center justify-between gap-2 rounded-2xl bg-[#f8a01c]/15 px-4 py-3 text-right text-xs text-[#ffd79a]"
        >
          <span className="min-w-0">
            <span className="block text-white/65">پیشنهاد از متن یادداشت</span>
            <span className="block truncate font-bold">{suggestion.title}</span>
          </span>
          <span className="shrink-0 rounded-full bg-[#f8a01c] px-3 py-1.5 font-bold text-black">
            {reminderLabel(suggestion.dueAt)}
          </span>
        </button>
      )}

      <div className="mt-5 flex gap-2">
        {initialAt && (
          <button
            type="button"
            onClick={() => {
              onSave(null);
              onClose();
            }}
            className="rounded-full bg-white/10 px-4 py-3 text-sm font-bold text-white/80 active:scale-95"
          >
            حذف یادآور
          </button>
        )}
        <button
          type="button"
          onClick={apply}
          data-action="save-reminder"
          disabled={isPast || !value}
          className="flex-1 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95 disabled:opacity-50"
        >
          ذخیره یادآور
        </button>
      </div>
    </Sheet>
  );
}
