import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Mascot from "./components/Mascot";
import Home from "./screens/Home";
import Editor from "./screens/Editor";
import Recorder from "./screens/Recorder";
import SettingsSheet from "./components/SettingsSheet";
import InstallGuide from "./components/InstallGuide";
import ModelDownloadModal from "./components/ModelDownloadModal";
import { COLOR_CYCLE, autoTitle, fa, guessCategory, join, newNote } from "./lib/format";
import { decodeAudioFile, encodeWav } from "./lib/recorder";
import { applyCommands } from "./lib/punctuation";
import { wordsToText } from "./lib/dictation";
import {
  deleteModel,
  downloadModel as downloadPackModel,
  engine,
  getModelInfo,
  getPack,
  importAnyModelFile,
  listCachedModelFiles,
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
import type { AppSettings, AppState, DownloadState, Note } from "./lib/types";

interface RecorderState {
  noteId?: string;
  appendingTo?: string;
}

interface ModalState {
  packId: string;
  thenRecord: boolean;
  noteId?: string;
  token: number;
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;
  const loadedRef = useRef(false);
  const [bootDone, setBootDone] = useState(false);

  const [cached, setCached] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<Record<string, DownloadState>>({});
  const activeDownloads = useRef<Set<string>>(new Set());
  const [audioCount, setAudioCount] = useState(0);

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

  // راهنمای نصب خودکار در اولین باز شدن (اگر نصب نشده باشد)
  useEffect(() => {
    if (!bootDone) return;
    if (isStandalone()) return;
    if (installDismissedForever()) return;
    const t = window.setTimeout(() => {
      setInstallMode("auto");
      setInstallOpen(true);
    }, 700);
    return () => window.clearTimeout(t);
  }, [bootDone]);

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
        toast(`مدل «${pack.title}» آماده شد`);
        return pack;
      } catch (err) {
        toast("وارد کردن مدل ناموفق بود: " + ((err as Error).message || ""));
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
      toast("مدل از حافظه حذف شد");
    },
    [refreshCached, toast],
  );

  /* ---------------- ضبط ---------------- */

  const beginRecord = useCallback(
    async (noteId?: string) => {
      const st = stateRef.current;
      if (!st) return;
      const packId = st.settings.activeModel;
      const pack = getPack(packId);
      if (!pack) {
        toast("مدل فعال پیدا نشد؛ از تنظیمات یک مدل انتخاب کن.");
        return;
      }
      const info = await getModelInfo(packId);
      if (!info.cached) {
        setDlModal({ packId, thenRecord: true, noteId, token: ++dlTokenRef.current });
        return;
      }
      const note = noteId ? st.notes.find((n) => n.id === noteId) : undefined;
      setRecorder(noteId ? { noteId, appendingTo: note?.title || "یادداشت تازه" } : {});
    },
    [toast],
  );

  const closeDlModal = useCallback(() => {
    dlTokenRef.current++;
    setDlModal(null);
  }, []);

  // میان‌بر «یادداشت صوتی جدید» از منوی اپ نصب‌شده (‎?new=voice)
  useEffect(() => {
    if (!bootDone) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "voice") {
      window.history.replaceState(null, "", window.location.pathname);
      void beginRecord();
    }
  }, [bootDone, beginRecord]);

  const onModalStart = useCallback(async () => {
    const m = dlModalRef.current;
    if (!m) return;
    const ok = await startDownload(m.packId, true);
    if (!ok) return;
    if (dlModalRef.current?.token !== m.token) return;
    setDlModal(null);
    if (m.thenRecord) {
      const note = m.noteId ? stateRef.current?.notes.find((n) => n.id === m.noteId) : undefined;
      setRecorder(m.noteId ? { noteId: m.noteId, appendingTo: note?.title || "یادداشت تازه" } : {});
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
        const note = m.noteId ? stateRef.current?.notes.find((n) => n.id === m.noteId) : undefined;
        setRecorder(m.noteId ? { noteId: m.noteId, appendingTo: note?.title || "یادداشت تازه" } : {});
      }
    },
    [handleImportModel, patchSettings],
  );

  const onRecorderDone = useCallback(
    async ({ text, seconds, pcm }: { text: string; seconds: number; pcm: Float32Array }) => {
      const st = stateRef.current;
      const rec = recorderRef.current;
      if (!st || !rec) return;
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
        toast("به یادداشت اضافه شد", undefined, true);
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
        toast("ذخیره و دسته‌بندی شد", undefined, true);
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
    setFresh(true);
    setOpenId(n.id);
  }, []);

  const backFromEditor = useCallback(() => {
    const st = stateRef.current;
    const cur = st?.notes.find((n) => n.id === openId);
    if (cur && !cur.title.trim() && !cur.body.trim()) {
      setState((prev) => (prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== cur.id) } : prev));
    }
    setOpenId(null);
  }, [openId]);

  const removeOpen = useCallback(() => {
    const st = stateRef.current;
    const cur = st?.notes.find((n) => n.id === openId);
    if (!cur) return;
    const gone = cur;
    if (gone.audioId) void deleteAudio(gone.audioId), void refreshAudioCount();
    setState((prev) => (prev ? { ...prev, notes: prev.notes.filter((n) => n.id !== gone.id) } : prev));
    setOpenId(null);
    toast("یادداشت حذف شد", () => {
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
      toast("دارم فایل صوتی رو گوش می‌دم…");
      try {
        const info = await getModelInfo(packId);
        if (!info.cached) {
          toast("اول مدل صوتی رو از بخش «زبان‌ها و مدل‌ها» دانلود کن");
          return;
        }
        await engine.ensureModel(packId);
        const { pcm, durationSec } = await decodeAudioFile(file);
        const lang = st.settings.langByPack[packId] || pack.defaultLang || "";
        const res = await engine.transcribePcm(pack.file, lang, pcm.slice());
        const text = applyCommands(wordsToText(res.words), lang, st.settings.commands).trim();
        if (!text) {
          toast("چیزی از این فایل صوتی شنیده نشد");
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
        toast("فایل صوتی رونویسی شد", undefined, true);
      } catch (err) {
        toast("رونویسی فایل ناموفق بود: " + ((err as Error).message || ""));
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
        toast(`پشتیبان وارد شد (${fa(next.notes.length)} یادداشت)`);
      } catch (err) {
        toast((err as Error).message || "فایل پشتیبان معتبر نیست");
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
    toast("فایل‌های صوتی حذف شدند");
  }, [refreshAudioCount, toast]);

  /* ---------------- نمایش ---------------- */

  if (!state) {
    return (
      <div className="flex h-dvh items-center justify-center bg-black text-white">
        <div className="flex flex-col items-center gap-3">
          <Mascot size={120} state="idle" mood="happy" />
          <div className="font-display text-3xl">Jotty</div>
        </div>
      </div>
    );
  }

  const modalPack = dlModal ? getPack(dlModal.packId) : undefined;

  return (
    <div className="flex h-dvh items-center justify-center overflow-hidden sm:bg-[#eeeeee] sm:p-4">
      <main className="relative h-full w-full overflow-hidden bg-black text-white sm:h-[min(880px,100%)] sm:w-[400px] sm:rounded-[52px] sm:border-[10px] sm:border-[#111] sm:shadow-2xl">
        <Home
          notes={state.notes}
          onUpdate={updateNote}
          onRecord={() => void beginRecord()}
          onType={typeNote}
          onSettings={() => setSettingsOpen(true)}
          onOpen={(id) => {
            setFresh(false);
            setOpenId(id);
          }}
        />

        {openNote && (
          <Editor
            key={openNote.id}
            note={openNote}
            startEditing={fresh}
            onBack={backFromEditor}
            onDelete={removeOpen}
            toast={(t) => toast(t)}
            onUpdate={(p) => updateNote(openNote.id, p)}
            onDictate={() => void beginRecord(openNote.id)}
          />
        )}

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
              toast("مدل فعال عوض شد");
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

        {dlModal && modalPack && (
          <ModelDownloadModal
            pack={modalPack}
            dl={downloads[dlModal.packId]}
            onStart={() => void onModalStart()}
            onClose={closeDlModal}
            onImport={(f) => void onModalImport(f)}
          />
        )}

        {installOpen && (
          <InstallGuide
            mode={installMode}
            onClose={() => setInstallOpen(false)}
            onNever={() => {
              dismissInstallForever();
              setInstallOpen(false);
            }}
            onInstalled={() => {
              setInstallOpen(false);
              toast("Jotty نصب شد 🎉", undefined, true);
            }}
          />
        )}

        {msg && (
          <div
            role="status"
            className="pop absolute inset-x-5 top-4 z-50 flex min-h-14 items-center gap-3 rounded-2xl border border-white/10 bg-[#222] px-4 py-2 text-sm text-white shadow-xl"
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
                برگردون
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
