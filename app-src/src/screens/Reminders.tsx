import { useMemo, useRef, useState } from "react";
import {
  Bell,
  CalendarPlus,
  Check,
  Clock,
  Download,
  Settings2,
  StickyNote,
  Sunrise,
} from "lucide-react";
import { PAST_REMINDER_ERROR, atTime, fa, lines, reminderLabel, toLocalInput } from "../lib/format";
import { downloadIcs } from "../lib/ics";
import type { Note } from "../lib/types";

interface Props {
  notes: Note[];
  onAddReminder: (title: string, at: number) => void;
  onUpdateNote: (id: string, p: Partial<Note>) => void;
  onOpenNote: (id: string) => void;
  onSettings: () => void;
  toast: (t: string) => void;
}

function reminderTitle(n: Note) {
  return n.title.trim() || lines(n.body)[0]?.slice(0, 40) || "یادآور";
}

export default function Reminders({ notes, onAddReminder, onUpdateNote, onOpenNote, onSettings, toast }: Props) {
  const [text, setText] = useState("");
  const [whenVal, setWhenVal] = useState(() => toLocalInput(Date.now() + 3600000));
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  const now = Date.now();
  const parsedWhen = new Date(whenVal).getTime();
  const isPast = Number.isFinite(parsedWhen) && parsedWhen < now;

  const changeWhen = (v: string) => {
    setWhenVal(v);
    const t = new Date(v).getTime();
    if (!v || !Number.isFinite(t)) setError("زمان یادآور را مشخص کن");
    else if (t < Date.now()) setError(PAST_REMINDER_ERROR);
    else setError("");
  };
  const endToday = useMemo(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  }, []);

  const list = useMemo(
    () =>
      notes
        .filter((n) => n.reminderAt != null && !n.archived)
        .sort((a, b) => (a.reminderAt as number) - (b.reminderAt as number)),
    [notes],
  );

  const overdue = list.filter((n) => (n.reminderAt as number) < now);
  const today = list.filter((n) => (n.reminderAt as number) >= now && (n.reminderAt as number) <= endToday);
  const upcoming = list.filter((n) => (n.reminderAt as number) > endToday);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const t = text.trim();
    const ts = new Date(whenVal).getTime();
    if (!t || !whenVal || !Number.isFinite(ts)) {
      toast("متن و زمان یادآور را مشخص کن");
      return;
    }
    if (ts < Date.now()) {
      setError(PAST_REMINDER_ERROR);
      toast(PAST_REMINDER_ERROR);
      return;
    }
    submittingRef.current = true;
    window.setTimeout(() => {
      submittingRef.current = false;
    }, 500);
    onAddReminder(t, ts);
    // فرم بلافاصله بعد از ثبت کامل خالی و برای یادآور بعدی آماده می‌شود
    setText("");
    setWhenVal(toLocalInput(Date.now() + 3600000));
    setError("");
    toast("یادآور ثبت شد");
  };

  const snooze = (n: Note, mins: number) => {
    onUpdateNote(n.id, { reminderAt: Date.now() + mins * 60000 });
    toast(mins === 15 ? "۱۵ دقیقه دیگر یادت می‌اندازم" : "۱ ساعت دیگر یادت می‌اندازم");
  };

  const snoozeTomorrow = (n: Note) => {
    onUpdateNote(n.id, { reminderAt: atTime(new Date(), 1, 9, 0) });
    toast("به فردا ۹:۰۰ موکول شد");
  };

  const done = (n: Note) => {
    onUpdateNote(n.id, { reminderAt: null });
    toast("یادآور انجام شد");
  };

  const exportIcs = (n: Note) => {
    downloadIcs(n.id, reminderTitle(n), lines(n.body).join(" ").slice(0, 400), n.reminderAt as number);
    toast("فایل ics ساخته شد");
  };

  const groups: { key: string; label: string; items: Note[]; tone: string }[] = [
    { key: "overdue", label: "عقب‌افتاده", items: overdue, tone: "text-[#ff8a8f]" },
    { key: "today", label: "امروز", items: today, tone: "text-[#f8a01c]" },
    { key: "future", label: "آینده", items: upcoming, tone: "text-white/45" },
  ];

  const renderItem = (n: Note, overdueItem = false) => (
    <li
      key={n.id}
      data-reminder-id={n.id}
      className={`rounded-2xl border p-3 ${
        overdueItem ? "border-[#e5484d]/35 bg-[#e5484d]/[0.06]" : "border-white/10 bg-[#171717]"
      }`}
    >
      <button
        type="button"
        onClick={() => onOpenNote(n.id)}
        aria-label={`باز کردن یادداشت ${reminderTitle(n)}`}
        className="flex w-full items-start gap-3 text-right"
      >
        <span
          className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${
            overdueItem ? "bg-[#e5484d]/20 text-[#ff8a8f]" : "bg-[#f8a01c]/15 text-[#f8a01c]"
          }`}
        >
          <Bell size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{reminderTitle(n)}</span>
          {lines(n.body).length > 0 && (
            <span className="mt-0.5 line-clamp-1 block text-xs text-white/45">{lines(n.body).join("، ")}</span>
          )}
          <span className={`mt-1 flex items-center gap-1.5 text-[11px] ${overdueItem ? "text-[#ff8a8f]" : "text-[#f8a01c]"}`}>
            <Clock size={11} />
            {reminderLabel(n.reminderAt as number)}
            {overdueItem && <span className="font-bold">· عقب‌افتاده</span>}
          </span>
        </span>
      </button>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-2.5">
        <button
          type="button"
          onClick={() => snooze(n, 15)}
          aria-label="۱۵ دقیقه بعد"
          className="rounded-full bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/70 active:scale-95"
        >
          ۱۵ دقیقه
        </button>
        <button
          type="button"
          onClick={() => snooze(n, 60)}
          aria-label="۱ ساعت بعد"
          className="rounded-full bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/70 active:scale-95"
        >
          ۱ ساعت
        </button>
        <button
          type="button"
          onClick={() => snoozeTomorrow(n)}
          aria-label="فردا ۹:۰۰"
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/70 active:scale-95"
        >
          <Sunrise size={11} />
          فردا
        </button>
        <button
          type="button"
          onClick={() => exportIcs(n)}
          aria-label="دانلود فایل تقویم ics"
          className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/70 active:scale-95"
        >
          <Download size={11} />
          <bdi dir="ltr">ics</bdi>
        </button>
        <button
          type="button"
          onClick={() => done(n)}
          aria-label="انجام شد"
          className="ms-auto inline-flex items-center gap-1 rounded-full bg-[#f8a01c] px-3 py-1.5 text-[11px] font-bold text-black active:scale-95"
        >
          <Check size={12} strokeWidth={3} />
          انجام شد
        </button>
      </div>
    </li>
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="safe-px flex-none" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <header className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold">یادآورها</h1>
            <p className="text-xs text-white/45">
              {fa(list.length)} یادآور · {fa(overdue.length)} عقب‌افتاده
            </p>
          </div>
          <button onClick={onSettings} className="btn-round bg-[#171717]" aria-label="تنظیمات">
            <Settings2 size={20} />
          </button>
        </header>

        <form
          onSubmit={submit}
          className="mt-4 rounded-2xl border border-white/10 bg-[#171717] p-3 focus-within:border-[#f8a01c]"
        >
          <div className="flex items-center gap-2">
            <Bell size={18} className="ms-1 shrink-0 text-[#f8a01c]" />
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="یادآور جدید"
              placeholder="یادآور جدید…"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-base outline-none placeholder:text-white/40"
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="datetime-local"
              aria-label="زمان یادآور جدید"
              data-reminder-input
              value={whenVal}
              min={toLocalInput(now)}
              onChange={(e) => changeWhen(e.target.value)}
              style={{ colorScheme: "dark", WebkitTextFillColor: "#fff" }}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#111] px-3 py-2 text-sm text-white outline-none [color-scheme:dark]"
            />
            <button
              type="submit"
              aria-label="ثبت یادآور"
              data-action="add-reminder"
              disabled={isPast}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#f8a01c] px-4 py-2 text-sm font-bold text-black active:scale-95 disabled:opacity-45"
            >
              <CalendarPlus size={16} />
              ثبت
            </button>
          </div>
          {(error || isPast) && (
            <p data-error="past-reminder" role="alert" className="mt-2 text-xs font-medium leading-5 text-[#ff8a8f]">
              {error || PAST_REMINDER_ERROR}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => changeWhen(toLocalInput(Date.now() + 15 * 60000))}
              className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-white/60"
            >
              ۱۵ دقیقه دیگر
            </button>
            <button
              type="button"
              onClick={() => changeWhen(toLocalInput(Date.now() + 3600000))}
              className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-white/60"
            >
              ۱ ساعت دیگر
            </button>
            <button
              type="button"
              onClick={() => changeWhen(toLocalInput(atTime(new Date(), new Date().getHours() < 21 ? 0 : 1, 21, 0)))}
              className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-white/60"
            >
              امشب ۲۱:۰۰
            </button>
            <button
              type="button"
              onClick={() => changeWhen(toLocalInput(atTime(new Date(), 1, 9, 0)))}
              className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-white/60"
            >
              فردا ۹:۰۰
            </button>
          </div>
        </form>
      </div>

      <div data-scroll="reminders" className="no-scrollbar scroll-y scroll-fill safe-px pt-5 pb-12">
        {list.length === 0 && (
          <div className="mt-10 flex flex-col items-center text-center">
            <span className="grid size-14 place-items-center rounded-full bg-white/[0.06] text-white/35">
              <Bell size={26} />
            </span>
            <p className="mt-3 text-sm font-bold text-white/70">هنوز یادآوری نداری</p>
            <p className="mt-1 max-w-64 text-xs leading-6 text-white/40">
              بالا یه یادآور تازه بساز؛ یا از منوی «⋯» هر کارت یادداشت، یادآور بهش اضافه کن.
            </p>
          </div>
        )}

        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <section key={g.key} className="mt-5" data-group={g.key}>
                <h2 className={`mb-2 flex items-center gap-2 text-xs font-medium ${g.tone}`}>
                  {g.label}
                  <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">{fa(g.items.length)}</span>
                </h2>
                <ul className="space-y-2">{g.items.map((n) => renderItem(n, g.key === "overdue"))}</ul>
              </section>
            ),
        )}

        <p className="mt-6 flex items-start gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 text-[11px] leading-5 text-white/40">
          <StickyNote size={13} className="mt-0.5 shrink-0" />
          <span>
            برای زنگ خوردن مطمئن وقتی <bdi dir="ltr">Jotty</bdi> کاملاً بسته است، از دکمهٔ «<bdi dir="ltr">ics</bdi>»
            پایین هر یادآور استفاده کن تا در تقویم گوشی ثبت شود.
          </span>
        </p>
      </div>
    </div>
  );
}
