import { Store } from "@tauri-apps/plugin-store";
import type { DiffMode, ReviewSettings } from "@/api";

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
  selectedTemplateId?: string;
  promptTemplates: PromptTemplate[];
  sidebarWidthPx?: number;
};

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
};

export type PromptTemplate = {
  id: string;
  name: string;
  body: string;
  isBuiltIn?: boolean;
};

const STORE_PATH = "ai-review-settings.json";
const STORE_KEY = "settings";
const LOCAL_STORAGE_KEY = "ai-review:desktop-settings";
export const MAX_INSTRUCTION_CHARS = 20_000;
export const PROMPT_PREVIEW_CHARS = 100_000;
export const DEFAULT_TEMPLATE_ID = "code-review";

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
  selectedTemplateId: DEFAULT_TEMPLATE_ID,
  promptTemplates: builtInPromptTemplates(),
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

export function normalizeSettings(input?: Partial<DesktopSettings> | null): DesktopSettings {
  const promptTemplates = normalizePromptTemplates(input?.promptTemplates);
  const selectedTemplateId =
    typeof input?.selectedTemplateId === "string" &&
    promptTemplates.some((template) => template.id === input.selectedTemplateId)
      ? input.selectedTemplateId
      : DEFAULT_TEMPLATE_ID;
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
    selectedTemplateId,
    promptTemplates,
    ...(typeof input?.sidebarWidthPx === "number" && Number.isFinite(input.sidebarWidthPx)
      ? { sidebarWidthPx: Math.round(input.sidebarWidthPx) }
      : {}),
  };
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

export function builtInPromptTemplates(): PromptTemplate[] {
  return [
    {
      id: DEFAULT_TEMPLATE_ID,
      name: "Code Review",
      isBuiltIn: true,
      body: [
        "<instructions>",
        "{{instructions}}",
        "</instructions>",
        "",
        "<context>",
        "{{comparison}}",
        "    <directory_structure>",
        "{{directory_structure}}",
        "    </directory_structure>",
        "    {{supplementary_files}}",
        "</context>",
        "",
        "<files>",
        "{{changed_files}}",
        "</files>",
      ].join("\n"),
    },
    {
      id: "bug-risk-review",
      name: "Bug Risk Review",
      isBuiltIn: true,
      body: [
        "Focus on correctness regressions, edge cases, and missing tests.",
        "{{instructions}}",
        "",
        "{{comparison}}",
        "",
        "<changed_files>",
        "{{changed_files}}",
        "</changed_files>",
        "",
        "<context_files>",
        "{{supplementary_files}}",
        "</context_files>",
      ].join("\n"),
    },
    {
      id: "security-review",
      name: "Security Review",
      isBuiltIn: true,
      body: [
        "Review these changes for realistic security issues. Ignore speculative findings.",
        "{{instructions}}",
        "",
        "{{comparison}}",
        "{{directory_structure}}",
        "{{supplementary_files}}",
        "{{changed_files}}",
      ].join("\n"),
    },
    {
      id: "performance-review",
      name: "Performance Review",
      isBuiltIn: true,
      body: [
        "Review these changes for performance regressions, unnecessary I/O, and avoidable rendering work.",
        "{{instructions}}",
        "",
        "{{comparison}}",
        "{{supplementary_files}}",
        "{{changed_files}}",
      ].join("\n"),
    },
    {
      id: "minimal-summary",
      name: "Minimal Summary",
      isBuiltIn: true,
      body: [
        "Summarize the changed files and point out only high-confidence risks.",
        "{{instructions}}",
        "",
        "{{changed_files}}",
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
    };
  }
  return output;
}

function normalizePromptTemplates(input: unknown): PromptTemplate[] {
  const builtIns = builtInPromptTemplates();
  if (!Array.isArray(input)) {
    return builtIns;
  }
  const custom = input
    .filter((template): template is Partial<PromptTemplate> => Boolean(template))
    .filter((template) => !template.isBuiltIn)
    .map((template) => ({
      id: template.id || stablePatternId(`${template.name ?? "template"}:${template.body ?? ""}`),
      name: template.name || "Untitled",
      body:
        typeof template.body === "string" && template.body.includes("{{changed_files}}")
          ? template.body
          : "{{instructions}}\n\n{{changed_files}}",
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
