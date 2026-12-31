import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  Heart,
  Lightbulb,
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
import { MascotPeek, makeLooks, newSessionSeed, type CardLook } from "../components/MascotOutline";
import Sheet from "../components/Sheet";
import ReminderSheet from "../components/ReminderSheet";
import { getLang, t, useI18n, type I18nKey } from "../lib/i18n";
import {
  CATEGORY_KEYS,
  COLORS,
  autoTitle,
  categoryLabel,
  categorySearchText,
  flip,
  lines,
  num,
  reminderLabel,
  shortDate,
} from "../lib/format";
import { downloadIcs } from "../lib/ics";
import { searchIncludes } from "../lib/search";
import type { Category, ColorKey, Note } from "../lib/types";

type Filter = "all" | "favorite" | "archived" | Category;

interface Props {
  notes: Note[];
  todoCount: number;
  reminderCount: number;
  /** یادداشت باز در نمای دوپنلی — کارت متناظر با حلقهٔ کهربایی هایلایت می‌شود */
  selectedId?: string | null;
  /** روی lg+ ویرایشگر کنار لیست باز است؛ لیست باریک و تک‌ستونه می‌ماند */
  split?: boolean;
  onGoTab: (tab: "todo" | "reminders") => void;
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

/** تعداد آیتم‌های بازِ یک چک‌لیست — برای توست شفاف تغییر شمار «کارها» */
function openListCount(body: string, done: string[]) {
  return lines(body).filter((l) => !done.includes(l)).length;
}

/* ---------------- تم رنگی کارت‌ها (رنگ اختصاصی هر یادداشت روی پس‌زمینهٔ مشکی) ---------------- */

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

/* ---------------- نوع کارت: آیکون دایرهٔ بریدگی و چیپ هدر ---------------- */

type CardKind = "reminder" | "list" | "idea" | "meeting" | "pinned" | "note";

function noteKind(n: Note): CardKind {
  if (n.reminderAt != null) return "reminder";
  if (n.isList) return "list";
  if (n.category === "idea") return "idea";
  if (n.category === "meeting") return "meeting";
  if (n.pinned) return "pinned";
  return "note";
}

const KIND_META: Record<CardKind, { labelKey: I18nKey; icon: typeof FileText }> = {
  reminder: { labelKey: "kind.reminder", icon: Bell },
  list: { labelKey: "kind.list", icon: ListChecks },
  idea: { labelKey: "kind.idea", icon: Lightbulb },
  meeting: { labelKey: "kind.meeting", icon: Calendar },
  pinned: { labelKey: "kind.pinned", icon: Pin },
  note: { labelKey: "kind.note", icon: FileText },
};

/* دایرهٔ شناور وسط مرز هر دو کارت: حلقهٔ بریدگی مشکی + دایرهٔ تیره با آیکون نوع کارت بعدی */
function NotchBadge({ note, onClick }: { note: Note; onClick: () => void }) {
  const kind = noteKind(note);
  const Icon = KIND_META[kind].icon;
  return (
    <button
      type="button"
      data-notch
      data-kind={kind}
      aria-label={note.title ? t("note.open", { title: note.title }) : t("note.openDefault")}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="group absolute left-1/2 top-full z-10 mt-[5px] grid size-[54px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black transition active:scale-90 md:hidden"
    >
      <span className="grid size-[42px] place-items-center rounded-full bg-[#1c1c1c] text-white ring-[6px] ring-black transition group-active:scale-95">
        <Icon size={18} strokeWidth={2.2} />
      </span>
    </button>
  );
}

function SummaryCard({
  kind,
  label,
  caption,
  count,
  onClick,
}: {
  kind: "todo" | "reminders";
  label: string;
  caption: string;
  count: number;
  onClick: () => void;
}) {
  const { dir } = useI18n();
  const Arrow = dir === "rtl" ? ArrowUpLeft : ArrowUpRight;
  return (
    <button
      type="button"
      data-summary={kind}
      onClick={onClick}
      className="flex flex-col justify-between rounded-[28px] bg-[#171717] p-4 text-start ring-1 ring-white/[0.06] transition active:scale-[0.98]"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-[14px] font-bold leading-6 text-white/80">{label}</span>
        <Arrow size={18} className="mt-1 shrink-0 text-white/50" />
      </span>
      <span className="mt-5 flex items-baseline gap-1.5">
        <span className="text-[32px] font-extrabold leading-none">{num(count)}</span>
        <span className="text-[11px] font-medium text-white/40">{caption}</span>
      </span>
    </button>
  );
}

/* قرص چک‌لیست — دایره سمت شروع (RTL راست / LTR چپ)، متن کنارش؛ تیک‌خورده: دایرهٔ رنگی با تیک سفید و متن خط‌خورده */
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
      className={`flex items-center gap-2 rounded-full text-start transition active:scale-[0.97] ${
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
        dir="auto"
        className={`min-w-0 truncate text-[13px] font-semibold leading-5 ${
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
  look,
  selected = false,
  onOpen,
  onUpdate,
  onMenu,
}: {
  note: Note;
  look: CardLook;
  selected?: boolean;
  onOpen: () => void;
  onUpdate: (p: Partial<Note>) => void;
  onMenu: () => void;
}) {
  const t2 = CARD_THEME[note.color];
  const pinned = note.pinned;
  const kind = noteKind(note);
  const Kind = KIND_META[kind];
  const KindIcon = Kind.icon;
  const items = note.isList ? lines(note.body) : [];
  const doneCount = items.filter((l) => note.done.includes(l)).length;
  const sep = getLang() === "fa" ? "، " : ", ";
  const excerpt = note.isList ? "" : lines(note.body).join(sep);
  const visible = items.slice(0, 3);
  const rest = items.length - visible.length;

  const toggle = (item: string) => onUpdate({ done: flip(note.done, item) });

  return (
    <article
      data-card-id={note.id}
      data-color={note.color}
      data-pinned={pinned ? "true" : "false"}
      data-layout="stack"
      data-kind={kind}
      data-selected={selected ? "true" : undefined}
      onClick={onOpen}
      className={`relative cursor-pointer overflow-hidden rounded-[32px] text-start transition duration-200 active:scale-[0.99] md:hover:-translate-y-0.5 md:hover:brightness-[1.035] ${
        selected ? "outline outline-2 outline-offset-2 outline-[#f8a01c]" : ""
      }`}
      style={{ background: t2.bg, color: t2.ink, boxShadow: CARD_SHADOW }}
    >
      {/* outline ظریف و لطیف مسکات brain — رندوم در هر بار باز شدن اپ، سرک از گوشه/لبهٔ کارت */}
      <MascotPeek look={look} />

      <div className="relative z-10 p-4">
        {/* هدر: عنوان + چیپ نوع کارت + منوی سه‌نقطه */}
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className="min-w-0 flex-1 text-start"
            aria-label={note.title ? t("note.open", { title: note.title }) : t("note.openDefault")}
          >
            <span dir="auto" className="line-clamp-2 text-[19px] font-extrabold leading-7">
              {note.title || t("note.untitled")}
            </span>
          </button>
          <span
            data-kind-chip
            className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold leading-none md:hidden"
            style={{ background: t2.soft, color: t2.ink }}
          >
            <KindIcon size={11} />
            {t(Kind.labelKey)}
          </span>
          <span
            data-kind-badge={kind}
            aria-hidden
            className="mt-0.5 hidden size-9 shrink-0 place-items-center rounded-full md:grid"
            style={{ background: t2.soft, color: t2.ink }}
          >
            <KindIcon size={17} strokeWidth={2.2} />
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
            aria-label={t("note.menu")}
            data-card-menu
            className="-me-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full transition active:scale-90 md:hover:brightness-110"
            style={{ background: t2.soft, color: t2.ink }}
          >
            <MoreHorizontal size={20} />
          </button>
        </div>

        {/* بدنه */}
        {note.isList ? (
          items.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {visible.map((item, i) => (
                <li key={i}>
                  <CheckPill
                    item={item}
                    done={note.done.includes(item)}
                    theme={t2}
                    onToggle={() => toggle(item)}
                    wide
                  />
                </li>
              ))}
              {(rest > 0 || doneCount > 0) && (
                <li className="px-1 text-[11px] font-medium" style={{ color: t2.sub }}>
                  {rest > 0
                    ? t("note.more", { n: num(rest) })
                    : t("note.checklistProgress", { done: num(doneCount), total: num(items.length) })}
                </li>
              )}
            </ul>
          )
        ) : (
          excerpt && (
            <p
              dir="auto"
              className="line-clamp-3 whitespace-pre-line text-[15px] leading-7"
              style={{ color: t2.ink, opacity: 0.86 }}
            >
              {excerpt}
            </p>
          )
        )}

        {/* فوتر: تاریخ کوتاه + یادآور/مهم/پین ظریف */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[11px] font-medium" style={{ color: t2.sub }}>
            {shortDate(note.createdAt)}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {note.favorite && (
              <Heart size={13} fill="currentColor" style={{ color: t2.sub }} aria-label={t("note.favoriteAria")} />
            )}
            {note.reminderAt && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-semibold leading-none"
                style={{ background: t2.soft, color: t2.ink }}
              >
                <Bell size={11} />
                {reminderLabel(note.reminderAt)}
              </span>
            )}
            <button
              type="button"
              data-pin-toggle
              aria-label={pinned ? t("note.unpin") : t("note.pin")}
              aria-pressed={pinned}
              onClick={(e) => {
                e.stopPropagation();
                onUpdate({ pinned: !pinned });
              }}
              className="-me-1 grid size-8 shrink-0 place-items-center rounded-full transition active:scale-90"
              style={{
                background: pinned ? t2.soft : "transparent",
                color: pinned ? t2.ink : t2.sub,
              }}
            >
              {pinned ? <Pin size={17} fill="currentColor" /> : <PinOff size={16} />}
            </button>
          </span>
        </div>
      </div>
    </article>
  );
}

