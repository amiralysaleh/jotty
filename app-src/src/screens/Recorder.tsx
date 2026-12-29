import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Mic, Pause, Play, X } from "lucide-react";
import Mascot from "../components/Mascot";
import { clock, fa, join, words } from "../lib/format";
import { applyCommands, PUNCTUATION_HINT_EN, PUNCTUATION_HINT_FA } from "../lib/punctuation";
import { dictation } from "../lib/dictation";
import { concatFloat32 } from "../lib/recorder";
import type { ModelPack } from "../lib/tinyasr";
import type { AppSettings } from "../lib/types";

type Phase = "starting" | "listening" | "paused" | "refining" | "error";

interface Props {
  pack: ModelPack;
  lang: string;
  settings: AppSettings;
  onLangChange: (lang: string) => void;
  appendingTo?: string;
  onCancel: () => void;
  onDone: (res: { text: string; seconds: number; pcm: Float32Array }) => void;
}

export default function Recorder({ pack, lang, settings, onLangChange, appendingTo, onCancel, onDone }: Props) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [hearing, setHearing] = useState(false);
  const [err, setErr] = useState("");

  const accTextRef = useRef("");
  const accPcmRef = useRef<Float32Array[]>([]);
  const accSecRef = useRef(0);
  const sessionStartRef = useRef(0);
  const langRef = useRef(lang);
  const commandsRef = useRef(settings.commands);
  const levelRef = useRef(0);
  const lastLevelAt = useRef(0);
  const hearTimer = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  langRef.current = lang;
  commandsRef.current = settings.commands;

  const markHearing = useCallback(() => {
    setHearing(true);
    window.clearTimeout(hearTimer.current);
    hearTimer.current = window.setTimeout(() => setHearing(false), 2500);
  }, []);

  const startSession = useCallback(async () => {
    setErr("");
    setPhase("starting");
    const res = await dictation.start({
      packId: pack.id,
      lang: langRef.current,
      onState: (ev) => {
        if (!mountedRef.current) return;
        if (ev.phase === "listening") {
          sessionStartRef.current = Date.now();
          setPhase("listening");
        } else if (ev.phase === "preparing" || ev.phase === "loading-model") {
          setPhase("starting");
        }
      },
      onPartial: () => {
        if (!mountedRef.current) return;
        setFinalText(join(accTextRef.current, applyCommands(dictation.finalText(), langRef.current, commandsRef.current)));
        setInterimText(dictation.interimText());
        markHearing();
      },
      onLevel: (lv) => {
        levelRef.current = lv;
        const now = performance.now();
        if (now - lastLevelAt.current > 70) {
          lastLevelAt.current = now;
          setLevel(lv);
        }
      },
      onError: (msg) => {
        if (!mountedRef.current) return;
        setErr(msg);
        setPhase("error");
      },
    });
    if (!mountedRef.current) return;
    if (res.ok) {
      sessionStartRef.current = Date.now();
      setPhase("listening");
    } else if (res.reason === "model-downloaded") {
      // مدل تازه دانلود شد؛ این بار از حافظه بارگذاری و ضبط شروع می‌شود
      void startSession();
    }
  }, [pack.id, markHearing]);

  // شروع خودکار با باز شدن صفحهٔ ضبط
  useEffect(() => {
    mountedRef.current = true;
    void startSession();
    return () => {
      mountedRef.current = false;
      window.clearTimeout(hearTimer.current);
      void dictation.stop();
    };
  }, [startSession]);

  // تایمر
  useEffect(() => {
    if (phase !== "listening") return;
    const tick = () => setElapsed(accSecRef.current + (Date.now() - sessionStartRef.current) / 1000);
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [phase]);

  // اسکرول خودکار کاغذ
  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: "smooth" });
  }, [finalText, interimText]);

  const collectSession = useCallback(async () => {
    const res = await dictation.stop();
    if (res.liveText) {
      accTextRef.current = join(
        accTextRef.current,
        applyCommands(res.liveText, langRef.current, commandsRef.current),
      );
    }
    if (res.pcm.length) accPcmRef.current.push(res.pcm);
    accSecRef.current += res.durationSec;
    if (mountedRef.current) {
      setFinalText(accTextRef.current);
      setInterimText("");
      setElapsed(accSecRef.current);
    }
    return res;
  }, []);

  const pause = useCallback(async () => {
    if (phase === "refining" || phase === "paused" || phase === "error") return;
    await collectSession();
    if (mountedRef.current) setPhase("paused");
  }, [phase, collectSession]);

  const togglePause = useCallback(() => {
    if (phase === "listening" || phase === "starting") void pause();
    else if (phase === "paused") void startSession();
  }, [phase, pause, startSession]);

  const switchLang = useCallback(
    async (code: string) => {
      if (code === langRef.current || phase === "refining" || savingRef.current) return;
      const wasLive = phase === "listening" || phase === "starting";
      if (wasLive) {
        await pause();
      }
      langRef.current = code;
      onLangChange(code);
      if (wasLive) void startSession();
    },
    [phase, pause, onLangChange, startSession],
  );

  const cancel = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      await dictation.stop();
    } catch {
      /* ignore */
    }
    savingRef.current = false;
    onCancel();
  }, [onCancel]);

  const save = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      if (dictation.isBusy) await collectSession();
      const pcm = concatFloat32(accPcmRef.current);
      let text = accTextRef.current.trim();
      if (pcm.length > 8000) {
        if (mountedRef.current) setPhase("refining");
        try {
          const ref = await dictation.refine(pcm, pack.id, langRef.current);
          const refined = applyCommands(ref.text || "", langRef.current, commandsRef.current).trim();
          if (refined) text = refined;
        } catch (e) {
          console.warn("پاس دوم ناموفق بود؛ متن زنده استفاده می‌شود:", e);
        }
      }
      if (!text) {
        savingRef.current = false;
        onCancel();
        return;
      }
      onDone({ text, seconds: pcm.length / 16000, pcm });
    } finally {
      savingRef.current = false;
    }
  }, [collectSession, pack.id, onCancel, onDone]);

  const live = phase === "listening";
  const busySaving = phase === "refining";
  const fullText = finalText + (interimText ? (finalText ? " " : "") + interimText : "");
  const wordCount = words(fullText);

  const mascotState = busySaving || savingRef.current
    ? "thinking"
    : phase === "error"
      ? "blocked"
      : phase === "paused"
        ? "waiting"
        : phase === "starting"
          ? "thinking"
          : live && hearing
            ? "working"
            : "idle";

  const status =
    phase === "refining"
      ? "دارم مرتبش می‌کنم…"
      : phase === "starting"
        ? "دارم آماده می‌شم…"
        : phase === "listening"
          ? "دارم گوش می‌دم…"
          : phase === "paused"
            ? "مکث"
            : phase === "error"
              ? "یه مشکلی پیش اومد"
              : "آماده…";

  const bars = useMemo(() => Array.from({ length: 28 }, (_, i) => i), []);

  return (
    <div
      className="rise absolute inset-0 z-20 flex flex-col bg-black"
      style={{
        paddingTop: "calc(var(--sat) + 16px)",
        paddingBottom: "calc(var(--sab) + 16px)",
        paddingLeft: "calc(1.25rem + var(--sal))",
        paddingRight: "calc(1.25rem + var(--sar))",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <button onClick={cancel} className="btn-round bg-[#1b1b1b]" aria-label="انصراف">
          <X size={20} />
        </button>
        <div className="min-w-0 max-w-44 truncate text-sm text-white/50">
          {appendingTo ? `ادامهٔ «${appendingTo}»` : "یادداشت صوتی"}
        </div>
        {pack.langs.length > 1 ? (
          <div className="flex shrink-0 rounded-full bg-[#1b1b1b] p-1 text-xs">
            {pack.langs.map((code) => (
              <button
                key={code}
                onClick={() => void switchLang(code)}
                aria-pressed={lang === code}
                title={code.toUpperCase()}
                className={`rounded-full px-3 py-2 transition ${
                  lang === code ? "bg-white text-black" : "text-white/50"
                }`}
              >
                {code === "fa" ? "فا" : code.toUpperCase()}
              </button>
            ))}
          </div>
        ) : (
          <div className="w-11" />
        )}
      </div>

      <div className="mt-4 flex flex-col items-center">
        <Mascot
          size={150}
          state={mascotState}
          mood={(live && hearing) || busySaving ? "happy" : "neutral"}
          follow
        />
        <div className="mt-2 text-center text-sm text-white/60" aria-live="polite">
          {status}
        </div>
        <div className="font-display text-3xl">{clock(elapsed)}</div>
      </div>

      <div
        ref={boxRef}
        className="no-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto rounded-[28px] bg-[#F8F0D2] p-5 text-[#211c0a]"
      >
        {err && (
          <div role="alert" className="mb-4 rounded-2xl bg-[#f8a01c] p-4 text-sm leading-7 text-black">
            {err}
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void startSession()}
                className="rounded-full bg-black px-4 py-1.5 text-white"
              >
                دوباره
              </button>
            </div>
          </div>
        )}
        {fullText ? (
          <p dir="auto" className="text-xl leading-10 font-medium whitespace-pre-wrap">
            {finalText}
            {interimText && (
              <>
                {finalText ? " " : ""}
                <span className="rounded-md bg-[#FFD23F] box-decoration-clone">{interimText}</span>
              </>
            )}
            {live && <span className="caret" />}
          </p>
        ) : (
          !err && (
            <div className="text-lg leading-9 text-black/40">
              هرچی تو ذهنت هست بگو…
              {settings.commands && (
                <p className="mt-4 text-xs leading-6">
                  {/^en/i.test(lang) ? PUNCTUATION_HINT_EN : PUNCTUATION_HINT_FA}
                </p>
              )}
            </div>
          )
        )}
      </div>

      <div className="flex h-12 items-center justify-center gap-1" aria-hidden>
        {bars.map((i) => {
          const variance = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + 0.6));
          const base = live ? Math.max(6, Math.round(8 + level * 34 * variance + (hearing ? 4 : 0))) : 4;
          return (
            <span
              key={i}
              className={`w-1 rounded-full bg-[#f8a01c] transition-[height] duration-100 ${live ? "wave" : ""}`}
              style={{ height: base, animationDelay: `${(i % 9) * 90}ms` }}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between" dir="ltr">
        <div className="w-20 text-center text-xs text-white/40" dir="rtl">
          {fa(wordCount)} کلمه
        </div>
        <button
          disabled={phase === "refining" || phase === "error"}
          onClick={togglePause}
          className={`grid size-20 place-items-center rounded-full transition active:scale-90 disabled:opacity-40 ${
            live ? "bg-white text-black" : "bg-[#f8a01c] text-black"
          }`}
          aria-label={live || phase === "starting" ? "مکث" : "ادامهٔ ضبط"}
        >
          {live || phase === "starting" ? (
            <Pause size={30} fill="currentColor" />
          ) : phase === "paused" ? (
            <Play size={30} fill="currentColor" />
          ) : (
            <Mic size={30} />
          )}
        </button>
        <div className="flex w-20 justify-center">
          <button
            onClick={() => void save()}
            disabled={!finalText.trim() || phase === "refining" || phase === "starting"}
            className="btn-round size-14! bg-[#B5E37A] text-black disabled:opacity-30"
            aria-label="ذخیره"
          >
            <Check size={26} strokeWidth={3} />
          </button>
        </div>
      </div>
    </div>
  );
}
