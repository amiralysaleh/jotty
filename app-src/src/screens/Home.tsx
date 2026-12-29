import { useEffect, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Heart,
  ListChecks,
  Mic,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import Mascot from "../components/Mascot";
import CategoryIcon from "../components/CategoryIcon";
import Sheet from "../components/Sheet";
import ReminderSheet from "../components/ReminderSheet";
import { CATEGORIES, COLORS, clock, dayGroup, fa, flip, lines, reminderLabel, when } from "../lib/format";
import type { Category, ColorKey, Note } from "../lib/types";

type Filter = "all" | "favorite" | "archived" | Category;

interface Props {
  notes: Note[];
  onOpen: (id: string) => void;
  onRecord: () => void;
  onType: () => void;
  onSettings: () => void;
  onUpdate: (id: string, p: Partial<Note>) => void;
  onDelete: (id: string) => void;
  toast: (t: string) => void;
}

function toggleList(n: Note) {
  const body = !n.isList && lines(n.body).length < 2 ? n.body.split(/(?<=[.؟!?])\s+/).join("\n") : n.body;
  return { isList: !n.isList, body };
}

function NoteCard({
  note,
  onOpen,
  onUpdate,
  onMenu,
}: {
  note: Note;
  onOpen: () => void;
  onUpdate: (p: Partial<Note>) => void;
  onMenu: () => void;
}) {
  const tone = COLORS[note.color];
  const items = note.isList ? lines(note.body) : [];
  const doneCount = items.filter((l) => note.done.includes(l)).length;
  const excerpt = lines(note.body).join("، ");

  const toggle = (item: string) => onUpdate({ done: flip(note.done, item) });

  return (
    <article
      data-card-id={note.id}
      data-color={note.color}
      className="relative overflow-hidden rounded-[24px] border-[1.5px] p-4 pt-5 text-right shadow-[0_16px_34px_-24px_rgba(0,0,0,0.9)] transition active:scale-[0.995]"
      style={{
        background: `linear-gradient(160deg, ${tone.cardSoft} 0%, ${tone.paper} 100%)`,
        borderColor: tone.cardBorder,
        color: "#1c1a12",
      }}
    >
      {/* نوار رنگی بالای کارت — شخصیت رنگی هر یادداشت */}
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1.5"
        style={{ background: tone.bg }}
      />

      <div className="flex items-start gap-2.5">
        <span
          className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl"
          style={{ background: tone.bg, color: tone.ink }}
        >
          <CategoryIcon category={note.category} />
        </span>

        <button onClick={onOpen} className="min-w-0 flex-1 text-right" aria-label={`باز کردن ${note.title || "یادداشت"}`}>
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-extrabold leading-6">{note.title || "بدون عنوان"}</span>
            {note.favorite && <Heart size={13} className="shrink-0" style={{ color: "#d97706" }} fill="currentColor" />}
            {note.archived && (
              <span className="shrink-0 rounded-full bg-black/10 px-2 py-0.5 text-[10px] text-black/55">بایگانی</span>
            )}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-black/50">
            <span>{when(note.createdAt)}</span>
            {note.isList && (
              <span>
                {fa(doneCount)} از {fa(items.length)} انجام شده
              </span>
            )}
            {note.reminderAt && (
              <span className="inline-flex items-center gap-1 font-bold" style={{ color: "#a25400" }}>
                <Bell size={10} />
                {reminderLabel(note.reminderAt)}
              </span>
            )}
            {note.duration > 0 && (
              <span className="inline-flex items-center gap-1">
                <Mic size={10} />
                {clock(note.duration)}
              </span>
            )}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => onUpdate({ favorite: !note.favorite })}
            aria-label="مهم"
            aria-pressed={note.favorite}
            className="grid size-9 place-items-center rounded-full bg-black/[0.06] active:scale-90"
          >
            <Heart
              size={17}
              fill={note.favorite ? "#f8a01c" : "none"}
              color={note.favorite ? "#c26a00" : "rgba(28,26,18,0.55)"}
            />
          </button>
          <button
            onClick={onMenu}
            aria-label="منوی کارت"
            className="grid size-9 place-items-center rounded-full bg-black/[0.06] active:scale-90"
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>

      {note.isList ? (
        items.length > 0 && (
          <ul className="mt-2.5 space-y-0.5">
            {items.slice(0, 3).map((item, i) => {
              const done = note.done.includes(item);
              return (
                <li key={i}>
                  <button
                    role="checkbox"
                    aria-checked={done}
                    aria-label={item}
                    onClick={() => toggle(item)}
                    className="flex w-full items-center gap-2.5 rounded-xl py-1.5 text-right text-[13px]"
                  >
                    <span
                      className="grid size-5 shrink-0 place-items-center rounded-md border"
                      style={{
                        background: done ? tone.bg : "transparent",
                        borderColor: done ? tone.bg : "rgba(28,26,18,0.35)",
                      }}
                    >
                      {done && <Check size={13} strokeWidth={4} color={tone.ink} />}
                    </span>
                    <span className={`truncate ${done ? "text-black/40 line-through" : "text-black/80"}`}>{item}</span>
                  </button>
                </li>
              );
            })}
            {items.length > 3 && (
              <li className="pt-0.5 text-[11px] text-black/45">و {fa(items.length - 3)} مورد دیگر…</li>
            )}
          </ul>
        )
      ) : (
        excerpt && <p className="mt-2 line-clamp-2 text-[13px] leading-6 text-black/65">{excerpt}</p>
      )}
    </article>
  );
}

