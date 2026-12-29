import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Bell,
  Check,
  Copy,
  Download,
  Heart,
  Highlighter,
  ListChecks,
  Mic,
  Pause,
  PenLine,
  Play,
  Share,
  Trash2,
  X,
} from "lucide-react";
import CategoryIcon from "../components/CategoryIcon";
import ReminderSheet from "../components/ReminderSheet";
import { CATEGORIES, COLORS, autoTitle, clock, fa, flip, lines, reminderLabel, when, words } from "../lib/format";
import { downloadIcs } from "../lib/ics";
import { getAudio } from "../lib/store";
import type { Category, ColorKey, Note } from "../lib/types";

interface Props {
  note: Note;
  startEditing: boolean;
  onBack: () => void;
  onUpdate: (p: Partial<Note>) => void;
  onDelete: () => void;
  onDictate: () => void;
  toast: (m: string) => void;
}

const TEXT_SIZES = [
  { px: 15, label: "کوچک" },
  { px: 18, label: "متوسط" },
  { px: 22, label: "بزرگ" },
  { px: 26, label: "خیلی بزرگ" },
];
const FONT_SIZE_KEY = "jotty:editor:font-size";

function readFontSizeIndex() {
  try {
    const raw = localStorage.getItem(FONT_SIZE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n < TEXT_SIZES.length) return n;
    }
  } catch {
    /* ignore */
  }
  return 1;
}

const openListCount = (body: string, done: string[]) => lines(body).filter((l) => !done.includes(l)).length;

function useAudioPlayer(audioId: string | null) {
  const [hasAudio, setHasAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHasAudio(false);
    setPlaying(false);
    if (!audioId) return;
    (async () => {
      const blob = await getAudio(audioId);
      if (!blob || cancelled) return;
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new Audio(url);
      audio.onended = () => setPlaying(false);
      audio.onpause = () => setPlaying(false);
      audioRef.current = audio;
      setHasAudio(true);
    })();
    return () => {
      cancelled = true;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [audioId]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) {
      void a
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    } else {
      a.pause();
      setPlaying(false);
    }
  };

  return { hasAudio, playing, toggle };
}

