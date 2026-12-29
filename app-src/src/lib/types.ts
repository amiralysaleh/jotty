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
  archived: boolean;
  isList: boolean;
  done: string[];
  highlights: string[];
  /** timestamp (ms) of an optional reminder attached to this note */
  reminderAt: number | null;
  /** id of a saved WAV blob in the audio store, or null */
  audioId: string | null;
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

export interface AppSettings {
  /** settings schema version; 2 means saveAudio was explicitly chosen by the user */
  settingsVersion: 2;
  activeModel: string;
  /** chosen recognition language code per model pack id */
  langByPack: Record<string, string>;
  /** voice punctuation commands («نقطه» → «.» …) */
  commands: boolean;
  /** save the recorded WAV next to the note (default OFF) */
  saveAudio: boolean;
  customModels: CustomModelEntry[];
}

export interface AppState {
  version: 2;
  settings: AppSettings;
  notes: Note[];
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
