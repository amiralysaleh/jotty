import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  ListChecks,
  Mic,
  Plus,
  Search,
  Settings2,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import Sheet from "../components/Sheet";
import { atTime, fa, flip, lines, reminderLabel, toLocalInput } from "../lib/format";
import type { Note, Task } from "../lib/types";

interface Props {
  tasks: Task[];
  notes: Note[];
  onAddTask: (title: string) => void;
  onUpdateTask: (id: string, p: Partial<Task>) => void;
  onDeleteTask: (id: string) => void;
  onUpdateNote: (id: string, p: Partial<Note>) => void;
  onOpenNote: (id: string) => void;
  onQuickRecord: () => void;
  onSettings: () => void;
  toast: (t: string) => void;
}

interface ChecklistRow {
  noteId: string;
  noteTitle: string;
  item: string;
  done: boolean;
}

type StatusFilter = "all" | "pending" | "done" | "important";

function TaskSheet({
  task,
  onSave,
  onDelete,
  onClose,
}: {
  task: Task;
  onSave: (p: Partial<Task>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [priority, setPriority] = useState<Task["priority"]>(task.priority);
  const [due, setDue] = useState(task.dueAt ? toLocalInput(task.dueAt) : "");

  const tomorrow9 = atTime(new Date(), 1, 9, 0);

  const save = () => {
    const t = title.trim();
    if (!t) return;
    const parsed = due ? new Date(due).getTime() : null;
    onSave({ title: t, priority, dueAt: parsed && Number.isFinite(parsed) ? parsed : null });
    onClose();
  };

  return (
    <Sheet label="ویرایش کار" onClose={onClose}>
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />
      <h2 className="text-lg font-extrabold">ویرایش کار</h2>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="عنوان کار"
        placeholder="عنوان کار…"
        className="glass-field mt-4 w-full rounded-2xl px-4 py-3 text-base text-white outline-none placeholder:text-white/40"
      />

      <div className="mt-4">
        <div className="text-xs text-white/45">اولویت</div>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => setPriority("normal")}
            aria-pressed={priority === "normal"}
            className={`glass-chip flex-1 rounded-full py-2 text-sm ${
              priority === "normal" ? "glass-chip-active font-bold" : ""
            }`}
          >
            عادی
          </button>
          <button
            type="button"
            onClick={() => setPriority("important")}
            aria-pressed={priority === "important"}
            className={`glass-chip flex-1 rounded-full py-2 text-sm ${
              priority === "important" ? "glass-chip-amber font-bold" : ""
            }`}
          >
            مهم
          </button>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-xs text-white/45">تاریخ / زمان سررسید</div>
        <input
          type="datetime-local"
          aria-label="تاریخ و زمان سررسید"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="glass-field mt-2 w-full rounded-2xl px-4 py-3 text-base text-white outline-none [color-scheme:dark]"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDue(toLocalInput(tomorrow9))}
            className="glass-chip rounded-full px-3 py-1.5 text-xs"
          >
            فردا ۹:۰۰
          </button>
          <button
            type="button"
            onClick={() => setDue(toLocalInput(Date.now() + 3600000))}
            className="glass-chip rounded-full px-3 py-1.5 text-xs"
          >
            ۱ ساعت دیگر
          </button>
          <button
            type="button"
            onClick={() => setDue("")}
            className="glass-chip rounded-full px-3 py-1.5 text-xs"
          >
            بدون تاریخ
          </button>
        </div>
      </div>

      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onDelete}
          aria-label="حذف کار"
          className="grid w-12 place-items-center rounded-full bg-[#e5484d]/15 text-[#ff8a8f] active:scale-95"
        >
          <Trash2 size={18} />
        </button>
        <button
          type="button"
          onClick={save}
          className="flex-1 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95"
        >
          ذخیره
        </button>
      </div>
    </Sheet>
  );
}

