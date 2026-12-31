import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import Mascot from "./Mascot";
import { getDir, t, useI18n, type Lang } from "../lib/i18n";
import { getNotifyPermission, notifySupported } from "../lib/notify";

export type OnboardingNotifResult = "granted" | "denied" | "error";

interface Props {
  /** وقتی انتخاب زبان + (مرحلهٔ اعلان) + انیمیشن پرواز مسکات تمام شد صدا زده می‌شود */
  onDone: () => void;
  /** فعال‌سازی واقعی اعلان‌ها (درخواست مجوز + اشتراک Web Push + ذخیرهٔ تنظیم + همگام‌سازی یادآورها) */
  onEnableNotifications: () => Promise<OnboardingNotifResult>;
}

type Phase = "choose" | "notif" | "celebrate" | "fly";

const MASCOT_SIZE = 200;
const CELEBRATE_MS = 220;
const NOTIF_ENABLE_MS = 320;
const NOTIF_SKIP_MS = 200;
const NOTIF_NOTICE_MS = 900;
const TEXT_SWAP_MS = 160;
const FLIGHT_MS = 660;
const REDUCED_MS = 90;
const LANDING_CLASS = "mascot-landing";
/** اگر کاربر دوباره به نحوی وارد آنبردینگ شد، مرحلهٔ اعلان تکرار نشود */
export const NOTIF_ASKED_KEY = "jotty-notif-asked";