export default function Editor({ note, startEditing, onBack, onUpdate, onDelete, onDictate, toast }: Props) {
  const [editing, setEditing] = useState(startEditing);
  const [marking, setMarking] = useState(false);
  const [size, setSize] = useState(readFontSizeIndex);
  const [reminderOpen, setReminderOpen] = useState(false);
  const tone = COLORS[note.color];
  const audio = useAudioPlayer(note.audioId);
  const currentSize = TEXT_SIZES[size] || TEXT_SIZES[1];
  const sizePx = currentSize.px;

  useEffect(() => {
    try {
      localStorage.setItem(FONT_SIZE_KEY, String(size));
    } catch {
      /* ignore */
    }
  }, [size]);

  const cycleSize = () => {
    const next = (size + 1) % TEXT_SIZES.length;
    setSize(next);
    const s = TEXT_SIZES[next];
    toast(`اندازه متن: ${s.label} (${fa(s.px)}px)`);
  }; 

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${note.title}\n${note.body}`);
      toast("متن کپی شد");
    } catch {
      toast("مرورگر اجازهٔ کپی نداد");
    }
  };

  const share = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: note.title || "یادداشت Jotty", text: note.body });
    } catch {
      /* cancelled */
    }
  };

  const reminderTitle = note.title.trim() || autoTitle(note.body) || "یادآور";

  return (
    <div className="slide absolute inset-0 z-10 flex flex-col overflow-hidden text-[#1c1a12]" style={{ background: tone.paper }}>
      {/* هدر ویرایشگر: پس‌زمینهٔ غیرشفاف هم‌رنگ کاغذ یادداشت تا متن/عنوان موقع اسکرول
          پشت دکمه‌ها قاطی و ناخوانا نشود. */}
      <div
        data-editor-header
        className="relative z-20 flex shrink-0 items-center gap-2 border-b border-black/[0.07] px-4 pb-2"
        style={{
          background: tone.paper,
          paddingTop: "calc(var(--sat) + 10px)",
          paddingLeft: "calc(1rem + var(--sal))",
          paddingRight: "calc(1rem + var(--sar))",
        }}
      >
        <button onClick={onBack} className="btn-round bg-black/5" aria-label="بازگشت">
          <ArrowRight size={20} />
        </button>
        <div className="flex-1" />
        <button
          onClick={() => onUpdate({ favorite: !note.favorite })}
          className="btn-round bg-black/5"
          aria-label="مهم"
          aria-pressed={note.favorite}
        >
          <Heart size={19} fill={note.favorite ? "#f8a01c" : "none"} color={note.favorite ? "#f8a01c" : "currentColor"} />
        </button>
        <button
          onClick={() => {
            const willArchive = !note.archived;
            const openItems = note.isList ? openListCount(note.body, note.done) : 0;
            onUpdate({ archived: willArchive });
            if (willArchive) {
              toast(
                openItems > 0
                  ? `بایگانی شد (${fa(openItems)} کار باز از «کارها» کم شد)`
                  : "بایگانی شد",
              );
            } else {
              toast(
                openItems > 0
                  ? `از بایگانی خارج شد (${fa(openItems)} کار باز به «کارها» اضافه شد)`
                  : "از بایگانی خارج شد",
              );
            }
          }}
          className="btn-round bg-black/5"
          aria-label={note.archived ? "خروج از بایگانی" : "بایگانی"}
        >
          {note.archived ? <ArchiveRestore size={19} /> : <Archive size={19} />}
        </button>
        <button onClick={onDelete} className="btn-round bg-black/5" aria-label="حذف">
          <Trash2 size={19} />
        </button>
        <button onClick={share} className="btn-round bg-black/5" aria-label="اشتراک‌گذاری">
          <Share size={19} />
        </button>
      </div>

      <div
        data-scroll="editor" className="no-scrollbar scroll-y scroll-fill relative z-0 pt-4 pb-6"
        style={{
          paddingLeft: "calc(1.5rem + var(--sal))",
          paddingRight: "calc(1.5rem + var(--sar))",
          scrollPaddingTop: "20px",
          scrollPaddingBottom: "24px",
        }}
      >
        <div className="flex items-center gap-2 text-xs text-black/50">
          <span className="grid size-10 place-items-center rounded-xl" style={{ background: tone.bg, color: tone.ink }}>
            <CategoryIcon category={note.category} />
          </span>
          <span>
            {when(note.createdAt)} · {`${fa(words(note.body))} کلمه`}
            {note.duration > 0 && ` · ${clock(note.duration)} صدا`}
          </span>
        </div>

        <textarea
          value={note.title}
          onChange={(e) => onUpdate({ title: e.target.value })}
          rows={1}
          placeholder="عنوان"
          aria-label="عنوان"
          className="font-display field-sizing-content mt-4 w-full scroll-mt-4 resize-none bg-transparent text-[42px] leading-[1.3] outline-none placeholder:text-black/25"
        />

        <div className="no-scrollbar scroll-x mb-4 flex gap-2">
          {(Object.entries(CATEGORIES) as [Category, string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => onUpdate({ category: k })}
              aria-pressed={note.category === k}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
                note.category === k ? "border-black bg-black text-white" : "border-black/20"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          {note.reminderAt ? (
            <div className="inline-flex items-center gap-1 rounded-full bg-black/10 p-1 text-xs">
              <button
                onClick={() => setReminderOpen(true)}
                className="flex items-center gap-1.5 px-2 py-1 font-bold"
                aria-label="ویرایش یادآور"
              >
                <Bell size={13} />
                {reminderLabel(note.reminderAt)}
              </button>
              <button
                onClick={() =>
                  downloadIcs(note.id, reminderTitle, note.body.slice(0, 400), note.reminderAt!)
                }
                className="flex items-center gap-1 rounded-full bg-[#f8a01c] px-2.5 py-1 font-bold text-black active:scale-95"
                aria-label="دانلود فایل تقویم ics"
              >
                <Download size={12} />
                <bdi dir="ltr">ics</bdi>
              </button>
              <button
                onClick={() => onUpdate({ reminderAt: null })}
                aria-label="حذف یادآور"
                className="grid size-6 place-items-center rounded-full bg-black/10"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setReminderOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/8 px-3 py-1.5 text-xs"
            >
              <Bell size={13} />
              یادآور
            </button>
          )}

          {audio.hasAudio && (
            <button
              onClick={audio.toggle}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/8 px-3 py-1.5 text-xs"
              aria-label={audio.playing ? "توقف صدا" : "پخش صدای ضبط"}
            >
              {audio.playing ? <Pause size={13} /> : <Play size={13} />}
              {audio.playing ? "توقف صدا" : "پخش صدا"}
            </button>
          )}
        </div>

        {editing ? (
          <textarea
            autoFocus
            dir="auto"
            value={note.body}
            onChange={(e) => onUpdate({ body: e.target.value })}
            placeholder="بنویس یا دکمهٔ میکروفون رو بزن…"
            aria-label="متن یادداشت"
            data-note-body
            data-font-size={sizePx}
            style={{ fontSize: sizePx }}
            className="field-sizing-content min-h-56 w-full scroll-mt-4 resize-none bg-transparent leading-[2.1] outline-none placeholder:text-black/30"
          />
        ) : note.isList ? (
          <ul data-note-body data-font-size={sizePx} className="space-y-2" style={{ fontSize: sizePx }}>
            {lines(note.body).map((item, i) => {
              const done = note.done.includes(item);
              return (
                <li key={i}>
                  <button
                    onClick={() => onUpdate({ done: flip(note.done, item) })}
                    aria-pressed={done}
                    className="flex w-full items-center gap-3 rounded-full bg-black/5 px-4 py-3 text-right"
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-full border-2 border-black/60 ${
                        done ? "bg-black/70 text-white" : ""
                      }`}
                    >
                      {done && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span className={done ? "line-through opacity-40" : ""}>{item}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div data-note-body data-font-size={sizePx} style={{ fontSize: sizePx }} className="leading-[2.1]">
            {lines(note.body).map((p, i) => (
              <p key={i} dir="auto" className="mb-3">
                {(p.match(/[^.؟!?]+[.؟!?]*\s*/g) ?? [p]).map((raw, j) => {
                  const s = raw.trim();
                  const on = note.highlights.includes(s);
                  return (
                    <span key={j}>
                      <span
                        onClick={() => marking && onUpdate({ highlights: flip(note.highlights, s) })}
                        className={`box-decoration-clone rounded-md ${
                          on
                            ? "bg-[#FFD23F]"
                            : marking
                              ? "cursor-pointer underline decoration-black/30 decoration-dashed underline-offset-8"
                              : ""
                        }`}
                      >
                        {s}
                      </span>{" "}
                    </span>
                  );
                })}
              </p>
            ))}
            {!note.body && <p className="text-black/35">هنوز متنی نیست.</p>}
          </div>
        )}
        {marking && !editing && !note.isList && (
          <p className="mt-4 text-xs text-black/50">روی هر جمله بزن تا هایلایت بشه.</p>
        )}
      </div>

      {/* نوار ابزار پایین: چسبیده به لبهٔ پایین صفحه؛ هنگام باز بودن کیبورد دقیقاً بالای کیبورد
          (چون --sab در حالت kb-open صفر می‌شود و TabBar هم نه رندر می‌شود نه دیده می‌شود). */}
      <div
        data-editor-toolbar
        className="relative z-20 flex-none shrink-0 rounded-t-[32px] bg-black px-4 pt-3 text-white"
        style={{ paddingBottom: "calc(var(--sab) + 14px)" }}
      >
        <div className="flex items-center justify-between gap-1">
          <button
            onClick={cycleSize}
            data-action="font-size"
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 font-bold transition active:scale-90"
            aria-label={`اندازه متن: ${currentSize.label} (${fa(sizePx)}px)`}
            title={`اندازه متن: ${currentSize.label} (${fa(sizePx)}px)`}
          >
            <span dir="ltr" className="text-sm font-bold">
              Aa
            </span>
            <span data-font-size-label className="whitespace-nowrap text-[10px] font-medium text-white/75">
              {currentSize.label} · <bdi dir="ltr">{fa(sizePx)}px</bdi>
            </span>
          </button>
          <button
            onClick={() => {
              setEditing(!editing);
              setMarking(false);
            }}
            className={`btn-round ${editing ? "bg-white text-black" : "bg-white/10"}`}
            aria-label={editing ? "پایان ویرایش" : "ویرایش متن"}
          >
            {editing ? <Check size={20} /> : <PenLine size={19} />}
          </button>
          <button
            onClick={() => {
              setMarking(!marking);
              setEditing(false);
              if (note.isList) onUpdate({ isList: false });
            }}
            className={`btn-round ${marking ? "bg-[#FFD23F] text-black" : "bg-white/10"}`}
            aria-label="هایلایت"
            aria-pressed={marking}
          >
            <Highlighter size={19} />
          </button>
          <button
            onClick={() => {
              setEditing(false);
              setMarking(false);
              const willBeList = !note.isList;
              const body =
                willBeList && lines(note.body).length < 2
                  ? note.body.split(/(?<=[.؟!?])\s+/).join("\n")
                  : note.body;
              const openAfter = willBeList ? openListCount(body, note.done) : 0;
              const openBefore = note.isList ? openListCount(note.body, note.done) : 0;
              onUpdate({ isList: willBeList, body });
              if (willBeList) {
                toast(
                  openAfter > 0
                    ? `به چک‌لیست تبدیل شد (${fa(openAfter)} کار باز اضافه شد)`
                    : "به چک‌لیست تبدیل شد",
                );
              } else {
                toast(
                  openBefore > 0
                    ? `به یادداشت متنی تبدیل شد (${fa(openBefore)} کار باز از «کارها» کم شد)`
                    : "به یادداشت متنی تبدیل شد",
                );
              }
            }}
            className={`btn-round ${note.isList ? "bg-white text-black" : "bg-white/10"}`}
            aria-label="تبدیل به لیست کارها"
            aria-pressed={note.isList}
          >
            <ListChecks size={20} />
          </button>
          <button onClick={copy} className="btn-round bg-white/10" aria-label="کپی متن">
            <Copy size={19} />
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {(Object.keys(COLORS) as ColorKey[]).map((c) => (
              <button
                key={c}
                onClick={() => onUpdate({ color: c })}
                aria-label={`رنگ ${COLORS[c].name}`}
                aria-pressed={note.color === c}
                className={`size-6 rounded-full ${
                  note.color === c ? "ring-2 ring-white ring-offset-2 ring-offset-black" : ""
                }`}
                style={{ background: COLORS[c].bg }}
              />
            ))}
          </div>
          <button
            onClick={() => {
              setEditing(false);
              onDictate();
            }}
            className="flex shrink-0 items-center gap-2 rounded-full bg-[#f8a01c] px-5 py-3 text-sm font-bold text-black active:scale-95"
          >
            <Mic size={20} />
            ادامه بده
          </button>
        </div>
      </div>

      {reminderOpen && (
        <ReminderSheet
          noteTitle={note.title}
          body={note.body}
          initialAt={note.reminderAt}
          onSave={(ts) => {
            onUpdate({ reminderAt: ts });
            if (ts) toast("یادآور ثبت شد");
          }}
          onClose={() => setReminderOpen(false)}
        />
      )}
    </div>
  );
}
