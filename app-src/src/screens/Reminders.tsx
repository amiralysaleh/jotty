import { useMemo, useState } from "react";
import {
  Bell,
  CalendarPlus,
  Check,
  Clock,
  Download,
  Search,
  Settings2,
  StickyNote,
  Sunrise,
  X,
} from "lucide-react";
import { atTime, fa, lines, reminderLabel, toLocalInput } from "../lib/format";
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

type RemFilter = "all" | "today" | "future" | "overdue";

function reminderTitle(n: Note) {
  return n.title.trim() || lines(n.body)[0]?.slice(0, 40) || "یادآور";
}

export default function Reminders({ notes, onAddReminder, onUpdateNote, onOpenNote, onSettings, toast }: Props) {
  const [text, setText] = useState("");
  const [whenVal, setWhenVal] = useState(() => toLocalInput(Date.now() + 3600000));
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<RemFilter>("all");

  const now = Date.now();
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

  // فیلتر جستجو
  const needle = q.trim().toLowerCase();
  const hit = (n: Note) => !needle || (reminderTitle(n) + " " + n.body).toLowerCase().includes(needle);
  const fOverdue = overdue.filter(hit);
  const fToday = today.filter(hit);
  const fUpcoming = upcoming.filter(hit);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    const ts = new Date(whenVal).getTime();
    if (!t || !Number.isFinite(ts)) {
      toast("متن و زمان یادآور را مشخص کن");
      return;
    }
    onAddReminder(t, ts);
    setText("");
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

  const quickOptions = [
    { label: "۱۵ دقیقه دیگر", ts: now + 15 * 60000 },
    { label: "۱ ساعت دیگر", ts: now + 3600000 },
    {
      label: "امشب ۲۱:۰۰",
      ts: atTime(new Date(now), new Date(now).getHours() < 21 ? 0 : 1, 21, 0),
    },
    { label: "فردا ۹:۰۰", ts: atTime(new Date(now), 1, 9, 0) },
  ];

  const chips: { key: RemFilter; label: string; count: number; amber?: boolean }[] = [
    { key: "all", label: "همه", count: list.length },
    { key: "today", label: "امروز", count: today.length },
    { key: "future", label: "آینده", count: upcoming.length },
    { key: "overdue", label: "عقب‌افتاده", count: overdue.length, amber: true },
  ];

  const groups: { key: Exclude<RemFilter, "all">; label: string; items: Note[]; tone: string }[] = [
    { key: "overdue", label: "عقب‌افتاده", items: fOverdue, tone: "text-[#ff8a8f]" },
    { key: "today", label: "امروز", items: fToday, tone: "text-[#f8a01c]" },
    { key: "future", label: "آینده", items: fUpcoming, tone: "text-white/45" },
  ];
  const visibleGroups = groups.filter((g) => (status === "all" || g.key === status) && g.items.length > 0);

  const renderItem = (n: Note, overdueItem = false) => (
    <li
      key={n.id}
      data-reminder-id={n.id}
      className={`glass-surface rounded-[22px] p-3 ${overdueItem ? "glass-tint-danger" : ""}`}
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
          <span
            className={`mt-1 flex items-center gap-1.5 text-[11px] ${
              overdueItem ? "text-[#ff8a8f]" : "text-[#f8a01c]"
            }`}
          >
            <Clock size={11} />
            {reminderLabel(n.reminderAt as number)}
            {overdueItem && <span className="font-bold">· عقب‌افتاده</span>}
          </span>
        </span>
      </button>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-white/[0.09] pt-2.5">
        <button
          type="button"
          onClick={() => snooze(n, 15)}
          aria-label="۱۵ دقیقه بعد"
          className="glass-chip rounded-full px-2.5 py-1.5 text-[11px]"
        >
          ۱۵ دقیقه
        </button>
        <button
          type="button"
          onClick={() => snooze(n, 60)}
          aria-label="۱ ساعت بعد"
          className="glass-chip rounded-full px-2.5 py-1.5 text-[11px]"
        >
          ۱ ساعت
        </button>
        <button
          type="button"
          onClick={() => snoozeTomorrow(n)}
          aria-label="فردا ۹:۰۰"
          className="glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px]"
        >
          <Sunrise size={11} />
          فردا
        </button>
        <button
          type="button"
          onClick={() => exportIcs(n)}
          aria-label="دانلود فایل تقویم ics"
          className="glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px]"
        >
          <Download size={11} />
          ics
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
      {/* هالهٔ محیطی نرم پشت بالای صفحه تا شیشه رنگ بگیرد */}
      <div className="glass-ambient absolute inset-x-0 top-0 z-0 h-72" aria-hidden />

      <div data-scroll="reminders" className="no-scrollbar scroll-y scroll-fill pt-0 pb-12">
        <div className="safe-px" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
          <header className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-extrabold">یادآورها</h1>
              <p className="text-xs text-white/45">
                {fa(list.length)} یادآور · {fa(overdue.length)} عقب‌افتاده
              </p>
            </div>
            <button onClick={onSettings} className="btn-round glass-chip" aria-label="تنظیمات">
              <Settings2 size={20} />
            </button>
          </header>

          <form
            data-glass="reminder-form"
            onSubmit={submit}
            className="glass-surface mt-4 rounded-[22px] p-3"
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
                value={whenVal}
                onChange={(e) => setWhenVal(e.target.value)}
                className="glass-field min-w-0 flex-1 rounded-2xl px-3 py-2 text-sm text-white outline-none [color-scheme:dark]"
              />
              <button
                type="submit"
                aria-label="ثبت یادآور"
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#f8a01c] px-4 py-2 text-sm font-bold text-black active:scale-95"
              >
                <CalendarPlus size={16} />
                ثبت
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {quickOptions.map((o) => {
                const activeQuick = whenVal === toLocalInput(o.ts);
                return (
                  <button
                    key={o.label}
                    type="button"
                    onClick={() => setWhenVal(toLocalInput(o.ts))}
                    aria-pressed={activeQuick}
                    className={`glass-chip rounded-full px-2.5 py-1 text-[11px] ${
                      activeQuick ? "glass-chip-active font-bold" : ""
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </form>
        </div>

        {/* نوار شیشه‌ای چسبان: جستجو + فیلتر زمانی */}
        <div className="glass-bar safe-px z-30 pb-1">
          <label className="glass-field mt-1 flex items-center gap-2.5 rounded-full px-4 py-2.5">
            <Search size={18} className="shrink-0 text-white/55" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="جستجو در یادآورها"
              placeholder="جستجو در یادآورها…"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40"
            />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="پاک کردن جستجو">
                <X size={16} />
              </button>
            )}
          </label>

          <div className="no-scrollbar scroll-x -mx-5 mt-3 flex gap-2 px-5 pb-1">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                data-filter={c.key}
                onClick={() => setStatus(c.key)}
                aria-pressed={status === c.key}
                className={`glass-chip flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm ${
                  status === c.key ? (c.amber ? "glass-chip-amber font-bold" : "glass-chip-active font-bold") : ""
                }`}
              >
                {c.label}
                <span
                  className={`rounded-full px-2 text-xs ${
                    status === c.key ? "bg-black/10" : "bg-white/10"
                  }`}
                >
                  {fa(c.count)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="safe-px pt-5">
          {list.length === 0 && (
            <div className="mt-6 flex flex-col items-center text-center">
              <span className="grid size-14 place-items-center rounded-full bg-white/[0.06] text-white/35">
                <Bell size={26} />
              </span>
              <p className="mt-3 text-sm font-bold text-white/70">هنوز یادآوری نداری</p>
              <p className="mt-1 max-w-64 text-xs leading-6 text-white/40">
                بالا یه یادآور تازه بساز؛ یا از منوی «⋯» هر کارت یادداشت، یادآور بهش اضافه کن.
              </p>
            </div>
          )}

          {list.length > 0 && visibleGroups.length === 0 && (
            <p className="mt-10 text-center text-xs text-white/45">چیزی با این عبارت پیدا نشد.</p>
          )}

          {visibleGroups.map((g) => (
            <section key={g.key} className="mt-5 first:mt-0" data-group={g.key}>
              <h2 className={`mb-2 flex items-center gap-2 text-xs font-medium ${g.tone}`}>
                {g.label}
                <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">{fa(g.items.length)}</span>
              </h2>
              <ul className="space-y-2">{g.items.map((n) => renderItem(n, g.key === "overdue"))}</ul>
            </section>
          ))}

          <p className="mt-6 flex items-start gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 text-[11px] leading-5 text-white/40">
            <StickyNote size={13} className="mt-0.5 shrink-0" />
            برای زنگ خوردن مطمئن وقتی Jotty کاملاً بسته است، از دکمهٔ «ics» پایین هر یادآور استفاده کن تا در تقویم
            گوشی ثبت شود.
          </p>
        </div>
      </div>
    </div>
  );
}