export default function Home({ notes, onOpen, onRecord, onType, onSettings, onUpdate, onDelete, toast }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(false);
  const [cheer, setCheer] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuView, setMenuView] = useState<"menu" | "reminder" | "delete">("menu");

  useEffect(() => {
    if (!q) return setTyping(false);
    setTyping(true);
    const t = setTimeout(() => setTyping(false), 900);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(false), 3000);
    return () => clearTimeout(t);
  }, [cheer]);

  const active = notes.filter((n) => !n.archived);
  const shown = (filter === "archived" ? notes.filter((n) => n.archived) : active)
    .filter((n) => filter === "all" || filter === "archived" || (filter === "favorite" ? n.favorite : n.category === filter))
    .filter((n) => (n.title + " " + n.body).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.createdAt - a.createdAt);

  const groups = ["امروز", "دیروز", "قبلاً"]
    .map((label) => ({ label, items: shown.filter((n) => dayGroup(n.createdAt) === label) }))
    .filter((g) => g.items.length);

  const mascotState = cheer
    ? "done"
    : typing
      ? "thinking"
      : q && !shown.length
        ? "blocked"
        : !notes.length
          ? "waiting"
          : "idle";

  const chips: [Filter, string, number?][] = [
    ["all", "همه", active.length],
    ["favorite", "مهم"],
    ...(Object.entries(CATEGORIES) as [Category, string][]),
    ["archived", "بایگانی"],
  ];

  const emptyAll = !notes.length && filter === "all" && !q;
  const emptyShown = shown.length === 0 && !emptyAll;
  const menuNote = menuId ? notes.find((n) => n.id === menuId) || null : null;

  const closeMenu = () => {
    setMenuId(null);
    setMenuView("menu");
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="safe-px flex-none" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <header className="flex items-center gap-2">
          <button onClick={() => setCheer(true)} aria-label="سلام به مسکات">
            <Mascot size={76} state={mascotState} mood={cheer || (q && shown.length) ? "happy" : "neutral"} follow />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold">یادداشت‌های من</h1>
            <p className="text-xs text-white/45">{fa(active.length)} یادداشت</p>
          </div>
          <button onClick={onSettings} className="btn-round bg-[#171717]" aria-label="تنظیمات">
            <Settings2 size={20} />
          </button>
        </header>

        <label className="mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#171717] px-4 py-3.5 focus-within:border-[#f8a01c]">
          <Search size={20} className="text-white/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در حرف‌هات…"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40"
          />
          {q && (
            <button onClick={() => setQ("")} aria-label="پاک کردن جستجو">
              <X size={18} />
            </button>
          )}
        </label>

        <div className="no-scrollbar scroll-x -mx-5 mt-4 flex gap-2 px-5">
          {chips.map(([key, label, count]) => (
            <button
              key={key}
              data-filter={key}
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                filter === key ? "border-white bg-white text-black" : "border-white/20 text-white/60"
              }`}
            >
              {label}
              {count !== undefined && (
                <span className={`rounded-full px-2 text-xs ${filter === key ? "bg-black/10" : "bg-white/10"}`}>
                  {fa(count)}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div data-scroll="notes" className="no-scrollbar scroll-y scroll-fill safe-px pt-4 pb-40">
        {emptyAll && (
          <div className="mt-12 flex flex-col items-center text-center">
            <Mascot size={112} state="waiting" mood="happy" follow />
            <p className="mt-2 text-base font-bold">هنوز چیزی این‌جا نیست</p>
            <p className="mt-1 max-w-60 text-xs leading-6 text-white/45">
              دکمهٔ نارنجی «بزن و بگو» رو بزن و هرچی تو ذهنته بگو؛ Jotty خودش می‌نویسه.
            </p>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.label} className="mt-5 first:mt-0">
            <h2 className="mb-2 text-xs font-medium text-white/40">{g.label}</h2>
            <ul className="space-y-3">
              {g.items.map((n) => (
                <li key={n.id}>
                  <NoteCard
                    note={n}
                    onOpen={() => onOpen(n.id)}
                    onUpdate={(p) => onUpdate(n.id, p)}
                    onMenu={() => {
                      setMenuView("menu");
                      setMenuId(n.id);
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}

        {emptyShown && (
          <p className="mt-16 text-center text-sm text-white/50">
            {q ? "چیزی با این عبارت پیدا نشد." : filter === "archived" ? "بایگانی خالی است." : "چیزی این‌جا نیست."}
          </p>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black via-black/85 to-transparent pt-10 pb-4">
        <div
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-white/10 p-2 backdrop-blur-xl"
          dir="ltr"
        >
          <button onClick={onType} className="btn-round size-14! bg-black" aria-label="یادداشت تایپی">
            <Plus size={24} />
          </button>
          <button
            onClick={onRecord}
            className="flex h-16 items-center gap-2 rounded-full bg-[#f8a01c] px-9 font-bold text-black transition active:scale-95"
          >
            <span dir="rtl">بزن و بگو</span>
            <Mic size={26} />
          </button>
        </div>
      </div>

      {/* ---------------- منوی اکشن کارت ---------------- */}
      {menuNote && menuView === "reminder" && (
        <ReminderSheet
          noteTitle={menuNote.title}
          body={menuNote.body}
          initialAt={menuNote.reminderAt}
          onSave={(ts) => {
            onUpdate(menuNote.id, { reminderAt: ts });
            if (ts) toast("یادآور ثبت شد");
          }}
          onClose={closeMenu}
        />
      )}

      {menuNote && menuView !== "reminder" && (
        <Sheet label="منوی کارت" onClose={closeMenu}>
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />

          {menuView === "delete" ? (
            <div>
              <h2 className="text-lg font-extrabold">حذف یادداشت؟</h2>
              <p className="mt-2 text-sm leading-6 text-white/55">
                «{menuNote.title || "بدون عنوان"}» حذف می‌شود. بعدش هم می‌تونی «برگردون» رو بزنی.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setMenuView("menu")}
                  className="flex-1 rounded-full bg-white/10 py-3 text-sm text-white/75"
                >
                  انصراف
                </button>
                <button
                  onClick={() => {
                    onDelete(menuNote.id);
                    closeMenu();
                  }}
                  className="flex-1 rounded-full bg-[#e5484d] py-3 text-sm font-bold text-white active:scale-95"
                >
                  حذف
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span
                  className="size-4 rounded-full"
                  style={{ background: COLORS[menuNote.color].bg }}
                  aria-hidden
                />
                <h2 className="min-w-0 flex-1 truncate text-base font-extrabold">
                  {menuNote.title || "بدون عنوان"}
                </h2>
              </div>

              <div className="mt-4 grid gap-2">
                <button
                  onClick={() => setMenuView("reminder")}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-right text-sm text-white/85 active:scale-[0.99]"
                >
                  <Bell size={18} className="text-[#f8a01c]" />
                  {menuNote.reminderAt ? "ویرایش یادآور" : "افزودن یادآور"}
                  {menuNote.reminderAt && (
                    <span className="ms-auto text-[11px] text-white/45">{reminderLabel(menuNote.reminderAt)}</span>
                  )}
                </button>

                <button
                  onClick={() => {
                    onUpdate(menuNote.id, toggleList(menuNote));
                    closeMenu();
                    toast(menuNote.isList ? "به یادداشت متنی تبدیل شد" : "به چک‌لیست تبدیل شد");
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-right text-sm text-white/85 active:scale-[0.99]"
                >
                  <ListChecks size={18} className="text-[#f8a01c]" />
                  {menuNote.isList ? "تبدیل به متن" : "تبدیل به چک‌لیست"}
                </button>

                <div className="rounded-2xl bg-black/40 px-4 py-3">
                  <div className="text-xs text-white/45">رنگ کارت</div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    {(Object.keys(COLORS) as ColorKey[]).map((c) => (
                      <button
                        key={c}
                        aria-label={`رنگ ${COLORS[c].name}`}
                        aria-pressed={menuNote.color === c}
                        onClick={() => {
                          onUpdate(menuNote.id, { color: c });
                          closeMenu();
                          toast("رنگ کارت عوض شد");
                        }}
                        className={`size-7 rounded-full transition ${
                          menuNote.color === c ? "ring-2 ring-white ring-offset-2 ring-offset-[#1b1b1b]" : ""
                        }`}
                        style={{ background: COLORS[c].bg }}
                      />
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => {
                    onUpdate(menuNote.id, { archived: !menuNote.archived });
                    closeMenu();
                    toast(menuNote.archived ? "از بایگانی خارج شد" : "بایگانی شد");
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-right text-sm text-white/85 active:scale-[0.99]"
                >
                  {menuNote.archived ? (
                    <ArchiveRestore size={18} className="text-[#f8a01c]" />
                  ) : (
                    <Archive size={18} className="text-[#f8a01c]" />
                  )}
                  {menuNote.archived ? "خروج از بایگانی" : "بایگانی"}
                </button>

                <button
                  onClick={() => setMenuView("delete")}
                  className="flex items-center gap-3 rounded-2xl bg-[#e5484d]/10 px-4 py-3 text-right text-sm text-[#ff8a8f] active:scale-[0.99]"
                >
                  <Trash2 size={18} />
                  حذف
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
