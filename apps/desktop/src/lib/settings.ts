import { Store } from "@tauri-apps/plugin-store";
import type { ReviewSettings } from "@/api";

export type PatternEntry = {
  id: string;
  pattern: string;
  enabled: boolean;
};

export type DesktopSettings = {
  recentRepos: string[];
  diffIgnorePatterns: PatternEntry[];
  projectIgnorePatterns: PatternEntry[];
  lastInstruction: string;
  sidebarWidthPx?: number;
};

const STORE_PATH = "ai-review-settings.json";
const STORE_KEY = "settings";
const LOCAL_STORAGE_KEY = "ai-review:desktop-settings";

const DEFAULT_DIFF_IGNORE = [
  "package-lock.json",
  "yarn.lock",
  "*.pb.go",
  "*.pb.ts",
  "*.map",
];

const DEFAULT_PROJECT_IGNORE = [
  ".git",
  "node_modules",
  "out",
  "dist",
  "build",
  ".vscode",
  ".idea",
  ".DS_Store",
  "coverage",
];

export const DEFAULT_SETTINGS: DesktopSettings = {
  recentRepos: [],
  diffIgnorePatterns: DEFAULT_DIFF_IGNORE.map(toPatternEntry),
  projectIgnorePatterns: DEFAULT_PROJECT_IGNORE.map(toPatternEntry),
  lastInstruction: "Review changes.",
};

let storePromise: Promise<Store> | null = null;

export async function loadDesktopSettings(): Promise<DesktopSettings> {
  const fallback = readLocalSettings();
  try {
    const store = await getStore();
    const stored = await store.get<Partial<DesktopSettings>>(STORE_KEY);
    return normalizeSettings(stored ?? fallback);
  } catch {
    return fallback;
  }
}

export async function saveDesktopSettings(settings: DesktopSettings): Promise<void> {
  const normalized = normalizeSettings(settings);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(normalized));
  try {
    const store = await getStore();
    await store.set(STORE_KEY, normalized);
    await store.save();
  } catch {
    // Browser-only development builds do not expose Tauri store APIs.
  }
}

export function toReviewSettings(settings: DesktopSettings): ReviewSettings {
  return {
    diffIgnorePatterns: activePatterns(settings.diffIgnorePatterns),
    projectIgnorePatterns: activePatterns(settings.projectIgnorePatterns),
  };
}

export function rememberRepo(settings: DesktopSettings, repoPath: string): DesktopSettings {
  const recentRepos = [
    repoPath,
    ...settings.recentRepos.filter((candidate) => candidate !== repoPath),
  ].slice(0, 8);
  return { ...settings, recentRepos };
}

export function makePattern(pattern: string): PatternEntry {
  return toPatternEntry(pattern.trim());
}

export function normalizeSettings(input?: Partial<DesktopSettings> | null): DesktopSettings {
  return {
    recentRepos: Array.isArray(input?.recentRepos)
      ? input.recentRepos.filter(Boolean).slice(0, 8)
      : DEFAULT_SETTINGS.recentRepos,
    diffIgnorePatterns: normalizePatterns(
      input?.diffIgnorePatterns,
      DEFAULT_SETTINGS.diffIgnorePatterns,
    ),
    projectIgnorePatterns: normalizePatterns(
      input?.projectIgnorePatterns,
      DEFAULT_SETTINGS.projectIgnorePatterns,
    ),
    lastInstruction:
      typeof input?.lastInstruction === "string"
        ? input.lastInstruction
        : DEFAULT_SETTINGS.lastInstruction,
    ...(typeof input?.sidebarWidthPx === "number" && Number.isFinite(input.sidebarWidthPx)
      ? { sidebarWidthPx: Math.round(input.sidebarWidthPx) }
      : {}),
  };
}

function activePatterns(entries: PatternEntry[]) {
  return entries
    .filter((entry) => entry.enabled && entry.pattern.trim())
    .map((entry) => entry.pattern.trim());
}

function normalizePatterns(
  input: unknown,
  fallback: PatternEntry[],
): PatternEntry[] {
  if (!Array.isArray(input) || input.length === 0) {
    return fallback;
  }
  return input
    .filter((entry): entry is Partial<PatternEntry> => Boolean(entry))
    .map((entry) => ({
      id: entry.id || stablePatternId(entry.pattern || ""),
      pattern: entry.pattern || "",
      enabled: entry.enabled !== false,
    }))
    .filter((entry) => entry.pattern.trim());
}

function readLocalSettings(): DesktopSettings {
  try {
    return normalizeSettings(
      JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "null") as
        | Partial<DesktopSettings>
        | null,
    );
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function getStore() {
  storePromise ??= Store.load(STORE_PATH);
  return storePromise;
}

function toPatternEntry(pattern: string): PatternEntry {
  return {
    id: stablePatternId(pattern),
    pattern,
    enabled: true,
  };
}

function stablePatternId(pattern: string) {
  return `${pattern || "pattern"}:${hashString(pattern)}`;
}

function hashString(value: string) {
  let hash = 0;
  for (const char of value) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }
  return Math.abs(hash).toString(36);
}
