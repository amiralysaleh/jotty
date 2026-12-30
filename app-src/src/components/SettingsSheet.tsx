import { useEffect, useRef, useState } from "react";
import {
  Bell,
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
import Sheet from "./Sheet";
import { fa, formatBytes, formatMB } from "../lib/format";
import {
  getNotifyPermission,
  getNotifiedKeys,
  isIOSBrowserNotInstalled,
  notifyPermissionLabel,
  requestNotifyPermission,
  sendTestNotification,
  type NotifyPermission,
} from "../lib/notify";
import {
  getPushStatus,
  remindersFromNotes,
  sendTestPush,
  subscribeBackgroundPush,
  syncReminders,
  unsubscribeBackgroundPush,
  type PushStatusSnapshot,
} from "../lib/push";
import { allPacks, langLabel, progressLabel, type ModelPack } from "../lib/tinyasr";
import { APP_VERSION_FA } from "../lib/version";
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
  const [perm, setPerm] = useState<NotifyPermission>(() => getNotifyPermission());
  const [push, setPush] = useState<PushStatusSnapshot | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [online, setOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine !== false : true));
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

  const refreshPush = () => {
    void getPushStatus()
      .then((snap) => setPush(snap))
      .catch(() => {
        /* ignore */
      });
  };

  useEffect(() => {
    const refreshPerm = () => {
      setPerm(getNotifyPermission());
      refreshPush();
    };
    refreshPerm();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    document.addEventListener("visibilitychange", refreshPerm);
    window.addEventListener("focus", refreshPerm);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", refreshPerm);
      window.removeEventListener("focus", refreshPerm);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const toggleNotifications = async (v: boolean) => {
    if (pushBusy) return;
    if (!v) {
      onPatchSettings({ notificationsEnabled: false });
      setPushBusy(true);
      await unsubscribeBackgroundPush();
      setPushBusy(false);
      refreshPush();
      toast("اعلان‌ها خاموش شد");
      return;
    }
    onPatchSettings({ notificationsEnabled: true });
    setPushBusy(true);
    const res = await subscribeBackgroundPush();
    if (res.ok) {
      await syncReminders(remindersFromNotes(state.notes, getNotifiedKeys()), true);
      toast("اعلان پس‌زمینه فعال شد");
    } else if (res.reason === "ios_needs_install") {
      toast("برای اعلان پس‌زمینه، Jotty را از آیکون صفحهٔ اصلی باز کن");
    } else if (res.reason === "permission_denied") {
      toast("مرورگر اجازهٔ اعلان نداد؛ از تنظیمات مرورگر مجازش کن");
    } else if (res.reason === "permission_default") {
      toast("برای اعلان پس‌زمینه اجازهٔ اعلان لازم است");
    } else if (res.reason === "offline") {
      toast("نیاز به اینترنت برای فعال‌سازی اعلان پس‌زمینه");
    } else if (res.reason === "unsupported" || res.reason === "subscribe_failed") {
      toast("این مرورگر اعلان پس‌زمینه را پشتیبانی نمی‌کند؛ اعلان داخل برنامه فعال است");
    } else {
      toast("اعلان پس‌زمینه فعال نشد؛ اعلان داخل برنامه فعال است");
    }
    setPushBusy(false);
    setPerm(getNotifyPermission());
    refreshPush();
  };

  const testNotification = async () => {
    if (pushBusy) return;
    let p = getNotifyPermission();
    if (p === "default") {
      p = await requestNotifyPermission();
      setPerm(p);
    }
    if (p === "unsupported") {
      toast("این مرورگر اعلان سیستم را پشتیبانی نمی‌کند");
      return;
    }
    if (p === "denied") {
      toast("اعلان در مرورگر مسدود است؛ از تنظیمات مرورگر اجازه بده");
      return;
    }
    setPushBusy(true);
    // اگر اشتراک پس‌زمینه فعال است، یک پوش واقعی از Worker بفرست (حتی با بستن برنامه می‌رسد)
    if (push?.subscribed) {
      const res = await sendTestPush();
      if (res.ok) {
        setPushBusy(false);
        refreshPush();
        toast("اعلان آزمایشی پس‌زمینه فرستاده شد");
        return;
      }
      if (res.reason === "gone") refreshPush();
      // آفلاین یا نبود اشتراک ⇒ ادامه به اعلان محلی
    }
    const ok = await sendTestNotification();
    setPushBusy(false);
    setPerm(getNotifyPermission());
    toast(ok ? "اعلان تست ارسال شد" : "ارسال اعلان ممکن نشد");
  };

  const pushStatus = (() => {
    if (!settings.notificationsEnabled) {
      return { key: "disabled", label: "غیرفعال", tone: "muted" as const };
    }
    if (!push) return { key: "checking", label: "در حال بررسی…", tone: "muted" as const };
    if (push.iosNeedsInstall) {
      return { key: "ios-needs-install", label: "نیاز به نصب روی صفحهٔ اصلی (iOS)", tone: "warn" as const };
    }
    if (!push.supported) return { key: "unsupported", label: "پشتیبانی‌نشده", tone: "muted" as const };
    if (push.permission === "denied") {
      return { key: "denied", label: "مجوز مرورگر مسدود است", tone: "bad" as const };
    }
    if (push.subscribed) {
      return online
        ? { key: "subscribed", label: "اعلان پس‌زمینه فعال است", tone: "good" as const }
        : { key: "needs-internet", label: "نیاز به اینترنت برای همگام‌سازی", tone: "warn" as const };
    }
    if (push.permission !== "granted") {
      return { key: "needs-permission", label: "نیاز به مجوز اعلان", tone: "warn" as const };
    }
    if (!online) return { key: "needs-internet", label: "نیاز به اینترنت برای همگام‌سازی", tone: "warn" as const };
    return { key: "not-connected", label: "هنوز متصل نشده", tone: "warn" as const };
  })();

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

      <div className="px-6" style={{ paddingBottom: "calc(var(--sab) + 2rem)" }}>
        {/* ---------------- زبان‌ها و مدل‌ها ---------------- */}
        <section className="rounded-3xl border border-white/10 bg-[#171717] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
              <Download size={14} />
              زبان‌ها و مدل‌ها
            </h3>
            <span className="text-[11px] text-white/35">
              {fa(cachedCount)} از {fa(packs.length)} مدل دانلود‌شده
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
                            دانلود‌شده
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
              <span>
                وارد کردن فایل مدل (<bdi dir="ltr">.tzf.gz</bdi> یا <bdi dir="ltr">.tzf</bdi>)
              </span>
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

          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm">دقت بازبینی نهایی</div>
              <span className="text-[11px] text-white/35">بعد از توقف ضبط</span>
            </div>
            <div
              role="group"
              aria-label="دقت بازبینی نهایی"
              data-refine-quality-group
              className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-black/50 p-1 text-xs"
            >
              <button
                type="button"
                data-refine-quality="standard"
                aria-pressed={settings.refineQuality === "standard"}
                onClick={() => onPatchSettings({ refineQuality: "standard" })}
                className={`rounded-full py-2 font-bold transition ${
                  settings.refineQuality === "standard" ? "bg-white text-black" : "text-white/55"
                }`}
              >
                استاندارد
              </button>
              <button
                type="button"
                data-refine-quality="accurate"
                aria-pressed={settings.refineQuality !== "standard"}
                onClick={() => onPatchSettings({ refineQuality: "accurate" })}
                className={`rounded-full py-2 font-bold transition ${
                  settings.refineQuality !== "standard" ? "bg-white text-black" : "text-white/55"
                }`}
              >
                دقیق (پیش‌فرض)
              </button>
            </div>
            <div className="mt-2 text-[11px] leading-5 text-white/40">
              {settings.refineQuality === "standard"
                ? "سریع‌تر — مناسب گوشی‌های قدیمی‌تر"
                : "دقیق‌تر و کمی کندتر — متن یک بار دیگر با دقت بیشتری ویرایش می‌شود"}
            </div>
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
                فایل صوتی هر یادداشت (<bdi dir="ltr">WAV</bdi>) کنار متنش ذخیره می‌شود — پیش‌فرض خاموش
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
              <span>رونویسی فایل صوتی (<bdi dir="ltr">mp3, m4a, wav, ogg…</bdi>)</span>
            </button>
          </div>
        </section>

        {/* ---------------- اعلان‌ها ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4" data-section="notifications">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
            <Bell size={14} />
            اعلان‌ها و پوش نوتیفیکیشن
          </h3>

          <div className="mt-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm">اعلان‌ها و پوش نوتیفیکیشن</div>
              <div className="text-[11px] leading-5 text-white/40">
                اعلان داخل برنامه + پوش واقعی پس‌زمینه (حتی وقتی Jotty بسته است؛ نیازمند اینترنت)
              </div>
            </div>
            <Toggle
              checked={settings.notificationsEnabled}
              onChange={(v) => void toggleNotifications(v)}
              label="اعلان‌ها و پوش نوتیفیکیشن"
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">وضعیت مجوز مرورگر</div>
              <div className="text-[11px] text-white/40">
                مجوز واقعی اعلان سیستم در این مرورگر
              </div>
            </div>
            <span
              data-permission={perm}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                perm === "granted"
                  ? "bg-[#B5E37A]/15 text-[#B5E37A]"
                  : perm === "denied"
                    ? "bg-[#e5484d]/15 text-[#ff8a8f]"
                    : "bg-white/10 text-white/60"
              }`}
            >
              {notifyPermissionLabel(perm)}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">اعلان پس‌زمینه</div>
              <div className="text-[11px] leading-5 text-white/40">
                ارسال یادآور از سرور حتی وقتی Jotty بسته است
              </div>
            </div>
            <span
              data-push-status={pushStatus.key}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                pushStatus.tone === "good"
                  ? "bg-[#B5E37A]/15 text-[#B5E37A]"
                  : pushStatus.tone === "bad"
                    ? "bg-[#e5484d]/15 text-[#ff8a8f]"
                    : pushStatus.tone === "warn"
                      ? "bg-[#f8a01c]/15 text-[#ffd79a]"
                      : "bg-white/10 text-white/60"
              }`}
            >
              {pushStatus.label}
            </span>
          </div>

          {isIOSBrowserNotInstalled() && (
            <p className="mt-3 rounded-2xl bg-[#f8a01c]/10 px-3 py-2.5 text-[11px] leading-5 text-[#ffd79a]">
              در <bdi dir="ltr">iPhone</bdi>، وب‌پوش و اعلان سیستم فقط وقتی <bdi dir="ltr">Jotty</bdi> روی صفحهٔ اصلی نصب شده باشد
              (<bdi dir="ltr">Add to Home Screen</bdi>) کار می‌کند؛ در حالت مرورگر سافاری این اعلان‌ها نمی‌رسند.
            </p>
          )}

          <button
            type="button"
            onClick={() => void testNotification()}
            aria-label="ارسال اعلان تست"
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#f8a01c] py-2.5 text-sm font-bold text-black active:scale-[0.98]"
          >
            <BellRing size={17} />
            ارسال اعلان تست
          </button>

          <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3 text-[11px] leading-5 text-white/40">
            <p>
              وقتی اعلان‌ها روشن باشد، یادآورهای در انتظار با یک سرور رایگان (<bdi dir="ltr">Cloudflare Worker</bdi>) همگام
              می‌شوند تا حتی وقتی Jotty کاملاً بسته است، اعلانشان برسد. فقط زمان یادآور و متن کوتاه آن به سرور می‌رود و
              هیچ یادداشتی ذخیره نمی‌شود.
            </p>
            <p>
              روی <bdi dir="ltr">iPhone</bdi> برای اعلان پس‌زمینه، <bdi dir="ltr">Jotty</bdi> باید از آیکون صفحهٔ اصلی باز شود و
              اینترنت روشن باشد. خروجی تقویم (<bdi dir="ltr">.ics</bdi>) پایین هر یادآور هم همچنان بدون اینترنت کار می‌کند.
            </p>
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
            {fa(cachedCount)} مدل دانلود‌شده · {fa(audioCount)} فایل صوتی ذخیره‌شده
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
                حذف فایل‌های صوتی (<bdi>{fa(audioCount)}</bdi>)
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
            <button
              onClick={onExportJson}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Download size={14} />
              <span>
                خروجی <bdi dir="ltr">JSON</bdi>
              </span>
            </button>
            <button
              onClick={() => backupFileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Upload size={14} />
              <span>
                ورود <bdi dir="ltr">JSON</bdi>
              </span>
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
              <span>
                خروجی همهٔ یادداشت‌ها (<bdi dir="ltr">.md</bdi>)
              </span>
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
          <span>
            <bdi dir="ltr">Jotty</bdi> نسخهٔ {APP_VERSION_FA} — همه‌چیز روی دستگاه خودت می‌ماند
          </span>
        </p>
      </div>
    </Sheet>
  );
}
