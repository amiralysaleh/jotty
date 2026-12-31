import { useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Download,
  FileAudio,
  FileText,
  HardDrive,
  Info,
  Languages,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Sheet from "./Sheet";
import { setAnalyticsEnabled, trackEvent } from "../lib/analytics";
import { formatBytes, formatMB, num } from "../lib/format";
import { t, useI18n } from "../lib/i18n";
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
import { allPacks, langLabel, packDisplayShort, packDisplayTitle, progressLabel, type ModelPack } from "../lib/tinyasr";
import { APP_VERSION, APP_VERSION_FA } from "../lib/version";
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

  const { lang, setLang } = useI18n();
  const sep = lang === "fa" ? "، " : ", ";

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

  const changeAppLanguage = (next: "fa" | "en") => {
    if (next === lang) return;
    setLang(next, { markChosen: true });
    trackEvent("lang_switched", { lang: next });
    // پیام به زبان تازه (t پس از setLang زبان جاری را خوانده است)
    toast(t("settings.langChanged"));
  };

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
      trackEvent("push_disabled");
      setPushBusy(false);
      refreshPush();
      toast(t("settings.toastNotifOff"));
      return;
    }
    onPatchSettings({ notificationsEnabled: true });
    setPushBusy(true);
    const res = await subscribeBackgroundPush();
    if (res.ok) {
      trackEvent("push_enabled");
      await syncReminders(remindersFromNotes(state.notes, getNotifiedKeys()), true);
      toast(t("settings.toastBgOn"));
    } else if (res.reason === "ios_needs_install") {
      toast(t("settings.toastIosInstall"));
    } else if (res.reason === "permission_denied") {
      toast(t("settings.toastPermDenied"));
    } else if (res.reason === "permission_default") {
      toast(t("settings.toastPermDefault"));
    } else if (res.reason === "offline") {
      toast(t("settings.toastOffline"));
    } else if (res.reason === "unsupported" || res.reason === "subscribe_failed") {
      toast(t("settings.toastUnsupportedSub"));
    } else {
      toast(t("settings.toastBgFail"));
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
      toast(t("settings.toastNotifUnsupported"));
      return;
    }
    if (p === "denied") {
      toast(t("settings.toastNotifBlocked"));
      return;
    }
    setPushBusy(true);
    // اگر اشتراک پس‌زمینه فعال است، یک پوش واقعی از Worker بفرست (حتی با بستن برنامه می‌رسد)
    if (push?.subscribed) {
      const res = await sendTestPush();
      if (res.ok) {
        setPushBusy(false);
        refreshPush();
        toast(t("settings.toastTestPush"));
        return;
      }
      if (res.reason === "gone") refreshPush();
      // آفلاین یا نبود اشتراک ⇒ ادامه به اعلان محلی
    }
    const ok = await sendTestNotification();
    setPushBusy(false);
    setPerm(getNotifyPermission());
    toast(ok ? t("settings.toastTestSent") : t("settings.toastTestFailed"));
  };

  const pushStatus = (() => {
    if (!settings.notificationsEnabled) {
      return { key: "disabled", label: t("push.disabled"), tone: "muted" as const };
    }
    if (!push) return { key: "checking", label: t("push.checking"), tone: "muted" as const };
    if (push.iosNeedsInstall) {
      return { key: "ios-needs-install", label: t("push.iosNeedsInstall"), tone: "warn" as const };
    }
    if (!push.supported) return { key: "unsupported", label: t("push.unsupported"), tone: "muted" as const };
    if (push.permission === "denied") {
      return { key: "denied", label: t("push.denied"), tone: "bad" as const };
    }
    if (push.subscribed) {
      return online
        ? { key: "subscribed", label: t("push.subscribed"), tone: "good" as const }
        : { key: "needs-internet", label: t("push.needsInternet"), tone: "warn" as const };
    }
    if (push.permission !== "granted") {
      return { key: "needs-permission", label: t("push.needsPermission"), tone: "warn" as const };
    }
    if (!online) return { key: "needs-internet", label: t("push.needsInternet"), tone: "warn" as const };
    return { key: "not-connected", label: t("push.notConnected"), tone: "warn" as const };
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
      toast(ok ? t("settings.toastPersistOn") : t("settings.toastPersistDenied"));
    } catch {
      toast(t("settings.toastPersistError"));
    }
  };

  const cachedCount = packs.filter((p) => cached.has(p.gzName)).length;

  return (
    <Sheet label={t("settings.title")} onClose={onClose} className="!p-0" size="xl">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-[#1b1b1b]/95 px-6 pb-3 pt-5 backdrop-blur">
        <h2 className="text-lg font-extrabold">{t("settings.title")}</h2>
        <button onClick={onClose} aria-label={t("settings.closeAria")} className="btn-round bg-white/10">
          <X size={20} />
        </button>
      </div>

      <div className="px-6" style={{ paddingBottom: "calc(var(--sab) + 2rem)" }}>
        {/* ---------------- زبان برنامه ---------------- */}
        <section className="mb-4 rounded-3xl border border-white/10 bg-[#171717] p-4" data-section="language">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-sm font-bold">
              <Languages size={16} className="shrink-0 text-[#f8a01c]" />
              <span className="truncate">{t("settings.appLanguage")}</span>
            </div>
            <div
              role="group"
              aria-label={t("settings.appLanguage")}
              data-app-language-group
              className="grid shrink-0 grid-cols-2 gap-1 rounded-full bg-black/50 p-1 text-xs"
            >
              <button
                type="button"
                data-lang-select="fa"
                aria-pressed={lang === "fa"}
                onClick={() => changeAppLanguage("fa")}
                className={`rounded-full px-4 py-2 font-bold transition ${
                  lang === "fa" ? "bg-white text-black" : "text-white/55"
                }`}
              >
                <span dir="rtl">فارسی</span>
              </button>
              <button
                type="button"
                data-lang-select="en"
                aria-pressed={lang === "en"}
                onClick={() => changeAppLanguage("en")}
                className={`rounded-full px-4 py-2 font-bold transition ${
                  lang === "en" ? "bg-white text-black" : "text-white/55"
                }`}
              >
                <span dir="ltr">English</span>
              </button>
            </div>
          </div>
        </section>

        {/* ---------------- زبان‌ها و مدل‌ها ---------------- */}
        <section className="rounded-3xl border border-white/10 bg-[#171717] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
              <Download size={14} />
              {t("settings.modelsHead")}
            </h3>
            <span className="text-[11px] text-white/35">
              {t("settings.modelsCount", { n: num(cachedCount), m: num(packs.length) })}
            </span>
          </div>

          <ul className="mt-2 divide-y divide-white/[0.07]">
            {visible.map((pack) => {
              const dl = downloads[pack.id];
              const busy = !!dl && BUSY.includes(dl.phase);
              const isActive = pack.id === settings.activeModel;
              const isCached = cached.has(pack.gzName);
              const percent = Math.round((dl?.percent || 0) * 100);
              const title = packDisplayTitle(pack);
              const short = packDisplayShort(pack);
              return (
                <li key={pack.id} className="py-3">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold">{title}</span>
                        {pack.recommended && (
                          <span className="rounded-full bg-[#f8a01c]/20 px-2 py-0.5 text-[10px] text-[#f8a01c]">
                            {t("settings.recommended")}
                          </span>
                        )}
                        {isActive && (
                          <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-black">
                            {t("settings.active")}
                          </span>
                        )}
                        {isCached && !isActive && (
                          <span className="rounded-full bg-[#B5E37A]/15 px-2 py-0.5 text-[10px] text-[#B5E37A]">
                            {t("settings.downloaded")}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-5 text-white/40">
                        {short || pack.langs.map((code) => langLabel(code)).join(sep) || t("settings.modelLangs")} ·{" "}
                        {formatMB(pack.size)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!busy && !isCached && (
                        <button
                          onClick={() => onDownload(pack.id)}
                          className="rounded-full bg-[#f8a01c] px-3.5 py-1.5 text-xs font-bold text-black active:scale-95"
                        >
                          {t("settings.download")}
                        </button>
                      )}
                      {!busy && isCached && !isActive && (
                        <button
                          onClick={() => onActivate(pack.id)}
                          className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-white active:scale-95"
                        >
                          {t("settings.activate")}
                        </button>
                      )}
                      {!busy && isCached && (
                        <button
                          onClick={() => onDelete(pack.id)}
                          aria-label={t("settings.deleteModelAria", { title })}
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
                          <span className="w-24 text-end text-[11px] text-white/50">{progressLabel(dl)}</span>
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
              {showAll ? t("settings.showLess") : t("settings.showAll", { n: num(packs.length) })}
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
              <span>{t("settings.importModel")}</span>
            </button>
          </div>
        </section>

        {/* ---------------- ضبط و زبان ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4">
          <h3 className="text-xs font-bold text-white/50">{t("settings.recordHead")}</h3>

          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.recogLang")}</div>
              <div className="text-[11px] text-white/40">{t("settings.recogDesc")}</div>
            </div>
            {activePack && activePack.langs.length > 1 ? (
              <select
                aria-label={t("settings.recogLang")}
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
                {activePack ? activePack.langs.map((code) => langLabel(code)).join(sep) || "—" : "—"}
              </span>
            )}
          </div>

          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm">{t("settings.refineQuality")}</div>
              <span className="text-[11px] text-white/35">{t("settings.refineAfter")}</span>
            </div>
            <div
              role="group"
              aria-label={t("settings.refineQuality")}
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
                {t("settings.standard")}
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
                {t("settings.accurate")}
              </button>
            </div>
            <div className="mt-2 text-[11px] leading-5 text-white/40">
              {settings.refineQuality === "standard" ? t("settings.standardDesc") : t("settings.accurateDesc")}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.commands")}</div>
              <div className="text-[11px] leading-5 text-white/40">{t("settings.commandsDesc")}</div>
            </div>
            <Toggle
              checked={settings.commands}
              onChange={(v) => onPatchSettings({ commands: v })}
              label={t("settings.commands")}
            />
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.saveAudio")}</div>
              <div className="text-[11px] leading-5 text-white/40">{t("settings.saveAudioDesc")}</div>
            </div>
            <Toggle
              checked={settings.saveAudio}
              onChange={(v) => onPatchSettings({ saveAudio: v })}
              label={t("settings.saveAudio")}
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
              <span>{t("settings.transcribeFile")}</span>
            </button>
          </div>
        </section>

        {/* ---------------- اعلان‌ها ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4" data-section="notifications">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
            <Bell size={14} />
            {t("settings.notifHead")}
          </h3>

          <div className="mt-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.notifEnable")}</div>
              <div className="text-[11px] leading-5 text-white/40">{t("settings.notifEnableDesc")}</div>
            </div>
            <Toggle
              checked={settings.notificationsEnabled}
              onChange={(v) => void toggleNotifications(v)}
              label={t("settings.notifEnable")}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.notifPermission")}</div>
              <div className="text-[11px] text-white/40">{t("settings.notifPermissionDesc")}</div>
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
              <div className="text-sm">{t("settings.notifBg")}</div>
              <div className="text-[11px] leading-5 text-white/40">{t("settings.notifBgDesc")}</div>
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
              {t("settings.notifIosHint")}
            </p>
          )}

          <button
            type="button"
            onClick={() => void testNotification()}
            aria-label={t("settings.notifTest")}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#f8a01c] py-2.5 text-sm font-bold text-black active:scale-[0.98]"
          >
            <BellRing size={17} />
            {t("settings.notifTest")}
          </button>

          <div className="mt-3 space-y-1.5 border-t border-white/10 pt-3 text-[11px] leading-5 text-white/40">
            <p>{t("settings.notifFoot1")}</p>
            <p>{t("settings.notifFoot2")}</p>
          </div>
        </section>

        {/* ---------------- حافظه و پشتیبان ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
            <HardDrive size={14} />
            {t("settings.storageHead")}
          </h3>

          <div className="mt-3 flex items-center justify-between text-xs text-white/60">
            <span>{t("settings.storageUsage")}</span>
            <span dir="ltr" className="text-white/80">
              {storage ? `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}` : "…"}
            </span>
          </div>
          <div className="mt-1 text-[11px] leading-5 text-white/40">
            {t("settings.storageSummary", { n: num(cachedCount), m: num(audioCount) })}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {persisted === false && (
              <button
                onClick={askPersist}
                className="rounded-full bg-black/50 px-3 py-2 text-[11px] text-white/70 active:scale-95"
              >
                {t("settings.requestPersist")}
              </button>
            )}
            {audioCount > 0 && (
              <button
                onClick={onClearAudio}
                className="rounded-full bg-black/50 px-3 py-2 text-[11px] text-white/70 active:scale-95"
              >
                {t("settings.clearAudio", { n: num(audioCount) })}
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
            <button
              onClick={onExportJson}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Download size={14} />
              <span>{t("settings.exportJson")}</span>
            </button>
            <button
              onClick={() => backupFileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-full bg-black/50 py-2.5 text-xs text-white/75 active:scale-[0.98]"
            >
              <Upload size={14} />
              <span>{t("settings.importJson")}</span>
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
              <span>{t("settings.exportMd")}</span>
            </button>
          </div>
        </section>

        {/* ---------------- حریم خصوصی ---------------- */}
        <section className="mt-4 rounded-3xl border border-white/10 bg-[#171717] p-4" data-section="privacy">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white/50">
            <ShieldCheck size={14} />
            {t("settings.privacyHead")}
          </h3>

          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm">{t("settings.analytics")}</div>
              <div className="text-[11px] leading-5 text-white/40">{t("settings.analyticsDesc")}</div>
            </div>
            <Toggle
              checked={settings.analyticsEnabled}
              onChange={(v) => {
                onPatchSettings({ analyticsEnabled: v });
                setAnalyticsEnabled(v);
                toast(v ? t("settings.toastAnalyticsOn") : t("settings.toastAnalyticsOff"));
              }}
              label={t("settings.analytics")}
            />
          </div>

          <p className="mt-3 border-t border-white/10 pt-3 text-[11px] leading-5 text-white/40">
            {t("settings.analyticsFoot")}
          </p>
        </section>

        {/* ---------------- راهنمای نصب ---------------- */}
        <button
          onClick={onOpenInstall}
          className="mt-4 flex w-full items-center justify-between rounded-3xl border border-white/10 bg-[#171717] p-4 text-start active:scale-[0.99]"
        >
          <span className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#f8a01c]/15 text-[#f8a01c]">
              <Smartphone size={20} />
            </span>
            <span>
              <span className="block text-sm font-bold">{t("settings.installGuide")}</span>
              <span className="block text-[11px] text-white/40">{t("settings.installGuideDesc")}</span>
            </span>
          </span>
          <BellRing size={16} className="text-white/25" />
        </button>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-white/30">
          <Info size={12} />
          <span>
            {t("settings.version", { version: lang === "fa" ? APP_VERSION_FA : APP_VERSION })}
          </span>
        </p>
      </div>
    </Sheet>
  );
}
