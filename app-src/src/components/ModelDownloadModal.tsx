import { useRef } from "react";
import { Download, LoaderCircle, Upload, X } from "lucide-react";
import Mascot from "./Mascot";
import Portal from "./Portal";
import { fa, formatMB } from "../lib/format";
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
  const busy = !!dl && BUSY.includes(dl.phase);
  const done = dl?.phase === "done";
  const error = dl?.phase === "error" ? dl.error || "دانلود ناموفق بود" : "";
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
      aria-label="دانلود بستهٔ صوتی اولیه"
    >
      <div className="pop scroll-y relative max-h-full w-full max-w-sm rounded-[28px] border border-white/10 bg-[#171717] p-6 text-center shadow-2xl">
        <button
          onClick={onClose}
          aria-label="بستن"
          className="btn-round absolute end-3 top-3 size-9! bg-white/10 text-white/70"
        >
          <X size={18} />
        </button>

        <div className="flex justify-center">
          <Mascot size={104} state={mascotState} mood={done || (busy && !loading) ? "happy" : "neutral"} />
        </div>

        <h2 className="mt-2 text-base font-extrabold leading-7">
          دانلود بستهٔ صوتی اولیه · {formatMB(pack.size)}
        </h2>
        <p className="mt-1 text-xs leading-6 text-white/50" aria-live="polite">
          {error
            ? "دانلود انجام نشد"
            : done
              ? "آماده شد!"
              : busy
                ? progressLabel(dl)
                : "برای شروع ضبط، اول بستهٔ صوتی را دانلود کن"}
        </p>

        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div
              className="h-full rounded-full bg-[#f8a01c] transition-[width] duration-200"
              style={{ width: `${busy || done ? percent : 0}%` }}
            />
          </div>
          <div className="mt-1.5 text-left text-[11px] text-white/40" dir="ltr">
            {busy || done ? `${fa(percent)}٪` : ""}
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
          {busy ? (loading ? "آماده‌سازی…" : "در حال دانلود…") : error ? "تلاش دوباره" : "دانلود"}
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
              وارد کردن فایل
            </button>
            <p className="mt-2 text-[11px] leading-5 text-white/40">
              فایل «<bdi dir="ltr">.tzf.gz</bdi>» یا «<bdi dir="ltr">.tzf</bdi>» مدل را از حافظهٔ دستگاه انتخاب کن.
              این گزینه از تنظیمات هم همیشه در دسترس است.
            </p>
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
