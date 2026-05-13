import { Store } from "@tauri-apps/plugin-store";
import type { ChangedFilesContentMode, DiffMode, ReviewSettings } from "@/api";

export type PatternEntry = {
  id: string;
  pattern: string;
  enabled: boolean;
};

export type DesktopSettings = {
  lastRepo?: string;
  recentRepos: string[];
  workspacesByRepo: Record<string, RepoWorkspaceState>;
  diffIgnorePatterns: PatternEntry[];
  projectIgnorePatterns: PatternEntry[];
  lastInstruction: string;
  selectedSnippetId?: string;
  promptSnippets: PromptSnippet[];
  sidebarWidthPx?: number;
  theme: AppTheme;
  uiFontSize: number;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
  diffLayout: DiffLayout;
  changedFilesContent: ChangedFilesContentMode;
};

export type AppTheme = "dark" | "light" | "system";
export type DiffLayout = "sideBySide" | "unified";

export type RepoWorkspaceState = {
  repoPath: string;
  targetBranch?: string;
  sourceBranch?: string;
  targetCommit?: string;
  sourceCommit?: string;
  comparisonMode?: DiffMode;
  openedPath?: string;
  activeList?: "diff" | "project" | "selected";
  fileViewModeByPath?: Record<string, "diff" | "result" | "content">;
  selectedPathsByDiffKey?: Record<string, string[]>;
  promptDraftByDiffKey?: Record<string, string>;
};

export type PromptSnippet = {
  id: string;
  name: string;
  body: string;
  isBuiltIn?: boolean;
};

type LegacyDesktopSettings = Partial<DesktopSettings> & {
  selectedTemplateId?: string;
  promptTemplates?: PromptSnippet[];
};

const STORE_PATH = "ai-review-settings.json";
const STORE_KEY = "settings";
const LOCAL_STORAGE_KEY = "ai-review:desktop-settings";
export const MAX_INSTRUCTION_CHARS = 20_000;
export const DEFAULT_SNIPPET_ID = "code-review";
export const MIN_UI_FONT_SIZE = 11;
export const MAX_UI_FONT_SIZE = 18;
export const MIN_EDITOR_FONT_SIZE = 11;
export const MAX_EDITOR_FONT_SIZE = 24;
export const CONTEXT_TEMPLATE_BODY = [
  "{{instructions}}",
  "",
  "---",
  "",
  "Generated review context:",
  "",
  "{{comparison}}",
  "",
  "<directory_structure>",
  "{{directory_structure}}",
  "</directory_structure>",
  "",
  "{{supplementary_files}}",
  "",
  "<changed_files>",
  "{{changed_files}}",
  "</changed_files>",
].join("\n");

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
  lastRepo: undefined,
  recentRepos: [],
  workspacesByRepo: {},
  diffIgnorePatterns: DEFAULT_DIFF_IGNORE.map(toPatternEntry),
  projectIgnorePatterns: DEFAULT_PROJECT_IGNORE.map(toPatternEntry),
  lastInstruction: "Review changes.",
  selectedSnippetId: DEFAULT_SNIPPET_ID,
  promptSnippets: builtInPromptSnippets(),
  theme: "dark",
  uiFontSize: 13,
  editorFontSize: 13,
  mouseWheelEditorZoom: true,
  diffLayout: "sideBySide",
  changedFilesContent: "patchOnly",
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
  return { ...settings, lastRepo: repoPath, recentRepos };
}

export function makePattern(pattern: string): PatternEntry {
  return toPatternEntry(pattern.trim());
}

