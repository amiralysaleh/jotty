import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing, X } from "lucide-react";
import Mascot from "./components/Mascot";
import Home from "./screens/Home";
import Editor from "./screens/Editor";
import Recorder from "./screens/Recorder";
import Todo from "./screens/Todo";
import Reminders from "./screens/Reminders";
import SettingsSheet from "./components/SettingsSheet";
import InstallGuide from "./components/InstallGuide";
import ModelDownloadModal from "./components/ModelDownloadModal";
import LanguageOnboarding, { type OnboardingNotifResult } from "./components/LanguageOnboarding";
import TabBar, { type Tab } from "./components/TabBar";
import Sidebar from "./components/Sidebar";
import { hasChosenLanguage, t, useI18n } from "./lib/i18n";
import {
  COLOR_CYCLE,
  autoTitle,
  guessCategory,
  join,
  lines,
  newNote,
  newTask,
  num,
  pastReminderError,
  reminderLabel,
} from "./lib/format";
import { decodeAudioFile, encodeWav } from "./lib/recorder";
import { applyCommands } from "./lib/punctuation";
import { wordsToText } from "./lib/dictation";
import { addNotifiedKey, getNotifiedKeys, requestNotifyPermission, showSystemNotification } from "./lib/notify";
import { remindersFromNotes, subscribeBackgroundPush, syncReminders } from "./lib/push";
import {
  initAnalytics,
  setAnalyticsEnabled,
  snapshotFromState,
  trackAppOpen,
  trackEvent,
  updateAnalytics,
} from "./lib/analytics";
import {
  deleteModel,
  downloadModel as downloadPackModel,
  engine,
  getModelInfo,
  getPack,
  importAnyModelFile,
  listCachedModelFiles,
  packDisplayTitle,
  refineBeamFor,
  registerCustomPack,
  type ModelPack,
} from "./lib/tinyasr";
import {
  buildBackup,
  buildMarkdown,
  clearAllAudio,
  deleteAudio,
  downloadBlob,
  flushSave,
  listAudioIds,
  loadState,
  parseBackup,
  putAudio,
  scheduleSave,
} from "./lib/store";
import { dismissInstallForever, installDismissedForever, isStandalone } from "./lib/install";
import type { AppSettings, AppState, DownloadState, Note, Task } from "./lib/types";

interface RecorderState {
  noteId?: string;
  appendingTo?: string;
  asTask?: boolean;
}

interface ModalState {
  packId: string;
  thenRecord: boolean;
  noteId?: string;
  thenTask?: boolean;
  token: number;
}

interface DueBanner {
  noteId: string;
  title: string;
  body: string;
  reminderAt: number;
}

