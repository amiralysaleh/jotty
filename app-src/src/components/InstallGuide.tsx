import { useEffect, useState } from "react";
import { Download, EllipsisVertical, PlusSquare, Share, Smartphone } from "lucide-react";
import Mascot from "./Mascot";
import Sheet from "./Sheet";
import { canPromptInstall, detectDevice, promptInstall, subscribeInstallPrompt } from "../lib/install";

interface Props {
  mode: "auto" | "settings";
  onClose: () => void;
  onNever: () => void;
  onInstalled?: (outcome: "accepted" | "dismissed") => void;
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[#f8a01c] text-sm font-extrabold text-black">
        {["۱", "۲", "۳", "۴"][n - 1]}
      </span>
      <span className="flex-1 text-sm leading-7 text-white/80">{children}</span>
    </li>
  );
}

export default function InstallGuide({ mode, onClose, onNever, onInstalled }: Props) {
  const [promptReady, setPromptReady] = useState(canPromptInstall());
  useEffect(() => subscribeInstallPrompt(() => setPromptReady(canPromptInstall())), []);

  const device = detectDevice();
  const platformLabel =
    device.platform === "ios" ? (
      <>
        <bdi dir="ltr">iPhone / iPad</bdi>
      </>
    ) : device.platform === "android" ? (
      "اندروید"
    ) : (
      "کامپیوتر"
    );

  const install = async () => {
    const outcome = await promptInstall();
    setPromptReady(canPromptInstall());
    if (outcome === "accepted") onInstalled?.("accepted");
  };

  return (
    <Sheet label="راهنمای نصب" onClose={onClose} className="!bg-[#1b1b1b]">
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />
      <div className="flex items-center gap-3">
        <Mascot size={72} state="idle" mood="happy" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold">Jotty رو نصب کن</h2>
          <p className="text-xs leading-5 text-white/50">مثل یک اپ واقعی، تمام‌صفحه و کاملاً آفلاین</p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11px] text-white/70">
          <Smartphone size={13} />
          {platformLabel}
        </span>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-black/40 p-4">
        {device.platform === "ios" && (
          <ol className="space-y-4">
            <Step n={1}>
              در نوار پایین مرورگر (<bdi dir="ltr">Safari</bdi> یا <bdi dir="ltr">Chrome</bdi>)، دکمهٔ اشتراک‌گذاری
              <Share size={16} className="mx-1 inline-block align-text-bottom text-[#f8a01c]" />
              را بزن.
            </Step>
            <Step n={2}>
              در منو، گزینهٔ
              <span className="mx-1 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 text-white">
                <PlusSquare size={14} /> <bdi dir="ltr">Add to Home Screen</bdi>
              </span>
              (<bdi>افزودن به صفحهٔ اصلی</bdi>) را انتخاب کن.
            </Step>
            <Step n={3}>بالا سمت چپ «Add» را بزن؛ آیکون نارنجی Jotty روی صفحهٔ اصلی می‌آید.</Step>
          </ol>
        )}

        {device.platform === "android" && (
          <>
            {promptReady && (
              <button
                onClick={install}
                className="mb-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95"
              >
                <Download size={20} />
                نصب Jotty
              </button>
            )}
            <ol className="space-y-4">
              <Step n={1}>
                منوی مرورگر
                <EllipsisVertical size={16} className="mx-1 inline-block align-text-bottom text-[#f8a01c]" />
                را باز کن.
              </Step>
              <Step n={2}>
                «<bdi dir="ltr">Install app</bdi>» یا «<bdi dir="ltr">Add to Home screen</bdi>»
                (نصب برنامه / افزودن به صفحهٔ اصلی) را بزن.
              </Step>
              <Step n={3}>تأیید کن؛ Jotty مثل یک اپ روی صفحهٔ اصلی نصب می‌شود.</Step>
            </ol>
            {!promptReady && (
              <p className="mt-3 text-[11px] leading-5 text-white/40">
                در کروم اندروید اگر دکمهٔ نصب نیامد، همین سه قدم بالا همیشه کار می‌کند.
              </p>
            )}
          </>
        )}

        {device.platform === "desktop" && (
          <>
            {promptReady ? (
              <button
                onClick={install}
                className="mb-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95"
              >
                <Download size={20} />
                نصب Jotty
              </button>
            ) : (
              <ol className="space-y-4">
                <Step n={1}>
                  در <bdi dir="ltr">Chrome</bdi> یا <bdi dir="ltr">Edge</bdi>، آیکون نصب را در سمت راست نوار آدرس بزن
                  (یا منوی مرورگر ← <span className="mx-1 text-white">«<bdi dir="ltr">Install app</bdi>»</span>).
                </Step>
                <Step n={2}>
                  در <bdi dir="ltr">Safari</bdi> مک: منوی <bdi dir="ltr">File</bdi> ← «<bdi dir="ltr">Add to Dock</bdi>».
                </Step>
                <Step n={3}>تمام؛ Jotty در پنجرهٔ خودش و کاملاً آفلاین باز می‌شود.</Step>
              </ol>
            )}
            {promptReady && (
              <p className="text-[11px] leading-5 text-white/40">
                یا از منوی مرورگر ← «<bdi dir="ltr">Install app</bdi>».
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-2">
        <button onClick={onClose} className="w-full rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95">
          الان نه
        </button>
        <div className="flex items-center justify-center gap-2">
          <button onClick={onNever} className="rounded-full px-4 py-2 text-xs text-white/50 hover:text-white">
            دیگه نشون نده
          </button>
          {mode === "auto" && (
            <span className="text-[11px] text-white/25">می‌تونی بعداً از تنظیمات بازش کنی</span>
          )}
        </div>
      </div>
    </Sheet>
  );
}
