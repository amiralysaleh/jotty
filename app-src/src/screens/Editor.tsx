import { useEffect, useMemo, useRef, useState } from "react";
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
import Sheet from "../components/Sheet";
import { CATEGORIES, COLORS, autoTitle, clock, fa, flip, lines, reminderLabel, when, words } from "../lib/format";
import { downloadIcs } from "../lib/ics";
import { firstReminderSuggestion } from "../lib/smart";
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

const SIZES = [15, 18, 22];

function toLocalInput(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function atTime(base: Date, addDays: number, hour: number, minute = 0) {
  const d = new Date(base);
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

function ReminderSheet({
  note,
  onSave,
  onClose,
}: {
  note: Note;
  onSave: (ts: number | null) => void;
  onClose: () => void;
}) {
  const suggestion = useMemo(() => firstReminderSuggestion(note.body), [note.body]);
  const now = Date.now();
  const tonight = atTime(new Date(now), new Date(now).getHours() < 21 ? 0 : 1, 21, 0);
  const tomorrow = atTime(new Date(now), 1, 9, 0);
  const [value, setValue] = useState(() => toLocalInput(note.reminderAt || suggestion?.dueAt || now + 3600000));

  const apply = () => {
    const t = new Date(value).getTime();
    if (!Number.isFinite(t)) return;
    onSave(t);
    onClose();
  };

  const quick = (ts: number) => setValue(toLocalInput(ts));

  return (
    <Sheet label="یادآور" onClose={onClose}>
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />
      <h2 className="text-lg font-extrabold">یادآور</h2>
      <p className="mt-1 text-xs leading-5 text-white/45">
        وقتش رو انتخاب کن یا فایل تقویم (.ics) رو به تقویم گوشی اضافه کن.
      </p>

      <input
        type="datetime-local"
        aria-label="تاریخ و ساعت یادآور"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mt-4 w-full rounded-2xl bg-black px-4 py-3 text-base text-white outline-none [color-scheme:dark]"
      />

      <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1">
        <button
          onClick={() => quick(now + 3600000)}
          className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
        >
          ۱ ساعت دیگر
        </button>
        <button
          onClick={() => quick(tonight)}
          className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
        >
          امشب ۲۱:۰۰
        </button>
        <button
          onClick={() => quick(tomorrow)}
          className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/70"
        >
          فردا ۹:۰۰
        </button>
      </div>

      {suggestion && suggestion.dueAt && (
        <button
          onClick={() => quick(suggestion.dueAt!)}
          className="mt-3 flex w-full items-center justify-between gap-2 rounded-2xl bg-[#f8a01c]/15 px-4 py-3 text-right text-xs text-[#ffd79a]"
        >
          <span className="min-w-0">
            <span className="block text-white/50">پیشنهاد از متن یادداشت</span>
            <span className="block truncate font-bold">{suggestion.title}</span>
          </span>
          <span className="shrink-0 rounded-full bg-[#f8a01c] px-3 py-1.5 font-bold text-black">
            {reminderLabel(suggestion.dueAt)}
          </span>
        </button>
      )}

      <div className="mt-5 flex gap-2">
        {note.reminderAt && (
          <button
            onClick={() => {
              onSave(null);
              onClose();
            }}
            className="rounded-full bg-white/10 px-4 py-3 text-sm text-white/70"
          >
            حذف
          </button>
        )}
        <button
          onClick={apply}
          className="flex-1 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95"
        >
          ثبت یادآور
        </button>
      </div>
    </Sheet>
  );
}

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
  const [size, setSize] = useState(1);
  const [reminderOpen, setReminderOpen] = useState(false);
  const tone = COLORS[note.color];
  const audio = useAudioPlayer(note.audioId);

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
    <div className="slide absolute inset-0 z-10 flex flex-col text-[#1c1a12]" style={{ background: tone.paper }}>
      <div
        className="flex items-center gap-2 px-4 pb-1"
        style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))" }}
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
            onUpdate({ archived: !note.archived });
            toast(note.archived ? "از بایگانی خارج شد" : "بایگانی شد");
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

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-6">
        <div className="flex items-center gap-2 text-xs text-black/50">
          <span className="grid size-10 place-items-center rounded-xl" style={{ background: tone.bg, color: tone.ink }}>
            <CategoryIcon category={note.category} />
          </span>
          <span>
            {when(note.createdAt)} · {fa(words(note.body))} کلمه
            {note.duration > 0 && ` · ${clock(note.duration)} صدا`}
          </span>
        </div>

        <textarea
          value={note.title}
          onChange={(e) => onUpdate({ title: e.target.value })}
          rows={1}
          placeholder="عنوان"
          aria-label="عنوان"
          className="font-display field-sizing-content mt-4 w-full resize-none bg-transparent text-[42px] leading-[1.3] outline-none placeholder:text-black/25"
        />

        <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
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
                ics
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
            style={{ fontSize: SIZES[size] }}
            className="field-sizing-content min-h-56 w-full resize-none bg-transparent leading-[2.1] outline-none placeholder:text-black/30"
          />
        ) : note.isList ? (
          <ul className="space-y-2" style={{ fontSize: SIZES[size] }}>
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
          <div style={{ fontSize: SIZES[size] }} className="leading-[2.1]">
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

      <div
        className="rounded-t-[32px] bg-black px-4 pt-3 text-white"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-center justify-between gap-1">
          <button
            onClick={() => setSize((size + 1) % 3)}
            className="btn-round bg-white/10 font-bold"
            aria-label="اندازه متن"
            dir="ltr"
          >
            Aa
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
              const body =
                !note.isList && lines(note.body).length < 2
                  ? note.body.split(/(?<=[.؟!?])\s+/).join("\n")
                  : note.body;
              onUpdate({ isList: !note.isList, body });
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
          note={note}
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
