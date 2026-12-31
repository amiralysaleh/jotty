import { useEffect, useState } from "react";
import { Download, EllipsisVertical, PlusSquare, Share, Smartphone } from "lucide-react";
import Mascot from "./Mascot";
import Sheet from "./Sheet";
import { canPromptInstall, detectDevice, promptInstall, subscribeInstallPrompt } from "../lib/install";
import { num } from "../lib/format";
import { t } from "../lib/i18n";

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
        {num(n)}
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
      t("install.android")
    ) : (
      t("install.desktop")
    );

  const install = async () => {
    const outcome = await promptInstall();
    setPromptReady(canPromptInstall());
    if (outcome === "accepted") onInstalled?.("accepted");
  };

  return (
    <Sheet label={t("install.label")} onClose={onClose} className="!bg-[#1b1b1b]">
      <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15 md:hidden" />
      <div className="flex items-center gap-3">
        <Mascot size={72} state="idle" mood="happy" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold">{t("install.title")}</h2>
          <p className="text-xs leading-5 text-white/50">{t("install.sub")}</p>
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
              {t("install.ios1")}
              <Share size={16} className="mx-1 inline-block align-text-bottom text-[#f8a01c]" />
            </Step>
            <Step n={2}>
              {t("install.ios2a")}
              <span className="mx-1 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 text-white">
                <PlusSquare size={14} /> <bdi dir="ltr">Add to Home Screen</bdi>
              </span>
              {t("install.ios2b")}
            </Step>
            <Step n={3}>{t("install.ios3")}</Step>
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
                {t("install.install")}
              </button>
            )}
            <ol className="space-y-4">
              <Step n={1}>
                {t("install.android1")}
                <EllipsisVertical size={16} className="mx-1 inline-block align-text-bottom text-[#f8a01c]" />
              </Step>
              <Step n={2}>
                <span dir="auto">{t("install.android2")}</span>
              </Step>
              <Step n={3}>{t("install.android3")}</Step>
            </ol>
            {!promptReady && (
              <p className="mt-3 text-[11px] leading-5 text-white/40">{t("install.androidNote")}</p>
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
                {t("install.install")}
              </button>
            ) : (
              <ol className="space-y-4">
                <Step n={1}>
                  <span dir="auto">{t("install.desktop1")}</span>
                </Step>
                <Step n={2}>
                  <span dir="auto">{t("install.desktop2")}</span>
                </Step>
                <Step n={3}>{t("install.desktop3")}</Step>
              </ol>
            )}
            {promptReady && (
              <p className="text-[11px] leading-5 text-white/40">
                <span dir="auto">{t("install.desktopOr")}</span>
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-2">
        <button onClick={onClose} className="w-full rounded-full bg-[#f8a01c] py-3 font-bold text-black active:scale-95">
          {t("install.notNow")}
        </button>
        <div className="flex items-center justify-center gap-2">
          <button onClick={onNever} className="rounded-full px-4 py-2 text-xs text-white/50 hover:text-white">
            {t("install.never")}
          </button>
          {mode === "auto" && (
            <span className="text-[11px] text-white/25">{t("install.laterFromSettings")}</span>
          )}
        </div>
      </div>
    </Sheet>
  );
}