export default function Home({
  notes,
  todoCount,
  reminderCount,
  selectedId = null,
  split = false,
  onGoTab,
  onOpen,
  onRecord,
  onType,
  onSettings,
  onUpdate,
  onDelete,
  toast,
}: Props) {
  useI18n();
  const dir = getLang() === "fa" ? "rtl" : "ltr";
  const isMac = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
  }, []);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [typing, setTyping] = useState(false);
  const [cheer, setCheer] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuView, setMenuView] = useState<"menu" | "reminder" | "delete">("menu");

  /* seed تصادفی جلسه — فقط با هر بار باز شدن/رفرش اپ عوض می‌شود، نه با تعامل‌های داخلی */
  const [sessionSeed] = useState<number>(() => newSessionSeed());

  useEffect(() => {
    if (!q) return setTyping(false);
    setTyping(true);
    const timer = setTimeout(() => setTyping(false), 900);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    if (!cheer) return;
    const timer = setTimeout(() => setCheer(false), 3000);
    return () => clearTimeout(timer);
  }, [cheer]);

  const active = notes.filter((n) => !n.archived);
  const shown = (filter === "archived" ? notes.filter((n) => n.archived) : active)
    .filter((n) => filter === "all" || filter === "archived" || (filter === "favorite" ? n.favorite : n.category === filter))
    .filter((n) =>
      searchIncludes(
        [n.title, n.body, ...n.done, ...n.highlights, categorySearchText(n.category)].join(" "),
        q,
      ),
    )
    .sort((a, b) => b.createdAt - a.createdAt);

  const pinnedNotes = shown.filter((n) => n.pinned);
  const unpinned = shown.filter((n) => !n.pinned);
  const stack = [...pinnedNotes, ...unpinned];

  /* ترتیب پایدار همهٔ یادداشت‌ها (بی‌تأثیر از فیلتر/جست‌وجو) — برای حل تداخل همسایه‌ها */
  const lookOrder = useMemo(() => {
    const base = [...notes].sort((a, b) => b.createdAt - a.createdAt);
    return [
      ...base.filter((n) => !n.archived && n.pinned),
      ...base.filter((n) => !n.archived && !n.pinned),
      ...base.filter((n) => n.archived),
    ].map((n) => n.id);
  }, [notes]);
  const lookOrderKey = lookOrder.join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const looks = useMemo(() => makeLooks(sessionSeed, lookOrderKey ? lookOrderKey.split("|") : []), [sessionSeed, lookOrderKey]);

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
    ["all", t("cat.all"), active.length],
    ["favorite", t("cat.favorite")],
    ...CATEGORY_KEYS.map((c) => [c, categoryLabel(c)] as [Filter, string]),
    ["archived", t("cat.archived")],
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
      toast(t("toast.copyDone"));
    } catch {
      toast(t("toast.copyDenied"));
    }
  };

  const shareNote = async (n: Note) => {
    const text = [n.title, n.body].filter(Boolean).join("\n");
    if (navigator.share) {
      try {
        await navigator.share({ title: n.title || t("note.shareTitle"), text });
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
      <div className="safe-px flex-none" style={{ paddingTop: "calc(var(--sat) + 14px)" }}>
        <div className="mx-auto w-full max-w-6xl">
        <header className="flex items-center gap-2">
          <button
            onClick={() => setCheer(true)}
            aria-label={t("home.greetMascot")}
            data-header-mascot
            data-mascot-anchor="header"
            className="md:hidden"
          >
            <Mascot size={76} state={mascotState} mood={cheer || (q && shown.length) ? "happy" : "neutral"} follow />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold md:text-3xl">{t("home.title")}</h1>
            <p className="text-xs text-white/45">
              {active.length === 1 ? t("home.notesCountOne") : t("home.notesCount", { n: num(active.length) })}
            </p>
          </div>
          <button onClick={onSettings} className="btn-round bg-[#171717] md:hover:bg-[#222] md:hidden" aria-label={t("common.settings")}>
            <Settings2 size={20} />
          </button>
        </header>

        <label className="mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#171717] px-4 py-3.5 focus-within:border-[#f8a01c] md:mt-5 md:py-3">
          <Search size={20} className="text-white/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            dir="auto"
            data-note-search
            placeholder={t("home.searchPlaceholder")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40"
          />
          {q ? (
            <button onClick={() => setQ("")} aria-label={t("home.searchClear")}>
              <X size={18} />
            </button>
          ) : (
            <kbd
              data-search-kbd
              dir="ltr"
              className="hidden shrink-0 rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-white/40 md:inline-block"
            >
              {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
          )}
        </label>

        <div className="no-scrollbar scroll-x -mx-5 mt-4 flex gap-2 px-5 md:mx-0 md:px-0">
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
                  {num(count)}
                </span>
              )}
            </button>
          ))}
        </div>
        </div>
      </div>

      <div data-scroll="notes" className="no-scrollbar scroll-y scroll-fill safe-px pt-4 pb-40 md:pb-10">
        <div className="mx-auto w-full max-w-6xl">
        {/* دو کارت خلاصهٔ بالای صفحه */}
        <div className="grid grid-cols-2 gap-3 md:max-w-xl">
          <SummaryCard
            kind="todo"
            label={t("home.summaryTodo")}
            caption={t("home.summaryTodoCaption")}
            count={todoCount}
            onClick={() => onGoTab("todo")}
          />
          <SummaryCard
            kind="reminders"
            label={t("home.summaryReminders")}
            caption={t("home.summaryRemindersCaption")}
            count={reminderCount}
            onClick={() => onGoTab("reminders")}
          />
        </div>

        {emptyAll && (
          <div className="mt-12 flex flex-col items-center text-center">
            <Mascot size={112} state="waiting" mood="happy" follow />
            <p className="mt-2 text-base font-bold">{t("home.emptyTitle")}</p>
            <p className="mt-1 max-w-60 text-xs leading-6 text-white/45">{t("home.emptyBody")}</p>
          </div>
        )}

        {/* پشتهٔ عمودی تمام‌عرض کارت‌ها با دایرهٔ بریدگی بین هر دو کارت متوالی — روی تبلت/دسکتاپ گرید چندستونه */}
        {stack.length > 0 && (
          <ul
            data-stack
            className={`mt-3 flex flex-col gap-2.5 md:mt-4 md:grid md:gap-4 ${
              split ? "md:grid-cols-2 lg:grid-cols-1 lg:gap-3" : "md:grid-cols-2 lg:gap-5 xl:grid-cols-3"
            }`}
          >
            {stack.map((n, i) => {
              const next = stack[i + 1];
              return (
                <li key={n.id} className="relative">
                  <NoteCard
                    note={n}
                    look={looks.get(n.id) ?? makeLooks(sessionSeed, [n.id]).get(n.id)!}
                    selected={selectedId === n.id}
                    onOpen={() => onOpen(n.id)}
                    onUpdate={(p) => onUpdate(n.id, p)}
                    onMenu={() => {
                      setMenuView("menu");
                      setMenuId(n.id);
                    }}
                  />
                  {next && <NotchBadge note={next} onClick={() => onOpen(next.id)} />}
                </li>
              );
            })}
          </ul>
        )}

        {emptyShown && (
          <p className="mt-16 text-center text-sm text-white/50">
            {q ? t("home.emptyNoMatch") : filter === "archived" ? t("home.emptyArchived") : t("home.emptyNone")}
          </p>
        )}
        </div>
      </div>

      <div
        data-fab="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black via-black/85 to-transparent pt-10 pb-4 md:hidden"
      >
        <div
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-white/10 p-2 backdrop-blur-xl"
          dir="ltr"
        >
          <button onClick={onType} className="btn-round size-14! bg-black" aria-label={t("home.typeNote")}>
            <Plus size={24} />
          </button>
          <button
            onClick={onRecord}
            className="flex h-16 items-center gap-2 rounded-full bg-[#f8a01c] px-9 font-bold text-black transition active:scale-95"
          >
            <span dir={dir}>{t("home.record")}</span>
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
            if (ts) toast(t("toast.reminderSet"));
          }}
          onClose={closeMenu}
        />
      )}

      {menuNote && menuView !== "reminder" && (
        <Sheet label={t("home.cardMenu")} onClose={closeMenu}>
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15 md:hidden" />

          {menuView === "delete" ? (
            <div>
              <h2 className="text-lg font-extrabold">{t("note.deleteTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-white/55">
                {t("note.deleteBody", { title: menuNote.title || t("note.untitled") })}
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => setMenuView("menu")}
                  className="flex-1 rounded-full bg-white/10 py-3 text-sm text-white/75"
                >
                  {t("common.cancel")}
                </button>
                <button
                  onClick={() => {
                    onDelete(menuNote.id);
                    closeMenu();
                  }}
                  className="flex-1 rounded-full bg-[#e5484d] py-3 text-sm font-bold text-white active:scale-95"
                >
                  {t("common.delete")}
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
                <h2 dir="auto" className="min-w-0 flex-1 truncate text-base font-extrabold">
                  {menuNote.title || t("note.untitled")}
                </h2>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <button
                  onClick={() => {
                    onUpdate(menuNote.id, { pinned: !menuNote.pinned });
                    closeMenu();
                    toast(menuNote.pinned ? t("toast.unpinned") : t("toast.pinned"));
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  {menuNote.pinned ? (
                    <PinOff size={19} className="text-[#f8a01c]" />
                  ) : (
                    <Pin size={19} className="text-[#f8a01c]" />
                  )}
                  {menuNote.pinned ? t("note.menuUnpin") : t("note.menuPin")}
                </button>
                <button
                  onClick={() => {
                    void copyNote(menuNote);
                    closeMenu();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  <Copy size={19} className="text-[#f8a01c]" />
                  {t("note.menuCopy")}
                </button>
                <button
                  onClick={() => {
                    void shareNote(menuNote);
                    closeMenu();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-black/40 px-2 py-3 text-[11px] font-medium text-white/85 active:scale-[0.98]"
                >
                  <Share size={19} className="text-[#f8a01c]" />
                  {t("note.menuShare")}
                </button>
              </div>

              <div className="mt-2 grid gap-2">
                <button
                  onClick={() => setMenuView("reminder")}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-start text-sm text-white/85 active:scale-[0.99]"
                >
                  <Bell size={18} className="text-[#f8a01c]" />
                  {menuNote.reminderAt ? t("note.menuEditReminder") : t("note.menuAddReminder")}
                  {menuNote.reminderAt && (
                    <span className="ms-auto text-[11px] text-white/45">{reminderLabel(menuNote.reminderAt)}</span>
                  )}
                </button>

                {menuNote.reminderAt && (
                  <button
                    onClick={() => {
                      downloadIcs(
                        menuNote.id,
                        menuNote.title.trim() || autoTitle(menuNote.body) || t("reminder.default"),
                        menuNote.body.slice(0, 400),
                        menuNote.reminderAt!,
                      );
                      closeMenu();
                      toast(t("toast.icsDownloaded"));
                    }}
                    className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-start text-sm text-white/85 active:scale-[0.99]"
                  >
                    <Download size={18} className="text-[#f8a01c]" />
                    <span>
                      {t("note.menuIcsPrefix")} <bdi dir="ltr">.ics</bdi> {t("note.menuIcsSuffix")}
                    </span>
                  </button>
                )}

                <button
                  onClick={() => {
                    const patch = toggleList(menuNote);
                    const openAfter = patch.isList ? openListCount(patch.body, menuNote.done) : 0;
                    const openBefore = menuNote.isList ? openListCount(menuNote.body, menuNote.done) : 0;
                    onUpdate(menuNote.id, patch);
                    closeMenu();
                    if (patch.isList) {
                      toast(
                        openAfter > 0
                          ? t("toast.convertedListN", { n: num(openAfter) })
                          : t("toast.convertedList"),
                      );
                    } else {
                      toast(
                        openBefore > 0
                          ? t("toast.convertedTextN", { n: num(openBefore) })
                          : t("toast.convertedText"),
                      );
                    }
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-start text-sm text-white/85 active:scale-[0.99]"
                >
                  <ListChecks size={18} className="text-[#f8a01c]" />
                  {menuNote.isList ? t("note.menuToText") : t("note.menuToChecklist")}
                </button>

                <div className="rounded-2xl bg-black/40 px-4 py-3">
                  <div className="text-xs text-white/45">{t("note.menuCardColor")}</div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    {(Object.keys(COLORS) as ColorKey[]).map((c) => (
                      <button
                        key={c}
                        aria-label={t("note.menuColorAria", { name: t(`color.${c}` as I18nKey) })}
                        aria-pressed={menuNote.color === c}
                        onClick={() => {
                          onUpdate(menuNote.id, { color: c });
                          closeMenu();
                          toast(t("toast.cardColorChanged"));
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
                    toast(menuNote.favorite ? t("toast.favoriteRemoved") : t("toast.favoriteAdded"));
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-start text-sm text-white/85 active:scale-[0.99]"
                >
                  <Heart
                    size={18}
                    className="text-[#f8a01c]"
                    fill={menuNote.favorite ? "#f8a01c" : "none"}
                  />
                  {menuNote.favorite ? t("note.menuUnmarkImportant") : t("note.menuMarkImportant")}
                </button>

                <button
                  onClick={() => {
                    const becameArchived = !menuNote.archived;
                    const openItems = menuNote.isList ? openListCount(menuNote.body, menuNote.done) : 0;
                    onUpdate(menuNote.id, { archived: becameArchived });
                    closeMenu();
                    if (becameArchived) {
                      toast(
                        openItems > 0
                          ? t("toast.archivedN", { n: num(openItems) })
                          : t("toast.archived"),
                      );
                    } else {
                      toast(
                        openItems > 0
                          ? t("toast.unarchivedN", { n: num(openItems) })
                          : t("toast.unarchived"),
                      );
                    }
                  }}
                  className="flex items-center gap-3 rounded-2xl bg-black/40 px-4 py-3 text-start text-sm text-white/85 active:scale-[0.99]"
                >
                  {menuNote.archived ? (
                    <ArchiveRestore size={18} className="text-[#f8a01c]" />
                  ) : (
                    <Archive size={18} className="text-[#f8a01c]" />
                  )}
                  {menuNote.archived ? t("note.menuUnarchive") : t("note.menuArchive")}
                </button>

                <button
                  onClick={() => setMenuView("delete")}
                  className="flex items-center gap-3 rounded-2xl bg-[#e5484d]/10 px-4 py-3 text-start text-sm text-[#ff8a8f] active:scale-[0.99]"
                >
                  <Trash2 size={18} />
                  {t("common.delete")}
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
