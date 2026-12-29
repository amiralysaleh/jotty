import { useEffect, useRef, useState } from "react";
import {
  BellRing,
  Download,
  FileAudio,
  FileText,
  HardDrive,
  Info,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Mascot from "./Mascot";
import Sheet from "./Sheet";
import { fa, formatBytes, formatMB } from "../lib/format";
import { allPacks, langLabel, progressLabel, type ModelPack } from "../lib/tinyasr";
import type { AppSettings, AppState, DownloadState } from "../lib/types";

interface Props {
  state: AppState;
  cached: Set<string>;
  downloads: Record<string, DownloadState>;
  audioCount: number;
  onClose: () => void;
  onPatchSettings: (p: Partial<AppSettings>) => void;
  onDownload: (packId: string) => void;
  onDelete: (packId: string) => void;
  onActivate: (packId: string) => void;
  onImportModel: (file: File) => void;
  onTranscribeAudio: (file: File) => void;
  onOpenInstall: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onExportMd: () => void;
  onClearAudio: () => void;
  toast: (text: string) => void;
}

const BUSY = ["connecting", "downloading", "verifying", "reading", "storing", "loading"];

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "bg-[#f8a01c]" : "bg-white/15"}`}
    >
      <span
        className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${checked ? "start-1" : "start-6"}`}
      />
    </button>
  );
}

const MASCOT_STATES = [
  ["idle", "آماده"],
  ["working", "در حال شنیدن"],
  ["thinking", "در حال فکر"],
  ["waiting", "مکث"],
  ["blocked", "مشکل"],
  ["done", "انجام شد"],
] as const;

