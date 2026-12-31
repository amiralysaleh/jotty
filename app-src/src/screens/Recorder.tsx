import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Mic, Pause, Play, X } from "lucide-react";
import Mascot from "../components/Mascot";
import { clock, join, num, words } from "../lib/format";
import { t, useI18n } from "../lib/i18n";
import { applyCommands, PUNCTUATION_HINT_EN, PUNCTUATION_HINT_FA } from "../lib/punctuation";
import { dictation } from "../lib/dictation";
import { concatFloat32 } from "../lib/recorder";
import { refineBeamFor, type ModelPack } from "../lib/tinyasr";
import type { AppSettings } from "../lib/types";

type Phase = "starting" | "listening" | "paused" | "refining" | "reviewed" | "error";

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
  const { dir } = useI18n();
  const [phase, setPhase] = useState<Phase>("starting");
  const [finalText, setFinalText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [hearing, setHearing] = useState(false);
  const [err, setErr] = useState("");
  const [refineProgress, setRefineProgress] = useState(0);
  const [refinePreview, setRefinePreview] = useState("");
  const [skipReady, setSkipReady] = useState(false);

  const accTextRef = useRef("");
  const accPcmRef = useRef<Float32Array[]>([]);
  const accSecRef = useRef(0);
  const sessionStartRef = useRef(0);
  const langRef = useRef(lang);
  const commandsRef = useRef(settings.commands);
  const settingsRef = useRef(settings);
  const levelRef = useRef(0);
  const lastLevelAt = useRef(0);
  const hearTimer = useRef(0);
  const doneTimer = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const skipRef = useRef(false);
  const bestTextRef = useRef("");
  const mountedRef = useRef(true);

  langRef.current = lang;
  commandsRef.current = settings.commands;
  settingsRef.current = settings;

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
      window.clearTimeout(doneTimer.current);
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
    if (phase === "refining" || phase === "reviewed" || phase === "paused" || phase === "error") return;
    await collectSession();
    if (mountedRef.current) setPhase("paused");
  }, [phase, collectSession]);

  const togglePause = useCallback(() => {
    if (phase === "listening" || phase === "starting") void pause();
    else if (phase === "paused") void startSession();
  }, [phase, pause, startSession]);

  const switchLang = useCallback(
    async (code: string) => {
      if (code === langRef.current || phase === "refining" || phase === "reviewed" || savingRef.current) return;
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
    if (savingRef.current || phase === "refining" || phase === "reviewed") return;
    savingRef.current = true;
    try {
      await dictation.stop();
    } catch {
      /* ignore */
    }
    savingRef.current = false;
    onCancel();
  }, [onCancel, phase]);

  // Escape روی دسکتاپ ضبط را لغو می‌کند (همان منطق دکمهٔ لغو؛ در حین ذخیره نادیده گرفته می‌شود)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      void cancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cancel]);

  /** رد کردن سریع از پاس دوم: همین متن فعلی/پیش‌نمایش را بردار و برو ویرایشگر */
  const skipRefine = useCallback(() => {
    if (phase !== "refining" || !skipReady || skipRef.current) return;
    const text = (bestTextRef.current || accTextRef.current).trim();
    if (!text) return;
    skipRef.current = true;
    window.clearTimeout(doneTimer.current);
    const pcm = concatFloat32(accPcmRef.current);
    onDone({ text, seconds: pcm.length / 16000, pcm });
  }, [phase, skipReady, onDone]);

  const save = useCallback(async () => {
    if (savingRef.current || phase === "refining" || phase === "reviewed") return;
    savingRef.current = true;
    skipRef.current = false;
    // سریع‌ترین بازخورد: همان لحظهٔ زدن دکمه، مسکات و پیام بازبینی را نشان بده
    setPhase("refining");
    setRefineProgress(0);
    setRefinePreview("");
    setSkipReady(false);
    try {
      if (dictation.isBusy) await collectSession();
      const pcm = concatFloat32(accPcmRef.current);
      let text = accTextRef.current.trim();
      bestTextRef.current = text;
      if (text) setSkipReady(true);
      if (pcm.length > 8000) {
        const beam = refineBeamFor(settingsRef.current.refineQuality);
        try {
          const ref = await dictation.refine(pcm, pack.id, langRef.current, {
            beam,
            onProgress: (p) => {
              if (mountedRef.current && !skipRef.current) setRefineProgress(p);
            },
            onPreview: (t) => {
              if (!mountedRef.current || skipRef.current) return;
              const clean = applyCommands(t, langRef.current, commandsRef.current).trim() || t;
              bestTextRef.current = clean;
              setRefinePreview(t);
            },
          });
          if (skipRef.current || !mountedRef.current) return;
          const refined = applyCommands(ref.text || "", langRef.current, commandsRef.current).trim();
          if (refined) {
            text = refined;
            bestTextRef.current = refined;
          }
          if (mountedRef.current) setRefineProgress(1);
        } catch (e) {
          console.warn("پاس دوم ناموفق بود؛ متن زنده استفاده می‌شود:", e);
          if (skipRef.current || !mountedRef.current) return;
        }
      }
      if (!text) {
        savingRef.current = false;
        onCancel();
        return;
      }
      // یک لحظهٔ کوتاه «انجام شد» روی مسکات، بعد رفتن به ویرایشگر با متن نهایی
      if (mountedRef.current && !skipRef.current) {
        setPhase("reviewed");
        await new Promise<void>((resolve) => {
          doneTimer.current = window.setTimeout(resolve, 420);
        });
      }
      if (skipRef.current || !mountedRef.current) return;
      onDone({ text, seconds: pcm.length / 16000, pcm });
    } finally {
      savingRef.current = false;
    }
  }, [phase, collectSession, pack.id, onCancel, onDone]);

  const live = phase === "listening";
  const busyRefining = phase === "refining";
  const busySaving = phase === "refining" || phase === "reviewed";
  const shownText = busyRefining ? refinePreview || finalText : finalText;
  const shownInterim = busyRefining ? "" : interimText;
  const fullText = shownText + (shownInterim ? (shownText ? " " : "") + shownInterim : "");
  const wordCount = words(fullText);

  const mascotState = phase === "reviewed"
    ? "done"
    : phase === "refining"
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
    phase === "reviewed"
      ? t("rec.statusReviewed")
      : phase === "refining"
        ? t("rec.statusRefining")
        : phase === "starting"
          ? t("rec.statusStarting")
          : phase === "listening"
            ? t("rec.statusListening")
            : phase === "paused"
              ? t("rec.statusPaused")
              : phase === "error"
                ? t("rec.statusError")
                : t("rec.statusReady");

  const bars = useMemo(() => Array.from({ length: 28 }, (_, i) => i), []);

  return (
    <div
      data-recorder="true"
      data-phase={phase}
      className="rise absolute inset-0 z-30 flex bg-black md:items-center md:justify-center md:bg-black/85 md:p-6 md:backdrop-blur-[2px]"
    >
      <div
        data-recorder-card
        className="flex min-h-0 w-full flex-1 flex-col rounded-none bg-black pt-[calc(var(--sat)_+_16px)] pb-[calc(var(--sab)_+_16px)] pl-[calc(1.25rem_+_var(--sal))] pr-[calc(1.25rem_+_var(--sar))] md:max-h-[86dvh] md:max-w-2xl md:flex-none md:overflow-hidden md:rounded-[32px] md:border md:border-[#242424] md:bg-[#070707] md:pt-6 md:pb-6 md:pl-6 md:pr-6 md:shadow-2xl"
      >
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => void cancel()}
          disabled={busySaving}
          className="btn-round bg-[#1b1b1b] disabled:opacity-40"
          aria-label={t("rec.cancel")}
        >
          <X size={20} />
        </button>
        <div dir="auto" className="min-w-0 max-w-44 truncate text-sm text-white/50">
          {appendingTo ? t("rec.append", { title: appendingTo }) : t("rec.voiceNote")}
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
                {code === "fa" ? t("rec.langFa") : code.toUpperCase()}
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
        {phase === "refining" ? (
          <div
            data-refine-status
            role="status"
            aria-live="polite"
            className="mt-2 flex flex-col items-center text-center"
          >
            <div className="text-base font-bold text-white">{t("rec.refiningTitle")}</div>
            <div className="mt-1 text-xs text-white/55">{t("rec.refiningSub")}</div>
            <div
              data-refine-progress
              role="progressbar"
              aria-label={t("rec.refineProgressAria")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(refineProgress * 100)}
              className="mt-2.5 h-1.5 w-44 overflow-hidden rounded-full bg-white/10"
            >
              <div
                className="h-full rounded-full bg-[#f8a01c] transition-[width] duration-200"
                style={{ width: `${Math.max(6, Math.round(refineProgress * 100))}%` }}
              />
            </div>
          </div>
        ) : phase === "reviewed" ? (
          <div data-refine-status className="pop mt-2 flex flex-col items-center text-center" aria-live="polite">
            <div className="text-base font-bold text-white">{t("rec.reviewedTitle")}</div>
            <div className="mt-1 text-xs text-white/55">{t("rec.reviewedSub")}</div>
          </div>
        ) : (
          <div className="mt-2 text-center text-sm text-white/60" aria-live="polite">
            {status}
          </div>
        )}
        <div className="mt-1 font-display text-3xl">{clock(elapsed)}</div>
      </div>

      <div
        ref={boxRef}
        className="no-scrollbar scroll-y scroll-fill mt-3 rounded-[28px] bg-[#F8F0D2] p-5 text-[#211c0a] md:max-h-[min(38dvh,340px)]"
      >
        {err && (
          <div role="alert" className="mb-4 rounded-2xl bg-[#f8a01c] p-4 text-sm leading-7 text-black">
            {err}
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => void startSession()}
                className="rounded-full bg-black px-4 py-1.5 text-white"
              >
                {t("common.tryAgain")}
              </button>
            </div>
          </div>
        )}
        {fullText ? (
          <p
            dir="auto"
            data-paper-text
            className={`text-xl leading-10 font-medium whitespace-pre-wrap transition-opacity duration-200 ${
              busyRefining ? "opacity-80" : "opacity-100"
            }`}
          >
            {shownText}
            {shownInterim && (
              <>
                {shownText ? " " : ""}
                <span className="rounded-md bg-[#FFD23F] box-decoration-clone">{shownInterim}</span>
              </>
            )}
            {live && <span className="caret" />}
          </p>
        ) : (
          !err && (
            <div className="text-lg leading-9 text-black/40">
              {busyRefining ? t("rec.preparingText") : t("rec.sayAnything")}
              {settings.commands && !busyRefining && (
                <p className="mt-4 text-xs leading-6">
                  {/^en/i.test(lang) ? PUNCTUATION_HINT_EN : PUNCTUATION_HINT_FA}
                </p>
              )}
            </div>
          )
        )}
      </div>

      {phase === "refining" && (
        <button
          type="button"
          data-skip-refine
          onClick={skipRefine}
          disabled={!skipReady}
          className="mx-auto mt-3 rounded-full bg-white/10 px-4 py-1.5 text-xs text-white/70 transition active:scale-95 disabled:opacity-40"
        >
          {t("rec.useCurrentText")}
        </button>
      )}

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
        <div className="w-20 text-center text-xs text-white/40" dir={dir}>
          {wordCount === 1 ? t("rec.wordsOne") : t("rec.words", { n: num(wordCount) })}
        </div>
        <button
          data-main-control
          disabled={busySaving || phase === "error"}
          onClick={togglePause}
          className={`grid size-20 place-items-center rounded-full transition active:scale-90 disabled:opacity-40 ${
            live ? "bg-white text-black" : "bg-[#f8a01c] text-black"
          }`}
          aria-label={live || phase === "starting" ? t("rec.pauseAria") : t("rec.resumeAria")}
        >
          {phase === "refining" ? (
            <Loader2 size={30} className="animate-spin" />
          ) : live || phase === "starting" ? (
            <Pause size={30} fill="currentColor" />
          ) : phase === "paused" ? (
            <Play size={30} fill="currentColor" />
          ) : (
            <Mic size={30} />
          )}
        </button>
        <div className="flex w-20 justify-center">
          <button
            data-save
            onClick={() => void save()}
            disabled={!finalText.trim() || busySaving || phase === "starting"}
            className="btn-round size-14! bg-[#B5E37A] text-black disabled:opacity-30"
            aria-label={t("rec.saveAria")}
          >
            <Check size={26} strokeWidth={3} />
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
