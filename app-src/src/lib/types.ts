export type ColorKey = "orange" | "blue" | "yellow" | "sky" | "green" | "cream";
export type Category = "idea" | "task" | "meeting" | "personal";

export interface Note {
  id: string;
  title: string;
  body: string;
  color: ColorKey;
  category: Category;
  createdAt: number;
  updatedAt: number;
  /** seconds of dictation */
  duration: number;
  favorite: boolean;
  /** سنجاق‌شده به بالای صفحهٔ اصلی — کارت تمام‌عرض */
  pinned: boolean;
  archived: boolean;
  isList: boolean;
  done: string[];
  highlights: string[];
  /** timestamp (ms) of an optional reminder attached to this note */
  reminderAt: number | null;
  /** id of a saved WAV blob in the audio store, or null */
  audioId: string | null;
}

/** تسک مستقل بخش «کارها» (آیتم‌های چک‌لیست یادداشت‌ها جدا از این‌ها از خود یادداشت خوانده می‌شوند) */
export interface Task {
  id: string;
  title: string;
  done: boolean;
  priority: "normal" | "important";
  /** timestamp (ms) of an optional due date/time */
  dueAt: number | null;
  createdAt: number;
  completedAt: number | null;
}

export interface CustomModelEntry {
  id: string;
  file: string;
  gzName: string;
  size: number;
  sha256: string;
  title: string;
  short: string;
  langs: string[];
  defaultLang: string;
}

export type RefineQuality = "standard" | "accurate";

export interface AppSettings {
  /** settings schema version; 2 means saveAudio was explicitly chosen by the user */
  settingsVersion: 2;
  activeModel: string;
  /** chosen recognition language code per model pack id */
  langByPack: Record<string, string>;
  /** دقت پاس دوم (بازبینی نهایی): استاندارد = beam 4، دقیق (پیش‌فرض) = beam 8 */
  refineQuality: RefineQuality;
  /** voice punctuation commands («نقطه» → «.» …) */
  commands: boolean;
  /** save the recorded WAV next to the note (default OFF) */
  saveAudio: boolean;
  /** notifications & web push switch (default OFF until the user turns it on) */
  notificationsEnabled: boolean;
  /** ارسال آمار ناشناس مصرف (پیش‌فرض روشن؛ هیچ متن یا صدایی ارسال نمی‌شود) */
  analyticsEnabled: boolean;
  customModels: CustomModelEntry[];
}

export interface AppState {
  version: 3;
  settings: AppSettings;
  notes: Note[];
  tasks: Task[];
  meta: { createdAt: string; updatedAt?: string };
}

export interface ModelInfo {
  cached: boolean;
  size: number;
  expectedSize: number;
  plain: boolean;
  source: string;
}

export interface DownloadState {
  phase: "connecting" | "downloading" | "verifying" | "reading" | "storing" | "loading" | "done" | "error";
  loaded: number;
  total: number;
  percent: number;
  error?: string;
}