export function normalizeSettings(input?: LegacyDesktopSettings | null): DesktopSettings {
  const promptSnippets = normalizePromptSnippets(
    input?.promptSnippets ?? input?.promptTemplates,
  );
  return {
    lastRepo: typeof input?.lastRepo === "string" ? input.lastRepo : undefined,
    recentRepos: Array.isArray(input?.recentRepos)
      ? input.recentRepos.filter(Boolean).slice(0, 8)
      : DEFAULT_SETTINGS.recentRepos,
    workspacesByRepo: normalizeWorkspaces(input?.workspacesByRepo),
    diffIgnorePatterns: normalizePatterns(
      input?.diffIgnorePatterns,
      DEFAULT_SETTINGS.diffIgnorePatterns,
    ),
    projectIgnorePatterns: normalizePatterns(
      input?.projectIgnorePatterns,
      DEFAULT_SETTINGS.projectIgnorePatterns,
    ),
    lastInstruction: normalizeInstruction(input?.lastInstruction),
    selectedSnippetId: normalizeSelectedSnippetId(input, promptSnippets),
    promptSnippets,
    ...(typeof input?.sidebarWidthPx === "number" && Number.isFinite(input.sidebarWidthPx)
      ? { sidebarWidthPx: Math.round(input.sidebarWidthPx) }
      : {}),
    theme: normalizeTheme(input?.theme),
    uiFontSize: normalizeNumber(
      input?.uiFontSize,
      DEFAULT_SETTINGS.uiFontSize,
      MIN_UI_FONT_SIZE,
      MAX_UI_FONT_SIZE,
    ),
    editorFontSize: normalizeNumber(
      input?.editorFontSize,
      DEFAULT_SETTINGS.editorFontSize,
      MIN_EDITOR_FONT_SIZE,
      MAX_EDITOR_FONT_SIZE,
    ),
    mouseWheelEditorZoom:
      typeof input?.mouseWheelEditorZoom === "boolean"
        ? input.mouseWheelEditorZoom
        : DEFAULT_SETTINGS.mouseWheelEditorZoom,
    diffLayout: normalizeDiffLayout(input?.diffLayout),
    changedFilesContent: normalizeChangedFilesContent(input?.changedFilesContent),
  };
}

function normalizeTheme(value: unknown): AppTheme {
  return value === "light" || value === "system" || value === "dark"
    ? value
    : DEFAULT_SETTINGS.theme;
}

function normalizeDiffLayout(value: unknown): DiffLayout {
  return value === "unified" || value === "sideBySide"
    ? value
    : DEFAULT_SETTINGS.diffLayout;
}

function normalizeChangedFilesContent(value: unknown): ChangedFilesContentMode {
  return value === "patchAndResult" ? "patchAndResult" : DEFAULT_SETTINGS.changedFilesContent;
}

function normalizeSelectedSnippetId(
  input: LegacyDesktopSettings | null | undefined,
  promptSnippets: PromptSnippet[],
) {
  const requestedSnippetId =
    typeof input?.selectedSnippetId === "string"
      ? input.selectedSnippetId
      : input?.selectedTemplateId;
  return typeof requestedSnippetId === "string" &&
    promptSnippets.some((snippet) => snippet.id === requestedSnippetId)
    ? requestedSnippetId
    : DEFAULT_SNIPPET_ID;
}

export function resetIgnoreDefaults(settings: DesktopSettings): DesktopSettings {
  return {
    ...settings,
    diffIgnorePatterns: DEFAULT_SETTINGS.diffIgnorePatterns,
    projectIgnorePatterns: DEFAULT_SETTINGS.projectIgnorePatterns,
  };
}

export function normalizeInstruction(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_SETTINGS.lastInstruction;
  }
  return value.trimEnd().slice(0, MAX_INSTRUCTION_CHARS);
}

