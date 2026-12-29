import { useEffect, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Copy,
  Download,
  Heart,
  ListChecks,
  Mic,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  Share,
  Trash2,
  X,
} from "lucide-react";
import Mascot from "../components/Mascot";
import CategoryIcon from "../components/CategoryIcon";
import Sheet from "../components/Sheet";
import ReminderSheet from "../components/ReminderSheet";
import {
  CATEGORIES,
  COLORS,
  autoTitle,
  dayGroup,
  fa,
  flip,
  lines,
  reminderLabel,
  shortDate,
} from "../lib/format";
import { downloadIcs } from "../lib/ics";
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

/* ---------------- تم رنگی کارت‌ها (الهام‌گرفته از Pinotes، با رنگ اختصاصی هر یادداشت) ---------------- */

interface CardTheme {
  bg: string;
  ink: string;
  sub: string;
  soft: string;
  pillBg: string;
  pillInk: string;
  pillShadow: string;
  accent: string;
  accentInk: string;
}

const CARD_THEME: Record<ColorKey, CardTheme> = {
  orange: {
    bg: "linear-gradient(155deg, #FFB43C 0%, #F79A14 56%, #EE8600 100%)",
    ink: "#1F1300",
    sub: "rgba(31,19,0,0.66)",
    soft: "rgba(31,19,0,0.10)",
    pillBg: "#FFFDF7",
    pillInk: "#231500",
    pillShadow: "0 4px 12px -5px rgba(96,48,0,0.45)",
    accent: "#C2570A",
    accentInk: "#FFFFFF",
  },
  blue: {
    bg: "linear-gradient(155deg, #2F8CFF 0%, #0F6BFF 56%, #0A55D8 100%)",
    ink: "#FFFFFF",
    sub: "rgba(255,255,255,0.80)",
    soft: "rgba(255,255,255,0.17)",
    pillBg: "#F7FAFF",
    pillInk: "#0B1B3A",
    pillShadow: "0 4px 12px -5px rgba(0,10,60,0.55)",
    accent: "#0A6CFF",
    accentInk: "#FFFFFF",
  },
  yellow: {
    bg: "linear-gradient(155deg, #FFE36E 0%, #FFD23F 56%, #F2BD1C 100%)",
    ink: "#1F1700",
    sub: "rgba(31,23,0,0.64)",
    soft: "rgba(31,23,0,0.09)",
    pillBg: "#FFFEF7",
    pillInk: "#221900",
    pillShadow: "0 4px 12px -5px rgba(96,74,0,0.38)",
    accent: "#A16207",
    accentInk: "#FFFFFF",
  },
  sky: {
    bg: "linear-gradient(155deg, #86E0FF 0%, #40CBFF 56%, #1FB4EB 100%)",
    ink: "#00202E",
    sub: "rgba(0,32,46,0.64)",
    soft: "rgba(0,32,46,0.09)",
    pillBg: "#F6FDFF",
    pillInk: "#02212E",
    pillShadow: "0 4px 12px -5px rgba(0,66,88,0.38)",
    accent: "#0079A8",
    accentInk: "#FFFFFF",
  },
  green: {
    bg: "linear-gradient(155deg, #D2F3A4 0%, #B5E37A 56%, #97D255 100%)",
    ink: "#15240A",
    sub: "rgba(21,36,10,0.64)",
    soft: "rgba(21,36,10,0.09)",
    pillBg: "#FBFFF4",
    pillInk: "#172607",
    pillShadow: "0 4px 12px -5px rgba(34,66,0,0.36)",
    accent: "#3F7D20",
    accentInk: "#FFFFFF",
  },
  cream: {
    bg: "linear-gradient(155deg, #FDF7E3 0%, #F6ECC8 56%, #EBD9A6 100%)",
    ink: "#241E0A",
    sub: "rgba(36,30,10,0.64)",
    soft: "rgba(36,30,10,0.08)",
    pillBg: "#FFFFFF",
    pillInk: "#241E0A",
    pillShadow: "0 4px 12px -5px rgba(90,70,20,0.38)",
    accent: "#8A6A12",
    accentInk: "#FFFFFF",
  },
};

