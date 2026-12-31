import { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Mic,
  Plus,
  Settings2,
  Star,
  StickyNote,
  Trash2,
} from "lucide-react";
import Sheet from "../components/Sheet";
import { atTime, flip, lines, num, reminderLabel, toLocalInput } from "../lib/format";
import { t, useI18n } from "../lib/i18n";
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
    const tTitle = title.trim();
    if (!tTitle) return;
    const parsed = due ? new Date(due).getTime() : null;
    onSave({ title: tTitle, priority, dueAt: parsed && Number.isFinite(parsed) ? parsed : null });
    onClose();
  };

  return (
    <Sheet label={t("todo.sheetLabel")} onClose={onClose}>
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15 md:hidden" />
      <h2 className="text-lg font-extrabold">{t("todo.sheetTitle")}</h2>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        dir="auto"
        aria-label={t("todo.sheetTitleAria")}
        placeholder={t("todo.sheetTitlePlaceholder")}
        className="mt-4 w-full rounded-2xl bg-black px-4 py-3 text-base text-white outline-none placeholder:text-white/35"
      />

      <div className="mt-4">
        <div className="text-xs text-white/45">{t("todo.sheetPriority")}</div>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => setPriority("normal")}
            aria-pressed={priority === "normal"}
            className={`flex-1 rounded-full border py-2 text-sm ${
              priority === "normal" ? "border-white bg-white text-black" : "border-white/15 text-white/65"
            }`}
          >
            {t("todo.sheetNormal")}
          </button>
          <button
            type="button"
            onClick={() => setPriority("important")}
            aria-pressed={priority === "important"}
            className={`flex-1 rounded-full border py-2 text-sm ${
              priority === "important" ? "border-[#f8a01c] bg-[#f8a01c] text-black" : "border-white/15 text-white/65"
            }`}
          >
            {t("todo.sheetImportant")}
          </button>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-xs text-white/45">{t("todo.sheetDue")}</div>
        <input
          type="datetime-local"
          aria-label={t("todo.sheetDueAria")}
          data-task-date-input
          value={due}
          onChange={(e) => setDue(e.target.value)}
          style={{ colorScheme: "dark", WebkitTextFillColor: "#fff" }}
          className="mt-2 w-full rounded-2xl border border-white/15 bg-[#111] px-4 py-3 text-base text-white outline-none [color-scheme:dark]"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDue(toLocalInput(tomorrow9))}
            className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
          >
            {t("todo.sheetTomorrow9")}
          </button>
          <button
            type="button"
            onClick={() => setDue(toLocalInput(Date.now() + 3600000))}
            className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
          >
            {t("todo.sheetIn1h")}
          </button>
          <button
            type="button"
            onClick={() => setDue("")}
            className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
          >
            {t("todo.sheetNoDate")}
          </button>
        </div>
      </div>

      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onDelete}
          aria-label={t("todo.sheetDeleteAria")}
          className="grid w-12 place-items-center rounded-full bg-[#e5484d]/15 text-[#ff8a8f] active:scale-95"
        >
          <Trash2 size={18} />
        </button>
        <button
          type="button"
          onClick={save}
          className="flex-1 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95"
        >
          {t("todo.sheetSave")}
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
  useI18n();
  const [text, setText] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [sheetId, setSheetId] = useState<string | null>(null);

  const checklist: ChecklistRow[] = useMemo(
    () =>
      notes
        .filter((n) => n.isList && !n.archived)
        .flatMap((n) =>
          lines(n.body).map((item) => ({
            noteId: n.id,
            noteTitle: n.title.trim() || t("todo.noteFallback"),
            item,
            done: n.done.includes(item),
          })),
        ),
    [notes],
  );

  const pendingTasks = tasks
    .filter((task) => !task.done)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority === "important" ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
  const doneTasks = tasks.filter((task) => task.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  const pendingChecklist = checklist.filter((c) => !c.done);
  const doneChecklist = checklist.filter((c) => c.done);

  const pendingCount = pendingTasks.length + pendingChecklist.length;
  const doneCount = doneTasks.length + doneChecklist.length;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = text.trim();
    if (!txt) return;
    onAddTask(txt);
    setText("");
    toast(t("toast.taskAdded"));
  };

  const toggleChecklist = (row: ChecklistRow) => {
    const note = notes.find((n) => n.id === row.noteId);
    if (!note) return;
    onUpdateNote(row.noteId, { done: flip(note.done, row.item) });
  };

  const sheetTask = sheetId ? tasks.find((task) => task.id === sheetId) || null : null;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="safe-px flex-none" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <div className="mx-auto w-full max-w-4xl">
        <header className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold md:text-3xl">{t("todo.title")}</h1>
            <p className="text-xs text-white/45">{t("todo.pendingCount", { n: num(pendingCount) })}</p>
          </div>
          <button onClick={onSettings} className="btn-round bg-[#171717] md:hover:bg-[#222] md:hidden" aria-label={t("common.settings")}>
            <Settings2 size={20} />
          </button>
        </header>

        <form
          onSubmit={submit}
          className="mt-4 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#171717] p-2 focus-within:border-[#f8a01c]"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            dir="auto"
            aria-label={t("todo.newAria")}
            placeholder={t("todo.newPlaceholder")}
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base outline-none placeholder:text-white/40"
          />
          <button type="submit" aria-label={t("todo.addAria")} className="btn-round bg-[#f8a01c] text-black">
            <Plus size={22} />
          </button>
          <button
            type="button"
            onClick={onQuickRecord}
            aria-label={t("todo.recordAria")}
            className="btn-round bg-white/10 text-white hover:bg-white/15"
          >
            <Mic size={20} />
          </button>
        </form>
        </div>
      </div>

      <div data-scroll="todo" className="no-scrollbar scroll-y scroll-fill safe-px pt-5 pb-12">
        <div className="mx-auto w-full max-w-4xl lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
        <section className="mt-5 first:mt-0">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-medium text-white/45">
            <ListChecks size={14} />
            {t("todo.sectionPending")}
            <span className="rounded-full bg-white/10 px-2 text-[11px] text-white/60">{num(pendingCount)}</span>
          </h2>

          {pendingCount === 0 && (
            <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs leading-6 text-white/40">
              {t("todo.empty")}
            </p>
          )}

          <ul className="space-y-2">
            {pendingTasks.map((task) => (
              <li
                key={task.id}
                data-task-id={task.id}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 ${
                  task.priority === "important" ? "border-[#f8a01c]/45 bg-[#f8a01c]/[0.07]" : "border-white/10 bg-[#171717]"
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={t("todo.tick", { title: task.title })}
                  onClick={() => onUpdateTask(task.id, { done: true })}
                  className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/35"
                />
                <button
                  type="button"
                  onClick={() => setSheetId(task.id)}
                  className="min-w-0 flex-1 text-start"
                  aria-label={t("todo.edit", { title: task.title })}
                >
                  <span dir="auto" className="block truncate text-sm font-medium">
                    {task.title}
                  </span>
                  {(task.dueAt || task.priority === "important") && (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-white/45">
                      {task.priority === "important" && (
                        <span className="font-bold text-[#f8a01c]">{t("common.important")}</span>
                      )}
                      {task.dueAt && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock size={10} />
                          {reminderLabel(task.dueAt)}
                        </span>
                      )}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTask(task.id, { priority: task.priority === "important" ? "normal" : "important" })}
                  aria-label={t("todo.priorityAria")}
                  aria-pressed={task.priority === "important"}
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] active:scale-90"
                >
                  <Star
                    size={16}
                    fill={task.priority === "important" ? "#f8a01c" : "none"}
                    color={task.priority === "important" ? "#f8a01c" : "rgba(255,255,255,0.5)"}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setSheetId(task.id)}
                  aria-label={t("todo.settingsAria", { title: task.title })}
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/55 active:scale-90"
                >
                  <CalendarClock size={16} />
                </button>
              </li>
            ))}

            {pendingChecklist.map((row, i) => (
              <li
                key={row.noteId + ":" + i}
                data-checklist-item={row.item}
                className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#171717] px-3 py-2.5"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={t("todo.tick", { title: row.item })}
                  onClick={() => toggleChecklist(row)}
                  className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/35"
                />
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="truncate text-sm font-medium">
                    {row.item}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNote(row.noteId)}
                    aria-label={t("todo.openNote", { title: row.noteTitle })}
                    className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] text-white/50"
                  >
                    <StickyNote size={10} className="shrink-0" />
                    <span dir="auto" className="truncate">
                      {row.noteTitle}
                    </span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-5 lg:mt-0">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            aria-expanded={showDone}
            className="flex w-full items-center gap-2 rounded-full bg-white/[0.04] px-4 py-2.5 text-xs text-white/55"
          >
            <span className="flex-1 text-start">
              {t("todo.doneSection", { n: num(doneCount) })}
            </span>
            {showDone ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showDone && (
            <ul className="mt-2 space-y-2">
              {doneTasks.map((task) => (
                <li
                  key={task.id}
                  data-task-id={task.id}
                  className="flex items-center gap-2 rounded-2xl border border-white/5 bg-[#121212] px-3 py-2.5"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={true}
                    aria-label={t("todo.restore", { title: task.title })}
                    onClick={() => onUpdateTask(task.id, { done: false })}
                    className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/25 bg-white/70 text-black"
                  >
                    <Check size={14} strokeWidth={3} />
                  </button>
                  <div dir="auto" className="min-w-0 flex-1 truncate text-sm text-white/40 line-through">
                    {task.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={t("todo.deleteAria", { title: task.title })}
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
                  className="flex items-center gap-2 rounded-2xl border border-white/5 bg-[#121212] px-3 py-2.5"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={true}
                    aria-label={t("todo.restore", { title: row.item })}
                    onClick={() => toggleChecklist(row)}
                    className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-white/25 bg-white/70 text-black"
                  >
                    <Check size={14} strokeWidth={3} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div dir="auto" className="truncate text-sm text-white/40 line-through">
                      {row.item}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenNote(row.noteId)}
                      aria-label={t("todo.openNote", { title: row.noteTitle })}
                      className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/35"
                    >
                      <StickyNote size={10} className="shrink-0" />
                      <span dir="auto" className="truncate">
                        {row.noteTitle}
                      </span>
                    </button>
                  </div>
                </li>
              ))}

              {doneCount === 0 && (
                <li className="py-3 text-center text-xs text-white/35">{t("todo.noneDone")}</li>
              )}
            </ul>
          )}
        </section>
        </div>
      </div>

      {sheetTask && (
        <TaskSheet
          key={sheetTask.id}
          task={sheetTask}
          onSave={(p) => {
            onUpdateTask(sheetTask.id, p);
            toast(t("toast.taskUpdated"));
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
