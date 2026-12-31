import { useEffect, useRef } from "react";
import { Download, LoaderCircle, Upload, X } from "lucide-react";
import Mascot from "./Mascot";
import Portal from "./Portal";
import { formatMB, num } from "../lib/format";
import { t } from "../lib/i18n";
import { progressLabel, type ModelPack } from "../lib/tinyasr";
import type { DownloadState } from "../lib/types";

interface Props {
  pack: ModelPack;
  dl?: DownloadState;
  onStart: () => void;
  onClose: () => void;
  onImport: (file: File) => void;
}

const BUSY = ["connecting", "downloading", "verifying", "reading", "storing", "loading"];

export default function ModelDownloadModal({ pack, dl, onStart, onClose, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const busy = !!dl && BUSY.includes(dl.phase);
  const done = dl?.phase === "done";
  const error = dl?.phase === "error" ? dl.error || t("mdl.failedDefault") : "";
  const percent = Math.max(0, Math.min(100, Math.round((dl?.percent || 0) * 100)));
  const loading = dl?.phase === "loading";
  const mascotState = error ? "blocked" : done ? "done" : busy ? (loading ? "thinking" : "working") : "idle";

  return (
    <Portal>
    <div
      className="pointer-events-auto absolute inset-0 z-[95] flex items-center justify-center bg-black/85 p-5 backdrop-blur-[2px]"
      style={{ paddingTop: "calc(var(--sat) + 20px)", paddingBottom: "calc(var(--sab) + 20px)" }}
      role="dialog"
      aria-modal="true"
      aria-label={t("mdl.aria")}
    >
      <div className="pop scroll-y relative max-h-full w-full max-w-sm rounded-[28px] border border-white/10 bg-[#171717] p-6 text-center shadow-2xl">
        <button
          onClick={onClose}
          aria-label={t("mdl.close")}
          className="btn-round absolute end-3 top-3 size-9! bg-white/10 text-white/70"
        >
          <X size={18} />
        </button>

        <div className="flex justify-center">
          <Mascot size={104} state={mascotState} mood={done || (busy && !loading) ? "happy" : "neutral"} />
        </div>

        <h2 className="mt-2 text-base font-extrabold leading-7">
          {t("mdl.title", { size: formatMB(pack.size) })}
        </h2>
        <p className="mt-1 text-xs leading-6 text-white/50" aria-live="polite">
          {error
            ? t("mdl.errorTitle")
            : done
              ? t("mdl.done")
              : busy
                ? progressLabel(dl)
                : t("mdl.hint")}
        </p>

        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div
              className="h-full rounded-full bg-[#f8a01c] transition-[width] duration-200"
              style={{ width: `${busy || done ? percent : 0}%` }}
            />
          </div>
          <div className="mt-1.5 text-start text-[11px] text-white/40" dir="ltr">
            {busy || done ? t("mdl.percent", { n: num(percent) }) : ""}
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-3 rounded-2xl bg-[#f8a01c]/15 p-3 text-[12px] leading-6 text-[#ffd79a]">
            {error}
          </div>
        )}

        <button
          onClick={onStart}
          disabled={busy || done}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#f8a01c] py-3.5 font-bold text-black transition active:scale-95 disabled:opacity-60"
        >
          {busy ? <LoaderCircle size={20} className="animate-spin" /> : <Download size={20} />}
          {busy ? (loading ? t("mdl.preparing") : t("mdl.downloading")) : error ? t("mdl.retry") : t("mdl.download")}
        </button>

        {error && (
          <div className="mt-2">
            <input
              ref={fileRef}
              type="file"
              accept=".gz,.tzf,application/gzip,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-3 text-sm font-bold text-white active:scale-95"
            >
              <Upload size={18} />
              {t("mdl.import")}
            </button>
            <p className="mt-2 text-[11px] leading-5 text-white/40">{t("mdl.importHint")}</p>
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