const prefersReduced = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/** مرحلهٔ ۲ فقط وقتی مجاز است که اعلان پشتیبانی شود، هنوز تصمیمی گرفته نشده و قبلاً هم نپرسیده باشیم */
export function shouldAskNotifications(): boolean {
  try {
    if (localStorage.getItem(NOTIF_ASKED_KEY) === "1") return false;
  } catch {
    /* ignore */
  }
  return notifySupported() && getNotifyPermission() === "default";
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else window.setTimeout(resolve, 16);
  });

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export default function LanguageOnboarding({ onDone, onEnableNotifications }: Props) {
  const { setLang } = useI18n();
  const [phase, setPhase] = useState<Phase>("choose");
  const [mascotState, setMascotState] = useState<"idle" | "waiting" | "done">("idle");
  const [flavor, setFlavor] = useState<Lang>("fa");
  // آیا این بار مرحلهٔ ۲ (اعلان‌ها) نمایش داده شد؟
  const [askedNotif, setAskedNotif] = useState(false);
  // متن مرحلهٔ ۲ بعد از محو شدن متن مرحلهٔ ۱ ظاهر می‌شود
  const [textIn, setTextIn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const flyRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>("choose");
  phaseRef.current = phase;
  const busyRef = useRef(false);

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
    const reduce = prefersReduced();

    // بعد از اعمال زبان/جهت جدید، دو فریم صبر کن تا چیدمان تازه (مسکات هدر در سمت راست/چپ) جا بیفتد
    await nextFrame();
    await nextFrame();

    // در تبلت/دسکتاپ مسکاتِ قابل مشاهده در سایدبار مقصد است و روی موبایل مسکات هدر Home
    const anchors = Array.from(
      document.querySelectorAll<HTMLElement>("[data-mascot-anchor='header'], [data-header-mascot]"),
    );
    const target = anchors.find((el) => el.getClientRects().length > 0) || anchors[0] || null;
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

  /** شروع پرواز بعد از تأخیر کوتاه حالت مسکات (در reduced-motion کوتاه می‌شود) */
  const scheduleFlight = useCallback(
    (delay: number) => {
      const timer = window.setTimeout(() => {
        void runFlight();
      }, prefersReduced() ? REDUCED_MS : delay);
      timersRef.current.push(timer);
    },
    [runFlight],
  );

  const choose = useCallback(
    (lang: Lang) => {
      if (phaseRef.current !== "choose") return;
      setFlavor(lang);
      // زبان و جهت سند فوراً اعمال و ذخیره می‌شوند تا مرحلهٔ ۲ هم به زبان تازه نمایش داده شود
      setLang(lang, { markChosen: true });

      if (shouldAskNotifications()) {
        try {
          localStorage.setItem(NOTIF_ASKED_KEY, "1");
        } catch {
          /* ignore */
        }
        setMascotState("waiting");
        setAskedNotif(true);
        setPhase("notif");
        setTextIn(false);
        const swapTimer = window.setTimeout(() => setTextIn(true), prefersReduced() ? 0 : TEXT_SWAP_MS);
        timersRef.current.push(swapTimer);
        return;
      }

      setPhase("celebrate");
      setMascotState("done");
      scheduleFlight(CELEBRATE_MS);
    },
    [scheduleFlight, setLang],
  );

  const enableNotifications = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    let result: OnboardingNotifResult = "error";
    try {
      result = await onEnableNotifications();
    } catch {
      result = "error";
    }
    if (result === "granted") {
      // busyRef عمداً true می‌ماند تا در فاصلهٔ جشن تا پرواز دکمهٔ دیگری زده نشود
      setMascotState("done");
      scheduleFlight(NOTIF_ENABLE_MS);
      return;
    }
    // رد شدن یا خطا: اپ قفل نمی‌شود؛ پیام کوتاه و ادامهٔ پرواز
    setNotice(t(result === "denied" ? "onb.notifDenied" : "onb.notifFailed"));
    scheduleFlight(NOTIF_NOTICE_MS);
  }, [onEnableNotifications, scheduleFlight]);

  const skipNotifications = useCallback(() => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    setMascotState("idle");
    scheduleFlight(NOTIF_SKIP_MS);
  }, [scheduleFlight]);

  // بعد از ورود به مرحلهٔ ۲ (یا پایان آن) متن مرحلهٔ ۲ می‌ماند تا لحظهٔ پرواز
  const inStep2 = askedNotif && (phase === "notif" || phase === "celebrate" || phase === "fly");
  const showStep2Text = inStep2 && textIn;
  const leavingStep1 = phase === "notif" && !textIn;
  const showStep1Text = !inStep2;
  const showStep2Buttons = phase === "notif" && textIn;

  return (
    <div
      data-lang-onboarding
      data-onboarding-phase={phase}
      data-onb-step={showStep2Text || leavingStep1 ? "2" : "1"}
      data-chosen-lang={flavor}
      role="dialog"
      aria-modal="true"
      aria-label={showStep2Text ? t("onb.notifAria") : t("onb.aria")}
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
        <div className="pointer-events-auto w-full px-6 text-center">
          {showStep2Text && (
            <div data-onb-step-content="2" className="onb-step-in">
              <h1 className="text-[28px] font-extrabold leading-tight">{t("onb.notifTitle")}</h1>
              <p className="mx-auto mt-2.5 max-w-[19rem] text-[15px] leading-6 text-white/65">
                {t("onb.notifDesc")}
              </p>
            </div>
          )}
          {(showStep1Text || leavingStep1) && (
            <div
              data-onb-step-content="1"
              className={leavingStep1 ? "onb-step-out" : undefined}
            >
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
          )}
        </div>

        <div className="pointer-events-auto w-full max-w-xs px-6">
          {showStep2Text && phase !== "fly" && (
            <div
              data-onb-dots
              role="status"
              aria-label={t("onb.stepOf", { n: 2 })}
              className="mb-5 flex items-center justify-center gap-2"
            >
              <span data-onb-dot="1" className="h-1.5 w-5 rounded-full bg-[#f8a01c]/85" />
              <span
                data-onb-dot="2"
                className="onb-dot-active h-1.5 w-7 rounded-full bg-[#f8a01c]"
              />
            </div>
          )}

          {phase === "choose" && (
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
          )}

          {showStep2Buttons && (
            <div data-onb-step-buttons="2" className="onb-step-in flex flex-col gap-3">
              <button
                type="button"
                data-notif-enable
                onClick={() => void enableNotifications()}
                disabled={busy}
                className="flex h-16 w-full items-center justify-center gap-2 rounded-[26px] bg-[#f8a01c] px-4 text-black shadow-[0_18px_40px_-20px_rgba(248,160,28,0.9)] transition active:scale-[0.97] disabled:opacity-80"
              >
                <Bell size={22} strokeWidth={2.5} className="shrink-0" />
                <span className="text-[19px] font-extrabold leading-tight">{t("onb.notifEnable")}</span>
              </button>
              <button
                type="button"
                data-notif-skip
                onClick={skipNotifications}
                disabled={busy}
                className="flex h-14 w-full items-center justify-center rounded-[26px] border border-white/10 bg-white/[0.04] text-base font-bold text-white/70 transition active:scale-[0.97] disabled:opacity-60"
              >
                {t("onb.notifSkip")}
              </button>
              {notice && (
                <p
                  role="status"
                  data-onb-notice
                  className="onb-step-in mt-1 text-center text-xs leading-5 text-white/60"
                >
                  {notice}
                </p>
              )}
            </div>
          )}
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
        <div className={phase === "notif" ? "onb-hop" : undefined}>
          <div className={phase === "choose" || phase === "notif" ? "onb-float" : undefined}>
            <Mascot size={MASCOT_SIZE} state={mascotState} mood="happy" follow />
          </div>
        </div>

        {/* نشان زنگ کهربایی پالس‌دار کنار مسکات در مرحلهٔ ۲ */}
        {phase === "notif" && (
          <div
            data-onb-bell
            aria-hidden
            className="onb-bell-pulse pointer-events-none absolute -top-1 end-0 z-30 grid size-14 place-items-center rounded-full bg-[#f8a01c] text-black shadow-[0_10px_30px_-8px_rgba(248,160,28,0.9)]"
          >
            <Bell size={26} strokeWidth={2.5} />
          </div>
        )}
      </div>
    </div>
  );
}