export default function Todo({
  tasks,
  notes,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onUpdateNote,
  onOpenNote,
  onQuickRecord,
  onSettings,
  toast,
}: Props) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sheetId, setSheetId] = useState<string | null>(null);

  const checklist: ChecklistRow[] = useMemo(
    () =>
      notes
        .filter((n) => n.isList && !n.archived)
        .flatMap((n) =>
          lines(n.body).map((item) => ({
            noteId: n.id,
            noteTitle: n.title.trim() || "یادداشت",
            item,
            done: n.done.includes(item),
          })),
        ),
    [notes],
  );

  const allPendingTasks = tasks
    .filter((t) => !t.done)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority === "important" ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
  const allDoneTasks = tasks.filter((t) => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  const allPendingChecklist = checklist.filter((c) => !c.done);
  const allDoneChecklist = checklist.filter((c) => c.done);

  const pendingCount = allPendingTasks.length + allPendingChecklist.length;
  const doneCount = allDoneTasks.length + allDoneChecklist.length;
  const importantCount = allPendingTasks.filter((t) => t.priority === "important").length;

  // فیلتر جستجو
  const needle = q.trim().toLowerCase();
  const hit = (s: string) => !needle || s.toLowerCase().includes(needle);
  const pendingTasks = allPendingTasks.filter((t) => hit(t.title));
  const doneTasks = allDoneTasks.filter((t) => hit(t.title));
  const pendingChecklist = allPendingChecklist.filter((c) => hit(c.item) || hit(c.noteTitle));
  const doneChecklist = allDoneChecklist.filter((c) => hit(c.item) || hit(c.noteTitle));

  // فیلتر وضعیت
  const showPending = status === "all" || status === "pending" || status === "important";
  const showDone = status === "all" || status === "done";
  const pendingShown = status === "important" ? pendingTasks.filter((t) => t.priority === "important") : pendingTasks;
  const pendingChecklistShown = status === "important" ? [] : pendingChecklist;
  const shownPendingCount = pendingShown.length + pendingChecklistShown.length;
  const shownDoneCount = doneTasks.length + doneChecklist.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onAddTask(t);
    setText("");
    toast("کار اضافه شد");
  };

  const toggleChecklist = (row: ChecklistRow) => {
    const note = notes.find((n) => n.id === row.noteId);
    if (!note) return;
    onUpdateNote(row.noteId, { done: flip(note.done, row.item) });
  };

  const sheetTask = sheetId ? tasks.find((t) => t.id === sheetId) || null : null;

  const chips: { key: StatusFilter; label: string; count: number; amber?: boolean }[] = [
    { key: "all", label: "همه", count: pendingCount + doneCount },
    { key: "pending", label: "در انتظار", count: pendingCount },
    { key: "done", label: "انجام‌شده", count: doneCount },
    { key: "important", label: "مهم", count: importantCount, amber: true },
  ];

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* هالهٔ محیطی نرم پشت بالای صفحه تا شیشه رنگ بگیرد */}
      <div className="glass-ambient absolute inset-x-0 top-0 z-0 h-72" aria-hidden />

      <div data-scroll="todo" className="no-scrollbar scroll-y scroll-fill pt-0 pb-12">
        <div className="safe-px" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
          <header className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-extrabold">کارها</h1>
              <p className="text-xs text-white/45">{fa(pendingCount)} کار در انتظار</p>
            </div>
            <button onClick={onSettings} className="btn-round glass-chip" aria-label="تنظیمات">
              <Settings2 size={20} />
            </button>
          </header>
        </div>

        {/* نوار شیشه‌ای چسبان: افزودن سریع + جستجو + فیلتر وضعیت */}
        <div className="glass-bar safe-px z-30 pb-1">
          <form onSubmit={submit} className="glass-field flex items-center gap-2 rounded-full p-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="کار جدید"
              placeholder="کار جدید…"
              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base outline-none placeholder:text-white/40"
            />
            <button type="submit" aria-label="افزودن کار" className="btn-round size-11 bg-[#f8a01c] text-black">
              <Plus size={22} />
            </button>
            <button
              type="button"
              onClick={onQuickRecord}
              aria-label="ضبط صوتی کار"
              className="btn-round glass-chip size-11"
            >
              <Mic size={20} />
            </button>
          </form>

          <label className="glass-field mt-3 flex items-center gap-2.5 rounded-full px-4 py-2.5">
            <Search size={18} className="shrink-0 text-white/55" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="جستجو در کارها"
              placeholder="جستجو در کارها…"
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
          {showPending && (
            <section className="mt-5 first:mt-0" data-section="todo-pending">
              <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-white/45">
                <ListChecks size={14} />
                {status === "important" ? "مهم" : "در انتظار"}
                <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">
                  {fa(shownPendingCount)}
                </span>
              </h2>

              {shownPendingCount === 0 && (
                <p className="glass-surface rounded-[22px] px-4 py-6 text-center text-xs leading-6 text-white/45">
                  {needle
                    ? "چیزی با این عبارت پیدا نشد."
                    : status === "important"
                      ? "کار مهمی در انتظار نیست. از ستارهٔ کنار هر کار، مهمش کن."
                      : "کاری در انتظار نیست. یه کار تازه اضافه کن یا یادداشتت رو تبدیل به چک‌لیست کن."}
                </p>
              )}

              <ul className="space-y-2">
                {pendingShown.map((t) => (
                  <li
                    key={t.id}
                    data-task-id={t.id}
                    className={`glass-surface flex items-center gap-2 rounded-[22px] px-3 py-2.5 ${
                      t.priority === "important" ? "glass-tint-amber" : ""
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={false}
                      aria-label={`تیک ${t.title}`}
                      onClick={() => onUpdateTask(t.id, { done: true })}
                      className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/35"
                    />
                    <button
                      type="button"
                      onClick={() => setSheetId(t.id)}
                      className="min-w-0 flex-1 text-right"
                      aria-label={`ویرایش ${t.title}`}
                    >
                      <span className="block truncate text-sm font-medium">{t.title}</span>
                      {(t.dueAt || t.priority === "important") && (
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-white/45">
                          {t.priority === "important" && <span className="font-bold text-[#f8a01c]">مهم</span>}
                          {t.dueAt && (
                            <span className="inline-flex items-center gap-1">
                              <CalendarClock size={10} />
                              {reminderLabel(t.dueAt)}
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTask(t.id, { priority: t.priority === "important" ? "normal" : "important" })
                      }
                      aria-label="اولویت مهم"
                      aria-pressed={t.priority === "important"}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] active:scale-90"
                    >
                      <Star
                        size={16}
                        fill={t.priority === "important" ? "#f8a01c" : "none"}
                        color={t.priority === "important" ? "#f8a01c" : "rgba(255,255,255,0.5)"}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSheetId(t.id)}
                      aria-label={`تنظیمات ${t.title}`}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/55 active:scale-90"
                    >
                      <CalendarClock size={16} />
                    </button>
                  </li>
                ))}

                {pendingChecklistShown.map((row, i) => (
                  <li
                    key={row.noteId + ":" + i}
                    data-checklist-item={row.item}
                    className="glass-surface flex items-center gap-2 rounded-[22px] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={false}
                      aria-label={`تیک ${row.item}`}
                      onClick={() => toggleChecklist(row)}
                      className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/35"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{row.item}</div>
                      <button
                        type="button"
                        onClick={() => onOpenNote(row.noteId)}
                        aria-label={`باز کردن یادداشت ${row.noteTitle}`}
                        className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] text-white/50"
                      >
                        <StickyNote size={10} className="shrink-0" />
                        <span className="truncate">{row.noteTitle}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {showDone && (
            <section className="mt-5 first:mt-0" data-section="todo-done">
              <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-white/45">
                <Check size={14} />
                انجام‌شده
                <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">
                  {fa(shownDoneCount)}
                </span>
              </h2>

              {shownDoneCount === 0 && (
                <p className="px-1 py-3 text-center text-xs text-white/35">
                  {needle ? "چیزی با این عبارت پیدا نشد." : "هنوز کاری انجام نشده."}
                </p>
              )}

              <ul className="space-y-2">
                {doneTasks.map((t) => (
                  <li
                    key={t.id}
                    data-task-id={t.id}
                    className="glass-surface flex items-center gap-2 rounded-[22px] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={true}
                      aria-label={`برگرداندن ${t.title}`}
                      onClick={() => onUpdateTask(t.id, { done: false })}
                      className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/25 bg-white/70 text-black"
                    >
                      <Check size={14} strokeWidth={3} />
                    </button>
                    <div className="min-w-0 flex-1 truncate text-sm text-white/40 line-through">{t.title}</div>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(t.id)}
                      aria-label={`حذف ${t.title}`}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.04] text-white/40 active:scale-90"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}

                {doneChecklist.map((row, i) => (
                  <li
                    key={row.noteId + ":done:" + i}
                    data-checklist-item={row.item}
                    className="glass-surface flex items-center gap-2 rounded-[22px] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={true}
                      aria-label={`برگرداندن ${row.item}`}
                      onClick={() => toggleChecklist(row)}
                      className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/25 bg-white/70 text-black"
                    >
                      <Check size={14} strokeWidth={3} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-white/40 line-through">{row.item}</div>
                      <button
                        type="button"
                        onClick={() => onOpenNote(row.noteId)}
                        aria-label={`باز کردن یادداشت ${row.noteTitle}`}
                        className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/35"
                      >
                        <StickyNote size={10} className="shrink-0" />
                        <span className="truncate">{row.noteTitle}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {sheetTask && (
        <TaskSheet
          key={sheetTask.id}
          task={sheetTask}
          onSave={(p) => {
            onUpdateTask(sheetTask.id, p);
            toast("کار به‌روز شد");
          }}
          onDelete={() => {
            onDeleteTask(sheetTask.id);
            setSheetId(null);
          }}
          onClose={() => setSheetId(null)}
        />
      )}
    </div>
  );
}