export default function SettingsSheet(props: Props) {
  const {
    state,
    cached,
    downloads,
    audioCount,
    onClose,
    onPatchSettings,
    onDownload,
    onDelete,
    onActivate,
    onImportModel,
    onTranscribeAudio,
    onOpenInstall,
    onExportJson,
    onImportJson,
    onExportMd,
    onClearAudio,
    toast,
  } = props;

  const [showAll, setShowAll] = useState(false);
  const [happy, setHappy] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const modelFileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const { settings } = state;
  const activePack: ModelPack | undefined = allPacks().find((p) => p.id === settings.activeModel) || allPacks()[0];
  const activeLang = activePack ? settings.langByPack[activePack.id] || activePack.defaultLang : "";
  const packs = allPacks();
  const visible = showAll ? packs : packs.slice(0, 5);

  useEffect(() => {
    (async () => {
      try {
        if (navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          setStorage({ usage: est.usage || 0, quota: est.quota || 0 });
        }
        if (navigator.storage?.persisted) setPersisted(await navigator.storage.persisted());
      } catch {
        /* ignore */
      }
    })();
  }, [cached, audioCount]);

  const askPersist = async () => {
    try {
      const ok = navigator.storage?.persist ? await navigator.storage.persist() : false;
      setPersisted(ok);
      toast(ok ? "حافظهٔ پایدار فعال شد" : "مرورگر اجازهٔ حافظهٔ پایدار نداد");
    } catch {
      toast("درخواست حافظهٔ پایدار ممکن نشد");
    }
  };

  const cachedCount = packs.filter((p) => cached.has(p.gzName)).length;

  return (
    <Sheet label="تنظیمات" onClose={onClose} className="!p-0">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-[#1b1b1b]/95 px-6 pb-3 pt-5 backdrop-blur">
        <h2 className="text-lg font-extrabold">تنظیمات</h2>
        <button onClick={onClose} aria-label="بستن تنظیمات" className="btn-round bg-white/10">
          <X size={20} />
        </button>
      </div>

      <div className="px-6 pb-8">
        {/* ---------------- زبان‌ها و مدل‌ها ---------------- */}
        <section className="rounded-3xl border border-white/10 bg-[#171717] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
              <Download size={14} />
              زبان‌ها و مدل‌ها
            </h3>
            <span className="text-[11px] text-white/35">
              {fa(cachedCount)} از {fa(packs.length)} مدل دانلودشده
            </span>
          </div>

          <ul className="mt-2 divide-y divide-white/[0.07]">
            {visible.map((pack) => {
              const dl = downloads[pack.id];
              const busy = !!dl && BUSY.includes(dl.phase);
              const isActive = pack.id === settings.activeModel;
              const isCached = cached.has(pack.gzName);
              const percent = Math.round((dl?.percent || 0) * 100);
              return (
                <li key={pack.id} className="py-3">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold">{pack.title}</span>
                        {pack.recommended && (
                          <span className="rounded-full bg-[#f8a01c]/20 px-2 py-0.5 text-[10px] text-[#f8a01c]">
                            پیشنهادی
                          </span>
                        )}
                        {isActive && (
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-black">فعال</span>
                        )}
                        {isCached && !isActive && (
                          <span className="rounded-full bg-[#B5E37A]/15 px-2 py-0.5 text-[10px] text-[#B5E37A]">
                            دانلودشده
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-5 text-white/40">
                        {pack.short || pack.langs.map(langLabel).join("، ") || "زبان‌های مدل"} · {formatMB(pack.size)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!busy && !isCached && (
                        <button
                          onClick={() => onDownload(pack.id)}
                          className="rounded-full bg-[#f8a01c] px-3.5 py-1.5 text-xs font-bold text-black active:scale-95"
                        >
                          دانلود
                        </button>
                      )}
                      {!busy && isCached && !isActive && (
                        <button
                          onClick={() => onActivate(pack.id)}
                          className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white active:scale-95"
                        >
                          فعال کن
                        </button>
                      )}
                      {!busy && isCached && (
                        <button
                          onClick={() => onDelete(pack.id)}
                          aria-label={`حذف ${pack.title} از حافظه`}
                          className="btn-round size-9! bg-white/[0.06] text-white/50"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>

                  {dl && (busy || dl.phase === "error") && (
                    <div className="mt-2">
                      {busy && (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#f8a01c] transition-[width]"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="w-24 text-left text-[11px] text-white/50">{progressLabel(dl)}</span>
                        </div>
                      )}
                      {dl.phase === "error" && (
                        <p className="mt-1 text-[11px] leading-5 text-[#ffb76b]">{dl.error}</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {packs.length > 5 && (
            <button
              onClick={() => setShowAll(!showAll)}
              className="mt-2 w-full rounded-full bg-black/50 py-2 text-xs text-white/60 active:scale-[0.99]"
            >
              {showAll ? "نمایش کمتر" : `نمایش همهٔ ${fa(packs.length)} مدل زبان`}
            </button>
          )}

          <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3">
            <input
              ref={modelFileRef}
              type="file"
              accept=".gz,.tzf,application/gzip,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportModel(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => modelFileRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-black/50 py-2.5 text-xs text-white/70 active:scale-[0.99]"
            >
              <Upload size={15} />
              وارد کردن فایل مدل (.tzf.gz یا .tzf)
            </button>
          </div>
        </section>

        {/* ---------------- ضبط و زبان ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4">
          <h3 className="text-xs font-bold text-white/50">ضبط و زبان</h3>

          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm">زبان تشخیص</div>
              <div className="text-[11px] text-white/40">برای مدل‌های چندزبانه (مثل فارسی + انگلیسی)</div>
            </div>
            {activePack && activePack.langs.length > 1 ? (
              <select
                aria-label="زبان تشخیص"
                value={activeLang}
                onChange={(e) =>
                  activePack &&
                  onPatchSettings({ langByPack: { ...settings.langByPack, [activePack.id]: e.target.value } })
                }
                className="rounded-xl bg-black px-3 py-2 text-sm text-white outline-none"
              >
                {activePack.langs.map((code) => (
                  <option key={code} value={code}>
                    {langLabel(code)}
                  </option>
                ))}
              </select>
            ) : (
              <span className="shrink-0 rounded-xl bg-black px-3 py-2 text-xs text-white/50">
                {activePack ? activePack.langs.map(langLabel).join("، ") || "—" : "—"}
              </span>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">فرمان‌های صوتی</div>
              <div className="text-[11px] leading-5 text-white/40">
                «نقطه» ← . ، «ویرگول» ← ، ، «علامت سوال» ← ؟ ، «خط بعد» ← ↵
              </div>
            </div>
            <Toggle
              checked={settings.commands}
              onChange={(v) => onPatchSettings({ commands: v })}
              label="فرمان‌های صوتی"
            />
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">ذخیرهٔ صدای ضبط</div>
              <div className="text-[11px] leading-5 text-white/40">
                فایل صوتی هر یادداشت (WAV) کنار متنش ذخیره می‌شود — پیش‌فرض خاموش
              </div>
            </div>
            <Toggle
              checked={settings.saveAudio}
              onChange={(v) => onPatchSettings({ saveAudio: v })}
              label="ذخیرهٔ صدای ضبط"
            />
          </div>

          <div className="mt-4 border-t border-white/10 pt-3">
            <input
              ref={audioFileRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onTranscribeAudio(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => audioFileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-black/50 py-2.5 text-xs text-white/70 active:scale-[0.99]"
            >
              <FileAudio size={16} />
              رونویسی فایل صوتی (mp3، m4a، wav، ogg…)
            </button>
          </div>
        </section>

        {/* ---------------- مسکات ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white/50">مسکات</h3>
            <div className="flex items-center gap-2 text-xs text-white/60">
              حال
              <button
                onClick={() => setHappy(!happy)}
                aria-pressed={happy}
                className={`rounded-full px-3 py-1 text-xs ${happy ? "bg-[#f8a01c] text-black" : "bg-black text-white/60"}`}
              >
                خوشحال
              </button>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {MASCOT_STATES.map(([st, label]) => (
              <div key={st} className="flex flex-col items-center rounded-2xl bg-black py-2">
                <Mascot size={64} state={st} mood={happy ? "happy" : "neutral"} />
                <span className="text-[11px] text-white/50">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- حافظه و پشتیبان ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
            <HardDrive size={14} />
            حافظه و پشتیبان
          </h3>

          <div className="mt-3 flex items-center justify-between text-xs text-white/60">
            <span>فضای استفاده‌شدهٔ برنامه</span>
            <span dir="ltr" className="text-white/80">
              {storage ? `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}` : "…"}
            </span>
          </div>
          <div className="mt-1 text-[11px] leading-5 text-white/40">
            {fa(cachedCount)} مدل دانلودشده · {fa(audioCount)} فایل صوتی ذخیره‌شده
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {persisted === false && (
              <button
                onClick={askPersist}
                className="rounded-full bg-black/50 px-3 py-2 text-[11px] text-white/70 active:scale-95"
              >
                درخواست حافظهٔ پایدار
              </button>
            )}
            {audioCount > 0 && (
              <button
                onClick={onClearAudio}
                className="rounded-full bg-black/50 px-3 py-2 text-[11px] text-white/70 active:scale-95"
              >
                حذف فایل‌های صوتی ({fa(audioCount)})
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
            <button
              onClick={onExportJson}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Download size={14} />
              خروجی JSON
            </button>
            <button
              onClick={() => backupFileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Upload size={14} />
              ورود JSON
            </button>
            <input
              ref={backupFileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportJson(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={onExportMd}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <FileText size={14} />
              خروجی همهٔ یادداشت‌ها (.md)
            </button>
          </div>
        </section>

        {/* ---------------- راهنمای نصب ---------------- */}
        <button
          onClick={onOpenInstall}
          className="mt-4 flex w-full items-center justify-between rounded-3xl border border-white/10 bg-[#171717] p-4 text-right active:scale-[0.99]"
        >
          <span className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#f8a01c]/15 text-[#f8a01c]">
              <Smartphone size={20} />
            </span>
            <span>
              <span className="block text-sm font-bold">راهنمای نصب</span>
              <span className="block text-[11px] text-white/40">نصب Jotty روی گوشی یا کامپیوتر</span>
            </span>
          </span>
          <BellRing size={16} className="text-white/25" />
        </button>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-white/30">
          <Info size={12} />
          Jotty نسخهٔ ۲٫۰٫۰ — همه‌چیز روی دستگاه خودت می‌ماند
        </p>
      </div>
    </Sheet>
  );
}