export default function App() {
  // برای اطمینان از رندر دوبارهٔ کل اپ با تغییر زبان (Context)
  useI18n();

  // صفحهٔ انتخاب زبان فقط در اولین اجرای نسخهٔ نصب‌شده (standalone) و تا وقتی کاربر زبان را انتخاب نکرده
  const [langReady, setLangReady] = useState<boolean>(() => !(isStandalone() && !hasChosenLanguage()));

  const [state, setState] = useState<AppState | null>(null);
  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;
  const loadedRef = useRef(false);
  const [bootDone, setBootDone] = useState(false);

  const [cached, setCached] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const activeDownloads = useRef<Set<string>>(new Set());
  const [audioCount, setAudioCount] = useState(0);

  const [tab, setTab] = useState<Tab>("notes");
  const [openId, setOpenId] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [recorder, setRecorder] = useState<RecorderState | null>(null);
  const recorderRef = useRef<RecorderState | null>(null);
  recorderRef.current = recorder;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [installMode, setInstallMode] = useState<"auto" | "settings">("auto");
  const [dlModal, setDlModal] = useState<ModalState | null>(null);
  const dlModalRef = useRef<ModalState | null>(null);
  dlModalRef.current = dlModal;
  const dlTokenRef = useRef(0);

  const [msg, setMsg] = useState<{ text: string; undo?: () => void; celebrate?: boolean } | null>(null);
  const msgTimer = useRef(0);

  const [banner, setBanner] = useState<DueBanner | null>(null);
  const bannerQueueRef = useRef<DueBanner[]>([]);
  const [kbOpen, setKbOpen] = useState(false);

  /* قفل اسکرول اپ‌شل + چسبیدن به لبهٔ پایین فیزیکی:
     در حالت عادی پوسته با inset: 0 دقیقاً تا لبهٔ پایین صفحه کشیده می‌شود (حتی روی iOS standalone
     که visualViewport.height چند ده پیکسل کمتر از innerHeight برمی‌گرداند و نباید به آن وابسته بود).
     فقط وقتی کیبورد واقعاً باز است — یعنی اختلاف innerHeight و visualViewport.height بیش از ۱۲۰px
     و یک فیلد قابل تایپ فوکوس است — کلاس kb-open و --vvh/--vvt اعمال می‌شود تا پوسته به ارتفاع
     مرئی کوچک شود و فیلد/دکمه بالای کیبورد بماند. با بسته شدن کیبورد متغیرها پاک می‌شوند. */
  useEffect(() => {
    const root = document.documentElement;
    const KB_MIN_GAP = 120;
    const isEditable = (el: Element | null) =>
      !!el &&
      (el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        (el as HTMLElement).isContentEditable === true);

    const clear = () => {
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvt");
      root.classList.remove("kb-open");
      document.body.classList.remove("kb-open");
      setKbOpen(false);
    };

    const apply = () => {
      const vv = window.visualViewport;
      const innerH = window.innerHeight;
      const vvH = vv ? vv.height : innerH;
      const gap = innerH - vvH;
      const open = !!vv && gap > KB_MIN_GAP && isEditable(document.activeElement);
      if (!open) {
        clear();
        return;
      }
      root.style.setProperty("--vvh", `${Math.max(1, Math.round(vvH))}px`);
      root.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
      root.classList.add("kb-open");
      document.body.classList.add("kb-open");
      setKbOpen(true);
    };

    apply();
    const onFocusIn = (e: FocusEvent) => {
      if (isEditable(e.target as Element | null)) apply();
    };
    // بعد از بسته شدن کیبورد روی iOS، visualViewport ممکن است با چند صد میلی‌ثانیه تأخیر برگردد
    const onFocusOut = () => {
      apply();
      window.setTimeout(apply, 150);
      window.setTimeout(apply, 450);
    };
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", apply);
    vv?.addEventListener("scroll", apply);
    return () => {
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", apply);
      vv?.removeEventListener("scroll", apply);
    };
  }, []);

  const toast = useCallback((text: string, undo?: () => void, celebrate?: boolean) => {
    setMsg({ text, undo, celebrate });
    window.clearTimeout(msgTimer.current);
    msgTimer.current = window.setTimeout(() => setMsg(null), undo || celebrate ? 5000 : 2800);
  }, []);

  const refreshCached = useCallback(async () => {
    setCached(await listCachedModelFiles());
  }, []);

  const refreshAudioCount = useCallback(async () => {
    setAudioCount((await listAudioIds()).length);
  }, []);

  /* ---------------- راه‌اندازی ---------------- */

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const s = await loadState();
      for (const cm of s.settings.customModels) registerCustomPack({ ...cm, custom: true });
      if (!alive) return;
      loadedRef.current = true;
      setState(s);
      setBootDone(true);
      void refreshCached();
      void refreshAudioCount();
    })();
    return () => {
      alive = false;
    };
  }, [refreshCached, refreshAudioCount]);

  useEffect(() => {
    if (!bootDone || !state) return;
    setAnalyticsEnabled(state.settings.analyticsEnabled);
    updateAnalytics(snapshotFromState(state, cached));
  }, [bootDone, state, cached]);

  useEffect(() => {
    if (!bootDone || !state?.settings.analyticsEnabled) return;
    trackAppOpen();
  }, [bootDone, state?.settings.analyticsEnabled]);

  useEffect(() => {
    if (!loadedRef.current || !state) return;
    scheduleSave(state);
  }, [state]);

  useEffect(() => {
    const flush = () => flushSave(stateRef.current);
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // راهنمای نصب خودکار در اولین باز شدن (اگر نصب نشده باشد و صفحهٔ انتخاب زبان/پرواز مسکات تمام شده باشد)
  useEffect(() => {
    if (!bootDone || !langReady) return;
    if (isStandalone()) return;
    if (installDismissedForever()) return;
    const timer = window.setTimeout(() => {
      setInstallMode("auto");
      setInstallOpen(true);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [bootDone, langReady]);

  /* ---------------- به‌روزرسانی داده‌ها ---------------- */

  const patchSettings = useCallback((p: Partial<AppSettings>) => {
    setState((prev) => (prev ? { ...prev, settings: { ...prev.settings, ...p } } : prev));
  }, []);

  const updateNote = useCallback((id: string, p: Partial<Note>) => {
    setState((prev) =>
      prev
        ? {
            ...prev,
            notes: prev.notes.map((n) => (n.id === id ? { ...n, ...p, updatedAt: Date.now() } : n)),
          }
        : prev,
    );
  }, []);

  const openNote = useMemo(() => (state && openId ? state.notes.find((n) => n.id === openId) || null : null), [state, openId]);
  const activePack: ModelPack | undefined = useMemo(() => {
    if (!state) return undefined;
    return getPack(state.settings.activeModel) || getPack("en-fa");
  }, [state]);
  const activeLang = activePack
    ? state?.settings.langByPack[activePack.id] || activePack.defaultLang || activePack.langs[0] || ""
    : "";

  /* ---------------- تسک‌ها ---------------- */

  const addTask = useCallback((title: string) => {
    const t = title.trim();
    if (!t) return;
    const task = newTask(t);
    setState((prev) => (prev ? { ...prev, tasks: [task, ...prev.tasks] } : prev));
    trackEvent("task_created");
  }, []);

  const updateTask = useCallback((id: string, p: Partial<Task>) => {
    const cur = stateRef.current?.tasks.find((t) => t.id === id);
    if (p.done === true && cur && !cur.done) trackEvent("task_completed");
    setState((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) => {
              if (t.id !== id) return t;
              const next = { ...t, ...p };
              if (p.done === true) next.completedAt = t.completedAt ?? Date.now();
              if (p.done === false) next.completedAt = null;
              return next;
            }),
          }
        : prev,
    );
  }, []);

  const deleteTask = useCallback(
    (id: string) => {
      const gone = stateRef.current?.tasks.find((t) => t.id === id);
      if (!gone) return;
      setState((prev) => (prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : prev));
      toast(t("app.taskDeleted"), () => {
        setState((prev) => (prev ? { ...prev, tasks: [gone, ...prev.tasks] } : prev));
      });
    },
    [toast],
  );

  const deleteNote = useCallback(
    (id: string) => {
      const gone = stateRef.current?.notes.find((n) => n.id === id);
      if (!gone) return;
      if (gone.audioId) void deleteAudio(gone.audioId), void refreshAudioCount();
      setState((prev) => (prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== id) } : prev));
      setOpenId((cur) => (cur === id ? null : cur));
      toast(t("app.noteDeleted"), () => {
        setState((prev) => (prev ? { ...prev, notes: [{ ...gone, audioId: null }, ...prev.notes] } : prev));
      });
    },
    [refreshAudioCount, toast],
  );

  /* ---------------- یادآورها و اعلان‌ها ---------------- */

  const addReminder = useCallback(
    (title: string, at: number) => {
      const st = stateRef.current;
      if (!st) return;
      const text = title.trim();
      if (!text || !Number.isFinite(at)) return;
      // حفاظت نهایی: هیچ یادآوری با زمان گذشته در مدل ذخیره نمی‌شود
      if (at < Date.now()) {
        toast(pastReminderError());
        return;
      }
      const n = newNote({
        title: autoTitle(text),
        body: text,
        category: guessCategory(text),
        color: COLOR_CYCLE[st.notes.length % COLOR_CYCLE.length],
        reminderAt: at,
      });
      setState((prev) => (prev ? { ...prev, notes: [n, ...prev.notes] } : prev));
      trackEvent("reminder_created");
      toast(t("toast.reminderSet"));
    },
    [toast],
  );

  const showNextBanner = useCallback(() => {
    setBanner(bannerQueueRef.current.shift() ?? null);
  }, []);

  const checkReminders = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    const now = Date.now();
    const notified = getNotifiedKeys();
    const due = st.notes
      .filter((n) => n.reminderAt != null && n.reminderAt <= now && !notified.has(`${n.id}:${n.reminderAt}`))
      .sort((a, b) => (a.reminderAt as number) - (b.reminderAt as number));
    if (!due.length) return;
    for (const n of due) {
      addNotifiedKey(`${n.id}:${n.reminderAt}`);
      const item: DueBanner = {
        noteId: n.id,
        title: n.title.trim() || autoTitle(n.body) || t("reminder.default"),
        body: lines(n.body).join(" ") || t("app.reminderDefaultBody"),
        reminderAt: n.reminderAt as number,
      };
      bannerQueueRef.current.push(item);
      if (st.settings.notificationsEnabled) {
        void showSystemNotification(item.title, item.body, {
          tag: `jotty-reminder-${n.id}`,
          noteId: n.id,
        });
      }
    }
    setBanner((cur) => cur ?? bannerQueueRef.current.shift() ?? null);
  }, []);

  useEffect(() => {
    if (!bootDone) return;
    checkReminders();
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") checkReminders();
    }, 4000);
    const onVis = () => {
      if (document.visibilityState === "visible") checkReminders();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [bootDone, checkReminders]);

  /* همگام‌سازی یادآورهای در انتظار با Worker ابری پوش (فقط وقتی اعلان‌ها روشن است).
     در حالت آفلاین یا نبود اشتراک بی‌صدا رد می‌شود و هیچ‌وقت UI را بلاک نمی‌کند. */
  const pushSyncSig = useMemo(() => {
    if (!state || !state.settings.notificationsEnabled) return "";
    return remindersFromNotes(state.notes, getNotifiedKeys())
      .map((r) => `${r.id}:${r.dueAt}:${r.title}:${r.body}`)
      .sort()
      .join("|");
  }, [state]);

  useEffect(() => {
    if (!bootDone || !state?.settings.notificationsEnabled) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      const st = stateRef.current;
      if (!st || st.settings.notificationsEnabled !== true) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void syncReminders(remindersFromNotes(st.notes, getNotifiedKeys()), true);
    };
    const timer = window.setTimeout(run, 900);
    window.addEventListener("online", run);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", run);
    };
  }, [bootDone, pushSyncSig, state?.settings.notificationsEnabled]);

  const bannerSnooze = useCallback(
    (mins: number) => {
      if (!banner) return;
      const noteId = banner.noteId;
      updateNote(noteId, { reminderAt: Date.now() + mins * 60000 });
      showNextBanner();
      toast(mins === 15 ? t("toast.snooze15") : t("toast.snooze1h"));
    },
    [banner, showNextBanner, toast, updateNote],
  );

  const bannerDone = useCallback(() => {
    if (!banner) return;
    updateNote(banner.noteId, { reminderAt: null });
    showNextBanner();
    toast(t("toast.reminderDone"));
  }, [banner, showNextBanner, toast, updateNote]);

  const bannerOpen = useCallback(() => {
    if (!banner) return;
    const id = banner.noteId;
    setTab("notes");
    setFresh(false);
    setOpenId(id);
    showNextBanner();
  }, [banner, showNextBanner]);

  /* ---------------- دانلود مدل‌ها ---------------- */

  const startDownload = useCallback(
    async (packId: string, load: boolean): Promise<boolean> => {
      const pack = getPack(packId);
      if (!pack) return false;
      if (activeDownloads.current.has(packId)) return false;
      activeDownloads.current.add(packId);
      const base: DownloadState = { phase: "connecting", loaded: 0, total: pack.size, percent: 0 };
      const setDl = (patch: Partial<DownloadState>) =>
        setDownloads((prev) => ({ ...prev, [packId]: { ...(prev[packId] || base), ...patch } }));
      setDl(base);
      try {
        const onP = (p: DownloadState) => setDl({ phase: p.phase, loaded: p.loaded, total: p.total, percent: p.percent });
        if (load) {
          await engine.ensureModel(packId, {
            onProgress: onP,
            onStage: (stage) => {
              if (stage === "loading")
                setDl({ phase: "loading", percent: 1, loaded: pack.size, total: pack.size });
            },
          });
        } else {
          await downloadPackModel(packId, { onProgress: onP });
        }
        setDl({ phase: "done", percent: 1, loaded: pack.size, total: pack.size });
        await refreshCached();
        trackEvent("model_downloaded", { model: packId });
        return true;
      } catch (err) {
        setDl({ phase: "error", error: (err as Error).message || String(err) });
        return false;
      } finally {
        activeDownloads.current.delete(packId);
      }
    },
    [refreshCached],
  );

  const handleImportModel = useCallback(
    async (file: File): Promise<ModelPack | null> => {
      const tmpId = "import-" + Date.now();
      setDownloads((prev) => ({
        ...prev,
        [tmpId]: { phase: "reading", loaded: 0, total: file.size, percent: 0 },
      }));
      try {
        const pack = await importAnyModelFile(file, {
          onProgress: (p) =>
            setDownloads((prev) => ({
              ...prev,
              [tmpId]: { phase: p.phase, loaded: p.loaded, total: p.total, percent: p.percent },
            })),
        });
        if (pack.custom) {
          setState((prev) =>
            prev
              ? {
                  ...prev,
                  settings: {
                    ...prev.settings,
                    customModels: [
                      ...prev.settings.customModels.filter((c) => c.id !== pack.id),
                      {
                        id: pack.id,
                        file: pack.file,
                        gzName: pack.gzName,
                        size: pack.size,
                        sha256: pack.sha256,
                        title: pack.title,
                        short: pack.short,
                        langs: pack.langs,
                        defaultLang: pack.defaultLang,
                      },
                    ],
                  },
                }
              : prev,
          );
        }
        await refreshCached();
        trackEvent("model_downloaded", { model: pack.id });
        toast(t("settings.toastModelReady", { title: packDisplayTitle(pack) }));
        return pack;
      } catch (err) {
        toast(t("settings.toastModelImportFailed", { msg: (err as Error).message || "" }));
        return null;
      } finally {
        setDownloads((prev) => {
          const next = { ...prev };
          delete next[tmpId];
          return next;
        });
      }
    },
    [refreshCached, toast],
  );

  const handleDeleteModel = useCallback(
    async (packId: string) => {
      await deleteModel(packId);
      await refreshCached();
      toast(t("settings.toastModelDeleted"));
    },
    [refreshCached, toast],
  );

  /* ---------------- ضبط ---------------- */

  const beginRecord = useCallback(
    async (noteId?: string, asTask = false) => {
      const st = stateRef.current;
      if (!st) return;
      const packId = st.settings.activeModel;
      const pack = getPack(packId);
      if (!pack) {
        toast(t("app.modelMissing"));
        return;
      }
      const info = await getModelInfo(packId);
      if (!info.cached) {
        setDlModal({ packId, thenRecord: true, noteId, thenTask: asTask, token: ++dlTokenRef.current });
        return;
      }
      if (asTask) {
        setRecorder({ asTask: true });
        return;
      }
      const note = noteId ? st.notes.find((n) => n.id === noteId) : undefined;
      setRecorder(noteId ? { noteId, appendingTo: note?.title || t("app.appendDefault") } : {});
    },
    [toast],
  );

  const closeDlModal = useCallback(() => {
    dlTokenRef.current++;
    setDlModal(null);
  }, []);

  /* فعال‌سازی اعلان‌ها از مرحلهٔ ۲ آنبردینگ: درخواست مجوز → ذخیرهٔ تنظیم → اشتراک Web Push → همگام‌سازی یادآورها.
     هیچ‌وقت throw نمی‌کند تا آنبردینگ قفل نشود. */
  const enableNotificationsFromOnboarding = useCallback(async (): Promise<OnboardingNotifResult> => {
    let perm: Awaited<ReturnType<typeof requestNotifyPermission>> = "unsupported";
    try {
      perm = await requestNotifyPermission();
    } catch {
      return "error";
    }
    if (perm === "unsupported") return "error";
    if (perm !== "granted") return "denied";
    patchSettings({ notificationsEnabled: true });
    try {
      const res = await subscribeBackgroundPush();
      if (res.ok) {
        trackEvent("push_enabled");
        const st = stateRef.current;
        if (st) await syncReminders(remindersFromNotes(st.notes, getNotifiedKeys()), true);
      }
    } catch {
      /* آفلاین/خطای سرور — اعلان محلی با مجوز گرفته‌شده کار می‌کند */
    }
    return "granted";
  }, [patchSettings]);

  // میان‌بر «یادداشت صوتی جدید» از منوی اپ نصب‌شده (‎?new=voice) و بازکردن یادداشت از اعلان (‎?open=id)
  useEffect(() => {
    if (!bootDone || !langReady) return;
    const params = new URLSearchParams(window.location.search);
    const openParam = params.get("open");
    if (openParam) {
      const note = stateRef.current?.notes.find((n) => n.id === openParam);
      if (note) {
        setTab("notes");
        setFresh(false);
        setOpenId(note.id);
      }
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (params.get("new") === "voice") {
      window.history.replaceState(null, "", window.location.pathname);
      void beginRecord();
    }
  }, [bootDone, langReady, beginRecord]);

  // پیام از Service Worker هنگام کلیک روی اعلان سیستم
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; noteId?: string } | null;
      if (d && d.type === "open-note" && typeof d.noteId === "string") {
        const note = stateRef.current?.notes.find((n) => n.id === d.noteId);
        if (note) {
          setTab("notes");
          setFresh(false);
          setOpenId(note.id);
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, []);

  const onModalStart = useCallback(async () => {
    const m = dlModalRef.current;
    if (!m) return;
    const ok = await startDownload(m.packId, true);
    if (!ok) return;
    if (dlModalRef.current?.token !== m.token) return;
    setDlModal(null);
    if (m.thenRecord) {
      if (m.thenTask) {
        setRecorder({ asTask: true });
        return;
      }
      const note = m.noteId ? stateRef.current?.notes.find((n) => n.id === m.noteId) : undefined;
      setRecorder(m.noteId ? { noteId: m.noteId, appendingTo: note?.title || t("app.appendDefault") } : {});
    }
  }, [startDownload]);

  const onModalImport = useCallback(
    async (file: File) => {
      const m = dlModalRef.current;
      if (!m) return;
      const pack = await handleImportModel(file);
      if (!pack) return;
      if (pack.id !== m.packId) patchSettings({ activeModel: pack.id });
      if (dlModalRef.current?.token !== m.token) return;
      setDlModal(null);
      if (m.thenRecord) {
        if (m.thenTask) {
          setRecorder({ asTask: true });
          return;
        }
        const note = m.noteId ? stateRef.current?.notes.find((n) => n.id === m.noteId) : undefined;
        setRecorder(m.noteId ? { noteId: m.noteId, appendingTo: note?.title || t("app.appendDefault") } : {});
      }
    },
    [handleImportModel, patchSettings],
  );

  const onRecorderDone = useCallback(
    async ({ text, seconds, pcm }: { text: string; seconds: number; pcm: Float32Array }) => {
      const st = stateRef.current;
      const rec = recorderRef.current;
      if (!st || !rec) return;

      if (rec.asTask) {
        const title = text.replace(/\s+/g, " ").trim();
        if (title) {
          const task = newTask(title);
          setState((prev) => (prev ? { ...prev, tasks: [task, ...prev.tasks] } : prev));
          trackEvent("task_created");
          toast(t("toast.taskAdded"), undefined, true);
          setTab("todo");
        }
        setRecorder(null);
        return;
      }

      let audioId: string | null = null;
      if (st.settings.saveAudio && pcm.length) {
        audioId = "aud_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        try {
          await putAudio(audioId, encodeWav(pcm));
          void refreshAudioCount();
        } catch (err) {
          console.warn("ذخیرهٔ صدا ناموفق بود:", err);
          audioId = null;
        }
      }
      const secs = Math.max(1, Math.round(seconds));
      if (rec.noteId) {
        const id = rec.noteId;
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            notes: prev.notes.map((n) => {
              if (n.id !== id) return n;
              const body = n.isList ? [n.body, text].filter(Boolean).join("\n") : join(n.body, text);
              return {
                ...n,
                body,
                duration: Math.round(n.duration + seconds),
                updatedAt: Date.now(),
                title: n.title || autoTitle(text),
                audioId: n.audioId || audioId,
              };
            }),
          };
        });
        toast(t("toast.recAppended"), undefined, true);
        trackEvent("recording_saved");
      } else {
        const n = newNote({
          title: autoTitle(text),
          body: text,
          duration: secs,
          category: guessCategory(text),
          color: COLOR_CYCLE[st.notes.length % COLOR_CYCLE.length],
          audioId,
        });
        setState((prev) => (prev ? { ...prev, notes: [n, ...prev.notes] } : prev));
        setFresh(false);
        setOpenId(n.id);
        toast(t("toast.recSaved"), undefined, true);
        trackEvent("recording_saved");
        trackEvent("note_created");
      }
      setRecorder(null);
    },
    [refreshAudioCount, toast],
  );

  const onRecorderCancel = useCallback(() => setRecorder(null), []);

  /* ---------------- ویرایش‌گر ---------------- */

  const typeNote = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    const n = newNote({ color: COLOR_CYCLE[st.notes.length % COLOR_CYCLE.length] });
    setState((prev) => (prev ? { ...prev, notes: [n, ...prev.notes] } : prev));
    setTab("notes");
    setFresh(true);
    setOpenId(n.id);
    trackEvent("note_created");
  }, []);

  const backFromEditor = useCallback(() => {
    const st = stateRef.current;
    const cur = st?.notes.find((n) => n.id === openId);
    if (cur && !cur.title.trim() && !cur.body.trim()) {
      setState((prev) => (prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== cur.id) } : prev));
    }
    setOpenId(null);
  }, [openId]);

  /* ---------------- میان‌برهای کیبورد دسکتاپ ---------------- */

  // آیا لایهٔ شیت/مودال (Portal) باز است؟ (Sheetها و ModelDownloadModal خودشان Escape را می‌بندند)
  const hasOpenSheet = () => {
    const root = document.getElementById("overlay-root");
    return !!root && root.childElementCount > 0;
  };

  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el || !el.tagName) return false;
      return (
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.tagName === "SELECT" ||
        el.isContentEditable === true
      );
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const editable = isEditable(e.target);
      const mod = e.metaKey || e.ctrlKey;

      // Ctrl/Cmd + K → فوکوس روی جست‌وجوی تب یادداشت‌ها
      if (mod && !e.altKey && (e.key === "k" || e.key === "K")) {
        if (editable) return;
        e.preventDefault();
        if (recorder || hasOpenSheet()) return;
        if (tab !== "notes") {
          setOpenId(null);
          setTab("notes");
        }
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>("[data-note-search]");
          input?.focus();
          input?.select?.();
        }, 60);
        return;
      }

      if (mod || e.altKey) return;
      if (editable) return;

      if (e.key === "Escape") {
        if (recorder || hasOpenSheet()) return; // ضبط‌گیر و شیت‌ها خودشان Escape را مدیریت می‌کنند
        if (openId) {
          e.preventDefault();
          backFromEditor();
        }
        return;
      }

      if (e.key === "1" || e.key === "2" || e.key === "3") {
        if (recorder || hasOpenSheet()) return;
        e.preventDefault();
        if (openId) backFromEditor();
        setTab(e.key === "1" ? "notes" : e.key === "2" ? "todo" : "reminders");
        return;
      }

      if ((e.key === "n" || e.key === "N") && !e.shiftKey) {
        if (recorder || hasOpenSheet()) return;
        e.preventDefault();
        typeNote();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, recorder, openId, backFromEditor, typeNote]);

  const removeOpen = useCallback(() => {
    const st = stateRef.current;
    const cur = st?.notes.find((n) => n.id === openId);
    if (!cur) return;
    const gone = cur;
    if (gone.audioId) void deleteAudio(gone.audioId), void refreshAudioCount();
    setState((prev) => (prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== gone.id) } : prev));
    setOpenId(null);
    toast(t("app.noteDeleted"), () => {
      setState((prev) => (prev ? { ...prev, notes: [{ ...gone, audioId: null }, ...prev.notes] } : prev));
    });
  }, [openId, refreshAudioCount, toast]);

  /* ---------------- رونویسی فایل صوتی ---------------- */

  const transcribeAudioFile = useCallback(
    async (file: File) => {
      const st = stateRef.current;
      if (!st) return;
      const packId = st.settings.activeModel;
      const pack = getPack(packId);
      if (!pack) return;
      toast(t("app.transcribing"));
      try {
        const info = await getModelInfo(packId);
        if (!info.cached) {
          toast(t("app.downloadModelFirst"));
          return;
        }
        await engine.ensureModel(packId);
        const { pcm, durationSec } = await decodeAudioFile(file);
        const lang = st.settings.langByPack[packId] || pack.defaultLang || "";
        const res = await engine.transcribePcm(pack.file, lang, pcm.slice(), {
          beam: refineBeamFor(st.settings.refineQuality),
        });
        const text = applyCommands(wordsToText(res.words), lang, st.settings.commands).trim();
        if (!text) {
          toast(t("app.notHeard"));
          return;
        }
        const n = newNote({
          title: autoTitle(text),
          body: text,
          duration: Math.round(res.totalSec || durationSec),
          category: guessCategory(text),
          color: COLOR_CYCLE[st.notes.length % COLOR_CYCLE.length],
        });
        setState((prev) => (prev ? { ...prev, notes: [n, ...prev.notes] } : prev));
        setSettingsOpen(false);
        setFresh(false);
        setOpenId(n.id);
        toast(t("toast.audioTranscribed"), undefined, true);
        trackEvent("note_created");
      } catch (err) {
        toast(t("app.transcribeFail", { msg: (err as Error).message || "" }));
      }
    },
    [toast],
  );

  /* ---------------- پشتیبان‌گیری ---------------- */

  const exportJson = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    const blob = new Blob([JSON.stringify(buildBackup(st), null, 2)], { type: "application/json" });
    downloadBlob(`jotty-backup-${new Date().toISOString().slice(0, 10)}.json`, blob);
  }, []);

  const exportMd = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    const blob = new Blob([buildMarkdown(st)], { type: "text/markdown;charset=utf-8" });
    downloadBlob("jotty-notes.md", blob);
  }, []);

  const importJson = useCallback(
    async (file: File) => {
      try {
        const next = parseBackup(await file.text());
        setState(next);
        const n = next.notes.length;
        toast(n === 1 ? t("app.backupImportedOne") : t("app.backupImported", { n: num(n) }));
      } catch (err) {
        toast((err as Error).message || t("app.backupInvalid"));
      }
    },
    [toast],
  );

  const onClearAudio = useCallback(async () => {
    await clearAllAudio();
    setState((prev) =>
      prev ? { ...prev, notes: prev.notes.map((n) => (n.audioId ? { ...n, audioId: null } : n)) } : prev,
    );
    await refreshAudioCount();
    toast(t("app.audioCleared"));
  }, [refreshAudioCount, toast]);

  /* ---------------- نمایش ---------------- */

  const pendingTaskCount = state
    ? state.tasks.filter((t) => !t.done).length +
      state.notes
        .filter((n) => n.isList && !n.archived)
        .reduce((acc, n) => acc + lines(n.body).filter((l) => !n.done.includes(l)).length, 0)
    : 0;

  const nowTs = Date.now();
  const overdueReminderCount = state
    ? state.notes.filter((n) => !n.archived && n.reminderAt != null && n.reminderAt <= nowTs).length
    : 0;
  const activeReminderCount = state
    ? state.notes.filter((n) => !n.archived && n.reminderAt != null).length
    : 0;

  if (!state) {
    return (
      <div className={`app-shell flex items-center justify-center bg-black text-white ${kbOpen ? "kb-open" : ""}`}>
        <div className="flex flex-col items-center gap-3">
          <Mascot size={120} state="idle" mood="happy" />
          <div className="font-display text-3xl">Jotty</div>
        </div>
      </div>
    );
  }

  const modalPack = dlModal ? getPack(dlModal.packId) : undefined;
  // نمای دوپنلی (split-view) فقط روی دسکتاپ (lg+) و در تب یادداشت‌ها: لیست کنار ویرایشگر
  const splitOpen = !!openNote && tab === "notes";

  return (
    <div className={`app-shell flex items-center justify-center bg-black sm:bg-[#eeeeee] sm:p-4 md:bg-black md:p-0 ${kbOpen ? "kb-open" : ""}`}>
      <main className="relative flex h-full w-full flex-col overflow-hidden bg-black text-white sm:h-[min(880px,100%)] sm:w-[400px] sm:rounded-[52px] sm:border-[10px] sm:border-[#111] sm:shadow-2xl md:h-full md:w-full md:flex-row md:rounded-none md:border-0 md:shadow-none">
        <Sidebar
          tab={tab}
          onChange={setTab}
          taskBadge={pendingTaskCount}
          reminderBadge={activeReminderCount}
          onRecord={() => void beginRecord()}
          onType={typeNote}
          onSettings={() => setSettingsOpen(true)}
        />
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div
            className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${
              splitOpen ? "lg:w-[340px] lg:flex-none lg:border-e lg:border-[#1f1f1f] xl:w-[400px]" : ""
            }`}
          >
            <div className="relative min-h-0 flex-1">
              {tab === "notes" && (
                <Home
                  notes={state.notes}
                  todoCount={pendingTaskCount}
                  reminderCount={activeReminderCount}
                  selectedId={openNote?.id ?? null}
                  split={splitOpen}
                  onGoTab={setTab}
                  onUpdate={updateNote}
                  onDelete={deleteNote}
                  onRecord={() => void beginRecord()}
                  onType={typeNote}
                  onSettings={() => setSettingsOpen(true)}
                  onOpen={(id) => {
                    setFresh(false);
                    setOpenId(id);
                  }}
                  toast={(t) => toast(t)}
                />
              )}

              {tab === "todo" && (
                <Todo
                  tasks={state.tasks}
                  notes={state.notes}
                  onAddTask={addTask}
                  onUpdateTask={updateTask}
                  onDeleteTask={deleteTask}
                  onUpdateNote={updateNote}
                  onOpenNote={(id) => {
                    setFresh(false);
                    setOpenId(id);
                  }}
                  onQuickRecord={() => void beginRecord(undefined, true)}
                  onSettings={() => setSettingsOpen(true)}
                  toast={(t) => toast(t)}
                />
              )}

              {tab === "reminders" && (
                <Reminders
                  notes={state.notes}
                  onAddReminder={addReminder}
                  onUpdateNote={updateNote}
                  onOpenNote={(id) => {
                    setFresh(false);
                    setOpenId(id);
                  }}
                  onSettings={() => setSettingsOpen(true)}
                  toast={(t) => toast(t)}
                />
              )}
            </div>

            {/* TabBar فقط در نمای تب‌های اصلی (یادداشت‌ها/کارها/یادآورها) رندر می‌شود؛
                در ویرایشگر و ضبط‌گیر نه — و هنگام باز بودن کیبورد هم با CSS مخفی می‌شود. */}
            {!openNote && !recorder && (
              <TabBar
                tab={tab}
                onChange={setTab}
                taskBadge={pendingTaskCount}
                reminderBadge={overdueReminderCount}
              />
            )}
          </div>

          {openNote && (
            <Editor
              key={openNote.id}
              note={openNote}
              startEditing={fresh}
              split={splitOpen}
              onBack={backFromEditor}
              onDelete={removeOpen}
              toast={(t) => toast(t)}
              onUpdate={(p) => updateNote(openNote.id, p)}
              onDictate={() => void beginRecord(openNote.id)}
            />
          )}
        </div>

        {recorder && activePack && (
          <Recorder
            pack={activePack}
            lang={activeLang || activePack.defaultLang || activePack.langs[0] || ""}
            settings={state.settings}
            onLangChange={(code) => patchSettings({ langByPack: { ...state.settings.langByPack, [activePack.id]: code } })}
            appendingTo={recorder.appendingTo}
            onCancel={onRecorderCancel}
            onDone={(res) => void onRecorderDone(res)}
          />
        )}

        {settingsOpen && (
          <SettingsSheet
            state={state}
            cached={cached}
            downloads={downloads}
            audioCount={audioCount}
            onClose={() => setSettingsOpen(false)}
            onPatchSettings={patchSettings}
            onDownload={(id) => void startDownload(id, false)}
            onDelete={(id) => void handleDeleteModel(id)}
            onActivate={(id) => {
              patchSettings({ activeModel: id });
              toast(t("settings.toastActiveModel"));
            }}
            onImportModel={(f) => void handleImportModel(f)}
            onTranscribeAudio={(f) => void transcribeAudioFile(f)}
            onOpenInstall={() => {
              setInstallMode("settings");
              setInstallOpen(true);
            }}
            onExportJson={exportJson}
            onImportJson={(f) => void importJson(f)}
            onExportMd={exportMd}
            onClearAudio={() => void onClearAudio()}
            toast={(t) => toast(t)}
          />
        )}

        {dlModal && modalPack && langReady && (
          <ModelDownloadModal
            pack={modalPack}
            dl={downloads[dlModal.packId]}
            onStart={() => void onModalStart()}
            onClose={closeDlModal}
            onImport={(f) => void onModalImport(f)}
          />
        )}

        {installOpen && langReady && (
          <InstallGuide
            mode={installMode}
            onClose={() => setInstallOpen(false)}
            onNever={() => {
              dismissInstallForever();
              setInstallOpen(false);
            }}
            onInstalled={() => {
              setInstallOpen(false);
              toast(t("app.installed"), undefined, true);
            }}
          />
        )}

        {banner && (
          <div
            role="alert"
            aria-label={t("app.bannerAria")}
            className="pop absolute inset-x-4 z-50 rounded-2xl border border-[#f8a01c]/45 bg-[#1b1b1b] p-3 shadow-2xl md:left-1/2 md:right-auto md:w-[420px] md:max-w-[calc(100%-2rem)] md:-translate-x-1/2"
            style={{ top: "calc(var(--sat) + 12px)" }}
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f8a01c] text-black">
                <BellRing size={20} />
              </span>
              <button type="button" onClick={bannerOpen} className="min-w-0 flex-1 text-start">
                <span className="block truncate text-sm font-bold">{banner.title}</span>
                <span className="line-clamp-2 block text-xs text-white/60">{banner.body}</span>
                <span className="mt-0.5 block text-[11px] text-[#f8a01c]">{reminderLabel(banner.reminderAt)}</span>
              </button>
              <button
                type="button"
                onClick={showNextBanner}
                aria-label={t("app.bannerClose")}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/60"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => bannerSnooze(15)}
                className="flex-1 rounded-full bg-white/10 py-2 text-xs font-bold text-white/85 active:scale-95"
              >
                {t("app.bannerSnooze")}
              </button>
              <button
                type="button"
                onClick={bannerDone}
                className="flex-1 rounded-full bg-[#f8a01c] py-2 text-xs font-bold text-black active:scale-95"
              >
                {t("app.bannerDone")}
              </button>
            </div>
          </div>
        )}

        {/* لایهٔ ریشهٔ شیت‌ها/مودال‌ها: بالاتر از همه (TabBar، ویرایشگر، توست‌ها) و بیرون از
            stacking context محدودشده؛ Portalها (Sheet، ReminderSheet، منوی کارت، تنظیمات،
            راهنمای نصب و دانلود مدل) داخل این لایه رندر می‌شوند. */}
        <div
          id="overlay-root"
          className="pointer-events-none absolute inset-0 z-[80]"
        />

        {msg && (
          <div
            role="status"
            className="pop absolute inset-x-5 z-[60] flex min-h-14 items-center gap-3 rounded-2xl border border-white/10 bg-[#222] px-4 py-2 text-sm text-white shadow-xl md:left-1/2 md:right-auto md:w-[420px] md:max-w-[calc(100%-2rem)] md:-translate-x-1/2"
            style={{ top: banner ? "calc(var(--sat) + 128px)" : "calc(var(--sat) + 12px)" }}
          >
            {msg.celebrate && <Mascot size={52} state="done" mood="happy" />}
            <span className="flex-1">{msg.text}</span>
            {msg.undo && (
              <button
                onClick={() => {
                  msg.undo?.();
                  setMsg(null);
                }}
                className="font-bold text-[#f8a01c]"
              >
                {t("common.undo")}
              </button>
            )}
          </div>
        )}
      </main>

      {/* صفحهٔ انتخاب زبان در اولین اجرای نسخهٔ نصب‌شده — تا پایان پرواز مسکات روی همه‌چیز است */}
      {!langReady && (
        <LanguageOnboarding
          onDone={() => setLangReady(true)}
          onEnableNotifications={enableNotificationsFromOnboarding}
        />
      )}
    </div>
  );
}