export function builtInPromptSnippets(): PromptSnippet[] {
  return [
    {
      id: DEFAULT_SNIPPET_ID,
      name: "Code Review",
      isBuiltIn: true,
      body: [
        "Review these changes.",
        "",
        "Focus on correctness, maintainability, hidden regressions, and missing tests.",
      ].join("\n"),
    },
    {
      id: "bug-risk-review",
      name: "Bug Risk Review",
      isBuiltIn: true,
      body: [
        "Focus on correctness regressions, edge cases, and missing tests.",
        "Call out only risks that are directly supported by the diff or selected context.",
      ].join("\n"),
    },
    {
      id: "security-review",
      name: "Security Review",
      isBuiltIn: true,
      body: [
        "Review these changes for realistic security issues. Ignore speculative findings.",
        "Prioritize exploitable paths, missing authorization, unsafe input handling, and secret exposure.",
      ].join("\n"),
    },
    {
      id: "performance-review",
      name: "Performance Review",
      isBuiltIn: true,
      body: [
        "Review these changes for performance regressions, unnecessary I/O, and avoidable rendering work.",
        "Pay attention to large files, repeated Git operations, unnecessary React renders, and blocking UI flows.",
      ].join("\n"),
    },
    {
      id: "minimal-summary",
      name: "Minimal Summary",
      isBuiltIn: true,
      body: [
        "Summarize the changed files and point out only high-confidence risks.",
        "Keep the answer brief and skip low-confidence suggestions.",
      ].join("\n"),
    },
  ];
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

function normalizeNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(Math.round(value), min), max);
}

function normalizeWorkspaces(input: unknown): Record<string, RepoWorkspaceState> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  const output: Record<string, RepoWorkspaceState> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }
    const candidate = value as Partial<RepoWorkspaceState>;
    const repoPath = typeof candidate.repoPath === "string" ? candidate.repoPath : key;
    output[key] = {
      repoPath,
      targetBranch: stringOrUndefined(candidate.targetBranch),
      sourceBranch: stringOrUndefined(candidate.sourceBranch),
      targetCommit: stringOrUndefined(candidate.targetCommit),
      sourceCommit: stringOrUndefined(candidate.sourceCommit),
      comparisonMode:
        candidate.comparisonMode === "exact" || candidate.comparisonMode === "mergeBase"
          ? candidate.comparisonMode
          : undefined,
      openedPath: stringOrUndefined(candidate.openedPath),
      activeList:
        candidate.activeList === "diff" ||
        candidate.activeList === "project" ||
        candidate.activeList === "selected"
          ? candidate.activeList
          : undefined,
      fileViewModeByPath: normalizeStringRecord(candidate.fileViewModeByPath, [
        "diff",
        "result",
        "content",
      ]),
      selectedPathsByDiffKey: normalizeStringArrayRecord(candidate.selectedPathsByDiffKey),
      promptDraftByDiffKey: normalizeStringRecordValues(candidate.promptDraftByDiffKey),
    };
  }
  return output;
}

function normalizePromptSnippets(input: unknown): PromptSnippet[] {
  const builtIns = builtInPromptSnippets();
  if (!Array.isArray(input)) {
    return builtIns;
  }
  const custom = input
    .filter((snippet): snippet is Partial<PromptSnippet> => Boolean(snippet))
    .filter((snippet) => !snippet.isBuiltIn)
    .map((snippet) => ({
      id: snippet.id || stablePatternId(`${snippet.name ?? "snippet"}:${snippet.body ?? ""}`),
      name: snippet.name || "Untitled",
      body: typeof snippet.body === "string" && snippet.body.trim() ? snippet.body : "Review changes.",
      isBuiltIn: false,
    }));
  return [...builtIns, ...custom];
}

function stringOrUndefined(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

function normalizeStringRecord<T extends string>(
  value: unknown,
  allowed: readonly T[],
): Record<string, T> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const output: Record<string, T> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (allowed.includes(entry as T)) {
      output[key] = entry as T;
    }
  }
  return Object.keys(output).length ? output : undefined;
}

function normalizeStringArrayRecord(value: unknown): Record<string, string[]> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const output: Record<string, string[]> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(entry)) {
      output[key] = entry.filter((item): item is string => typeof item === "string");
    }
  }
  return Object.keys(output).length ? output : undefined;
}

function normalizeStringRecordValues(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const output: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string") {
      output[key] = normalizeInstruction(entry);
    }
  }
  return Object.keys(output).length ? output : undefined;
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