const CARD_SHADOW =
  "0 18px 34px -24px rgba(0,0,0,0.95), inset 0 1px 0 rgba(255,255,255,0.20)";

/* قرص چک‌لیست — دایره سمت راست (RTL)، متن کنارش؛ تیک‌خورده: دایرهٔ رنگی با تیک سفید و متن خط‌خورده */
function CheckPill({
  item,
  done,
  theme,
  onToggle,
  wide = false,
  className = "",
}: {
  item: string;
  done: boolean;
  theme: CardTheme;
  onToggle: () => void;
  wide?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={item}
      data-pill
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`flex items-center gap-2 rounded-full text-right transition active:scale-[0.97] ${
        wide ? "w-full px-2 py-1.5" : "shrink-0 px-2.5 py-2"
      } ${className}`}
      style={{
        background: theme.pillBg,
        color: theme.pillInk,
        boxShadow: theme.pillShadow,
        border: "1px solid rgba(20,20,20,0.04)",
      }}
    >
      <span
        className="grid size-[22px] shrink-0 place-items-center rounded-full border-2 transition"
        style={{
          borderColor: done ? theme.accent : "rgba(30,26,16,0.55)",
          background: done ? theme.accent : "transparent",
        }}
      >
        {done && <Check size={13} strokeWidth={3.6} color={theme.accentInk} />}
      </span>
      <span
        className={`min-w-0 truncate text-[12.5px] font-semibold leading-5 ${
          done ? "line-through opacity-45" : ""
        }`}
      >
        {item}
      </span>
    </button>
  );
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
  const t = CARD_THEME[note.color];
  const pinned = note.pinned;
  const items = note.isList ? lines(note.body) : [];
  const doneCount = items.filter((l) => note.done.includes(l)).length;
  const excerpt = note.isList ? "" : lines(note.body).join("، ");
  const visible = pinned ? items : items.slice(0, 3);
  const rest = items.length - visible.length;

  const toggle = (item: string) => onUpdate({ done: flip(note.done, item) });

  return (
    <article
      data-card-id={note.id}
      data-color={note.color}
      data-pinned={pinned ? "true" : "false"}
      data-layout={pinned ? "wide" : "grid"}
      onClick={onOpen}
      className="relative cursor-pointer overflow-hidden rounded-[28px] text-right transition active:scale-[0.99]"
      style={{ background: t.bg, color: t.ink, boxShadow: CARD_SHADOW }}
    >
      <div className={pinned ? "p-4" : "p-3"}>
        {/* هدر: عنوان راست‌چین + منوی سه‌نقطه چپ */}
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className="min-w-0 flex-1 text-right"
            aria-label={`باز کردن ${note.title || "یادداشت"}`}
          >
            <span
              className={`block font-extrabold ${
                pinned ? "line-clamp-2 text-[19px] leading-7" : "line-clamp-2 text-[14px] leading-[1.6]"
              }`}
            >
              {note.title || "بدون عنوان"}
            </span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
            aria-label="منوی کارت"
            data-card-menu
            className="-me-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full transition active:scale-90"
            style={{ background: t.soft, color: t.ink }}
          >
            <MoreHorizontal size={pinned ? 20 : 17} />
          </button>
        </div>

        {/* چیپ‌های کوچک واقعی (دسته‌بندی / یادآور / مهم) — بدون آواتار فیک */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
            style={{ background: t.soft, color: t.ink }}
          >
            <CategoryIcon category={note.category} size={10} />
            {CATEGORIES[note.category]}
          </span>
          {note.favorite && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ background: t.soft, color: t.ink }}
            >
              <Heart size={10} fill="currentColor" />
              مهم
            </span>
          )}
          {note.reminderAt && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ background: t.soft, color: t.ink }}
            >
              <Bell size={10} />
              {reminderLabel(note.reminderAt)}
            </span>
          )}
          {note.isList && pinned && items.length > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ background: t.soft, color: t.ink }}
            >
              <ListChecks size={10} />
              {fa(doneCount)} از {fa(items.length)}
            </span>
          )}
        </div>

        {/* بخش میانی */}
        {note.isList ? (
          items.length > 0 &&
          (pinned ? (
            <div
              data-pill-rail
              className="no-scrollbar scroll-x -mx-4 mt-3 flex gap-2 px-4 pb-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              {visible.map((item, i) => (
                <CheckPill
                  key={i}
                  item={item}
                  done={note.done.includes(item)}
                  theme={t}
                  onToggle={() => toggle(item)}
                  className="max-w-[230px]"
                />
              ))}
            </div>
          ) : (
            <ul className="mt-2.5 flex flex-col gap-2">
              {visible.map((item, i) => (
                <li key={i}>
                  <CheckPill
                    item={item}
                    done={note.done.includes(item)}
                    theme={t}
                    onToggle={() => toggle(item)}
                    wide
                  />
                </li>
              ))}
              {rest > 0 && (
                <li className="px-1 text-[10.5px] font-medium" style={{ color: t.sub }}>
                  و {fa(rest)} مورد دیگر…
                </li>
              )}
            </ul>
          ))
        ) : (
          excerpt && (
            <p
              className={`whitespace-pre-line ${
                pinned
                  ? "mt-3 line-clamp-3 text-[14px] leading-7"
                  : "mt-2 line-clamp-5 text-[12px] leading-[1.95]"
              }`}
              style={{ color: t.ink, opacity: 0.84 }}
            >
              {excerpt}
            </p>
          )
        )}

        {/* فوتر: تاریخ کوتاه + آیکون پین مستقیم */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[11px] font-medium" style={{ color: t.sub }}>
            {shortDate(note.createdAt)}
          </span>
          <button
            type="button"
            data-pin-toggle
            aria-label={pinned ? "برداشتن سنجاق" : "سنجاق کردن به بالا"}
            aria-pressed={pinned}
            onClick={(e) => {
              e.stopPropagation();
              onUpdate({ pinned: !pinned });
            }}
            className="-me-1 grid size-8 shrink-0 place-items-center rounded-full transition active:scale-90"
            style={{
              background: pinned ? t.soft : "transparent",
              color: pinned ? t.ink : t.sub,
            }}
          >
            {pinned ? <Pin size={17} fill="currentColor" /> : <PinOff size={16} />}
          </button>
        </div>
      </div>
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

  const pinnedNotes = shown.filter((n) => n.pinned);
  const unpinned = shown.filter((n) => !n.pinned);

  const groups = ["امروز", "دیروز", "قبلاً"]
    .map((label) => ({ label, items: unpinned.filter((n) => dayGroup(n.createdAt) === label) }))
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

  const copyNote = async (n: Note) => {
    try {
      await navigator.clipboard.writeText([n.title, n.body].filter(Boolean).join("\n"));
      toast("متن کپی شد");
    } catch {
      toast("مرورگر اجازهٔ کپی نداد");
    }
  };

  const shareNote = async (n: Note) => {
    const text = [n.title, n.body].filter(Boolean).join("\n");
    if (navigator.share) {
      try {
        await navigator.share({ title: n.title || "یادداشت Jotty", text });
        return;
      } catch {
        /* لغو شد */
        return;
      }
    }
    await copyNote(n);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* هالهٔ محیطی نرم پشت بالای صفحه تا شیشه رنگ بگیرد */}
      <div className="glass-ambient absolute inset-x-0 top-0 z-0 h-72" aria-hidden />

      <div data-scroll="notes" className="no-scrollbar scroll-y scroll-fill pt-0 pb-40">
        <div className="safe-px" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
          <header className="flex items-center gap-2">
            <button onClick={() => setCheer(true)} aria-label="سلام به مسکات">
              <Mascot size={76} state={mascotState} mood={cheer || (q && shown.length) ? "happy" : "neutral"} follow />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-extrabold">یادداشت‌های من</h1>
              <p className="text-xs text-white/45">{fa(active.length)} یادداشت</p>
            </div>
            <button onClick={onSettings} className="btn-round glass-chip" aria-label="تنظیمات">
              <Settings2 size={20} />
            </button>
          </header>
        </div>

        {/* نوار شیشه‌ای چسبان: کارت‌های رنگی از پشت جستجو و چیپ‌ها اسکرول می‌کنند */}
        <div className="glass-bar safe-px z-30 pb-1">
          <label
            data-glass="home-search"
            className="glass-field flex items-center gap-3 rounded-full px-4 py-3.5"
          >
            <Search size={20} className="shrink-0 text-white/55" />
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

          <div className="no-scrollbar scroll-x -mx-5 mt-3 flex gap-2 px-5 pb-1">
            {chips.map(([key, label, count]) => (
              <button
                key={key}
                data-filter={key}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`glass-chip flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm ${
                  filter === key ? "glass-chip-active font-bold" : ""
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

        <div className="safe-px pt-4">
        {emptyAll && (
          <div className="mt-12 flex flex-col items-center text-center">
            <Mascot size={112} state="waiting" mood="happy" follow />
            <p className="mt-2 text-base font-bold">هنوز چیزی این‌جا نیست</p>
            <p className="mt-1 max-w-60 text-xs leading-6 text-white/45">
              دکمهٔ نارنجی «بزن و بگو» رو بزن و هرچی تو ذهنته بگو؛ Jotty خودش می‌نویسه.
            </p>
          </div>
        )}

        {pinnedNotes.length > 0 && (
          <section data-section="pinned" className="mt-5 first:mt-0">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-white/40">
              <Pin size={12} />
              سنجاق‌شده
            </h2>
            <ul className="space-y-3">
              {pinnedNotes.map((n) => (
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
        )}

        {groups.map((g) => (
          <section key={g.label} data-section={g.label} className="mt-5 first:mt-0">
            <h2 className="mb-2 text-xs font-medium text-white/40">{g.label}</h2>
            <ul className={g.items.length > 1 ? "columns-2 gap-3" : "columns-1"}>
              {g.items.map((n) => (
                <li key={n.id} className="mb-3 break-inside-avoid">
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
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black via-black/85 to-transparent pt-10 pb-4">
        <div
          className="glass-surface pointer-events-auto flex items-center gap-2 rounded-full p-2"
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

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  onClick={() => {
                    onUpdate(menuNote.id, { pinned: !menuNote.pinned });
                    closeMenu();
                    toast(menuNote.pinned ? "از سنجاق درآمد" : "سنجاق شد به بالا");
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  {menuNote.pinned ? (
                    <PinOff size={19} className="text-[#f8a01c]" />
                  ) : (
                    <Pin size={19} className="text-[#f8a01c]" />
                  )}
                  {menuNote.pinned ? "برداشتن سنجاق" : "سنجاق به بالا"}
                </button>
                <button
                  onClick={() => {
                    void copyNote(menuNote);
                    closeMenu();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  <Copy size={19} className="text-[#f8a01c]" />
                  کپی متن
                </button>
                <button
                  onClick={() => {
                    void shareNote(menuNote);
                    closeMenu();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  <Share size={19} className="text-[#f8a01c]" />
                  اشتراک
                </button>
              </div>

              <div className="mt-2 grid gap-2">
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

                {menuNote.reminderAt && (
                  <button
                    onClick={() => {
                      downloadIcs(
                        menuNote.id,
                        menuNote.title.trim() || autoTitle(menuNote.body) || "یادآور",
                        menuNote.body.slice(0, 400),
                        menuNote.reminderAt!,
                      );
                      closeMenu();
                      toast("فایل تقویم .ics دانلود شد");
                    }}
                    className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-right text-sm text-white/85 active:scale-[0.99]"
                  >
                    <Download size={18} className="text-[#f8a01c]" />
                    دانلود فایل .ics تقویم
                  </button>
                )}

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
                    onUpdate(menuNote.id, { favorite: !menuNote.favorite });
                    closeMenu();
                    toast(menuNote.favorite ? "از مهم‌ها برداشته شد" : "به مهم‌ها اضافه شد");
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-right text-sm text-white/85 active:scale-[0.99]"
                >
                  <Heart
                    size={18}
                    className="text-[#f8a01c]"
                    fill={menuNote.favorite ? "#f8a01c" : "none"}
                  />
                  {menuNote.favorite ? "برداشتن از مهم‌ها" : "علامت مهم"}
                </button>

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
