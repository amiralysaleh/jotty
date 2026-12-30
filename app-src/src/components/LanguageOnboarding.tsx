import { useCallback, useEffect, useRef, useState } from "react";
import Mascot from "./Mascot";
import { getDir, t, useI18n, type Lang } from "../lib/i18n";

interface Props {
  /** وقتی انتخاب زبان + انیمیشن پرواز مسکات تمام شد صدا زده می‌شود */
  onDone: () => void;
}

type Phase = "choose" | "celebrate" | "fly";

const MASCOT_SIZE = 200;
const CELEBRATE_MS = 220;
const FLIGHT_MS = 660;
const REDUCED_MS = 90;
const LANDING_CLASS = "mascot-landing";

const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else window.setTimeout(resolve, 16);
  });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export default function LanguageOnboarding({ onDone }: Props) {
  const { setLang } = useI18n();
  const [phase, setPhase] = useState<Phase>("choose");
  const [mascotState, setMascotState] = useState<"idle" | "done">("idle");
  const [flavor, setFlavor] = useState<Lang>("fa");

  const flyRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>("choose");
  phaseRef.current = phase;

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    };
  }, []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  }, [onDone]);

  const runFlight = useCallback(async () => {
    const reduce = (() => {
      try {
        return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch {
        return false;
      }
    })();

    // بعد از اعمال زبان/جهت جدید، دو فریم صبر کن تا چیدمان تازه (مسکات هدر در سمت راست/چپ) جا بیفتد
    await nextFrame();
    await nextFrame();

    const target = document.querySelector("[data-header-mascot]") as HTMLElement | null;
    const fly = flyRef.current;
    const bg = bgRef.current;
    const content = contentRef.current;

    if (!target || !fly || reduce) {
      if (target) {
        target.classList.add(LANDING_CLASS);
        target.dataset.mascotLanded = "true";
        window.setTimeout(() => {
          target.classList.remove(LANDING_CLASS);
          delete target.dataset.mascotLanded;
        }, 700);
      }
      finish();
      return;
    }

    const targetRect = target.getBoundingClientRect();
    const originRect = fly.getBoundingClientRect();
    const targetCx = targetRect.left + targetRect.width / 2;
    const targetCy = targetRect.top + targetRect.height / 2;
    const originCx = originRect.left + originRect.width / 2;
    const originCy = originRect.top + originRect.height / 2;
    const dx = targetCx - originCx;
    const dy = targetCy - originCy;
    const scale = targetRect.width / Math.max(1, originRect.width);
    const side = getDir() === "rtl" ? 1 : -1;

    // مسکات واقعی هدر موقع پرواز پنهان می‌ماند تا دو مسکات هم‌زمان دیده نشوند
    const prevVisibility = target.style.visibility;
    target.style.visibility = "hidden";
    target.dataset.mascotFlying = "true";

    fly.dataset.flightDx = String(Math.round(dx));
    fly.dataset.flightDy = String(Math.round(dy));
    fly.dataset.flightScale = scale.toFixed(3);
    fly.dataset.flightTargetCx = String(Math.round(targetCx));
    fly.dataset.flightTargetCy = String(Math.round(targetCy));
    fly.dataset.flightDuration = String(FLIGHT_MS);

    setPhase("fly");

    // پس‌زمینهٔ مشکی و محتوای صفحه آرام محو می‌شوند تا صفحهٔ اصلی با چیدمان جدید نمایان شود
    try {
      bg?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 380,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      });
      content?.animate(
        [
          { opacity: 1, transform: "translateY(0)" },
          { opacity: 0, transform: "translateY(10px)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
      );
    } catch {
      /* ignore */
    }

    // قوس فنری: translate3d + scale + rotate با cubic-bezier(0.22, 1, 0.36, 1)
    const mid = {
      transform: `translate3d(${dx * 0.56}px, ${dy * 0.56 - 74}px, 0) scale(${lerp(1, scale, 0.56).toFixed(3)}) rotate(${(15 * side).toFixed(1)}deg)`,
    };
    const end = {
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale.toFixed(3)}) rotate(0deg)`,
    };
    const anim = fly.animate(
      [
        { transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)", offset: 0 },
        { ...mid, offset: 0.5 },
        { ...end, offset: 1 },
      ],
      { duration: FLIGHT_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );

    try {
      await anim.finished;
    } catch {
      /* انیمیشن قطع شد (مثلاً unmount) */
    }
    // اگر مسیر کاهش حرکت یا لغو بود، همان‌جا تمام می‌شود
    if (doneRef.current) return;

    target.style.visibility = prevVisibility || "visible";
    delete target.dataset.mascotFlying;

    // نشستن مسکات هدر با افکت squash-and-stretch / bounce
    target.classList.add(LANDING_CLASS);
    target.dataset.mascotLanded = "true";
    const landTimer = window.setTimeout(() => {
      target.classList.remove(LANDING_CLASS);
      delete target.dataset.mascotLanded;
    }, 700);
    timersRef.current.push(landTimer);

    finish();
  }, [finish]);

  const choose = useCallback(
    (lang: Lang) => {
      if (phaseRef.current !== "choose") return;
      setFlavor(lang);
      setPhase("celebrate");
      setMascotState("done");
      setLang(lang, { markChosen: true });

      const reduce = (() => {
        try {
          return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        } catch {
          return false;
        }
      })();
      const timer = window.setTimeout(() => {
        void runFlight();
      }, reduce ? REDUCED_MS : CELEBRATE_MS);
      timersRef.current.push(timer);
    },
    [runFlight, setLang],
  );

  return (
    <div
      data-lang-onboarding
      data-onboarding-phase={phase}
      data-chosen-lang={flavor}
      role="dialog"
      aria-modal="true"
      aria-label={t("onb.aria")}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden bg-black text-white"
      style={{
        paddingTop: "calc(var(--sat) + 16px)",
        paddingBottom: "calc(var(--sab) + 16px)",
      }}
    >
      {/* پس‌زمینهٔ مشکی تمام‌صفحه (در پرواز محو می‌شود) */}
      <div ref={bgRef} data-onb-bg className="absolute inset-0 bg-black" />

      {/* هالهٔ نرم کهربایی پشت مسکات + تنفس آرام */}
      <div
        className="pointer-events-none absolute left-1/2 top-[45%] -translate-x-1/2 -translate-y-1/2"
        aria-hidden
      >
        <div
          className="onb-halo size-[340px] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(248,160,28,0.46) 0%, rgba(248,160,28,0.16) 42%, rgba(248,160,28,0) 70%)",
            filter: "blur(4px)",
          }}
        />
      </div>

      {/* عنوان و دکمه‌ها (در پرواز محو می‌شوند) */}
      <div
        ref={contentRef}
        className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between"
        style={{
          paddingTop: "calc(var(--sat) + max(32px, 11vh))",
          paddingBottom: "calc(var(--sab) + max(24px, 7vh))",
        }}
      >
        <div className="pointer-events-auto px-6 text-center">
          <h1 className="flex items-center justify-center gap-3 text-[30px] font-extrabold leading-tight">
            <span dir="rtl">{t("onb.titleFa")}</span>
            <span className="text-white/25">·</span>
            <span dir="ltr" className="tracking-tight">
              {t("onb.titleEn")}
            </span>
          </h1>
          <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-white/55">
            <span dir="rtl">{t("onb.subFa")}</span>
            <span className="text-white/20">·</span>
            <span dir="ltr">{t("onb.subEn")}</span>
          </p>
        </div>

        <div className="pointer-events-auto w-full max-w-xs px-6">
          <div className="flex flex-col gap-3">
            <button
              type="button"
              data-lang-option="fa"
              onClick={() => choose("fa")}
              disabled={phase !== "choose"}
              className="flex h-16 w-full items-center justify-center rounded-[26px] bg-[#f8a01c] text-black shadow-[0_18px_40px_-20px_rgba(248,160,28,0.9)] transition active:scale-[0.97] disabled:opacity-90"
            >
              <span dir="rtl" className="text-xl font-extrabold">
                {t("onb.fa")}
              </span>
            </button>
            <button
              type="button"
              data-lang-option="en"
              onClick={() => choose("en")}
              disabled={phase !== "choose"}
              className="flex h-16 w-full items-center justify-center rounded-[26px] border border-white/15 bg-white/[0.07] text-white transition active:scale-[0.97] disabled:opacity-90"
            >
              <span dir="ltr" className="text-xl font-extrabold tracking-tight">
                {t("onb.en")}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* مسکات بزرگ و زندهٔ brain به رنگ amber — این لایه در پرواز FLIP حرکت می‌کند */}
      <div
        ref={flyRef}
        data-onboarding-mascot
        className="absolute left-1/2 top-[45%] z-20"
        style={{
          width: MASCOT_SIZE,
          height: MASCOT_SIZE,
          marginLeft: -MASCOT_SIZE / 2,
          marginTop: -MASCOT_SIZE / 2,
          willChange: "transform",
        }}
      >
        <div className={phase === "choose" ? "onb-float" : undefined}>
          <Mascot size={MASCOT_SIZE} state={mascotState} mood="happy" follow />
        </div>
      </div>
    </div>
  );
}
