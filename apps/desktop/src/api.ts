import { invoke } from "@tauri-apps/api/core";

export type FileId = {
  repoId: string;
  path: string;
};

export type RepoSnapshot = {
  repoId: string;
  root: string;
  currentBranch?: string;
};

export type RepoOpenResult = {
  snapshot: RepoSnapshot;
  selection: SelectionSnapshot;
};

export type RefInfo = {
  name: string;
  fullName: string;
  target: string;
  upstream?: string;
  lastCommitDate?: string;
  lastCommitTimestamp?: number;
  author?: string;
  subject?: string;
  kind: "local" | "remote";
};

export type CommitInfo = {
  sha: string;
  shortSha: string;
  timestamp: number;
  author: string;
  subject: string;
};

export type CommitPage = {
  commits: CommitInfo[];
  nextSkip?: number;
};

export type ChangedFilesContentMode = "patchOnly" | "patchAndResult";

export type Endpoint = {
  branch: string;
  commit?: string;
};

export type DiffMode = "mergeBase" | "exact";

export type DiffSpec = {
  base: Endpoint;
  compare: Endpoint;
  mode: DiffMode;
  renameDetection: boolean;
};

export type ResolvedDiffSpec = {
  spec: DiffSpec;
  leftRev: string;
  rightRev: string;
  baseSha: string;
  compareSha: string;
};

export type FileStatus =
  | "added"
  | "modified"
  | "deleted"
  | "renamed"
  | "copied"
  | "unmerged"
  | "unknown";

export type FileChange = {
  id: FileId;
  path: string;
  oldPath?: string;
  status: FileStatus;
  statusLabel: string;
  additions?: number;
  deletions?: number;
  isBinary: boolean;
  tokenCount: number;
  tokenLabel: string;
};

export type DiffSummary = {
  resolved: ResolvedDiffSpec;
  files: FileChange[];
};

export type DiffSetResult = {
  summary: DiffSummary;
  selection: SelectionSnapshot;
};

export type ProjectFile = {
  id: FileId;
  path: string;
  isDiffFile: boolean;
  tokenCount: number;
  tokenLabel: string;
};

export type FileDiff = {
  file: FileChange;
  patch: string;
  oldContent?: string;
  newContent?: string;
  isTooLarge: boolean;
};

export type FilePreview = {
  path: string;
  content: string;
  tokenCount: number;
  tokenLabel: string;
  isTooLarge: boolean;
};

export type ReviewSettings = {
  diffIgnorePatterns: string[];
  projectIgnorePatterns: string[];
};

export type SelectionSnapshot = {
  selected: FileId[];
  staleSelected: FileId[];
  revision: number;
};

export type SelectionOp =
  | { type: "toggle"; fileId: FileId }
  | { type: "set"; fileId: FileId; selected: boolean }
  | { type: "setMany"; fileIds: FileId[]; selected: boolean }
  | { type: "clear" };

export type ContextBuildResult = {
  prompt: string;
  diffFileCount: number;
  contextFileCount: number;
  bytes: number;
  truncated: boolean;
  warnings: string[];
};

export type BuildContextLimits = {
  maxPromptBytes?: number;
  previewLimitBytes?: number;
  changedFilesContent?: ChangedFilesContentMode;
};

export function openRepo(path: string) {
  return invokeTimed<RepoOpenResult>("open_repo", { path });
}

export function listRefs(repoId: string) {
  return invokeTimed<RefInfo[]>("list_refs", { repoId });
}

export function listCommits(repoId: string, rev: string, skip?: number) {
  return invokeTimed<CommitPage>("list_commits", { repoId, rev, skip });
}

export function getCommit(repoId: string, rev: string) {
  return invokeTimed<CommitInfo>("get_commit", { repoId, rev });
}

export function setDiffSpec(
  repoId: string,
  spec: DiffSpec,
  settings?: ReviewSettings,
) {
  return invokeTimed<DiffSetResult>("set_diff_spec", { repoId, spec, settings });
}

export function listProjectFiles(
  repoId: string,
  query?: string,
  limit?: number,
  settings?: ReviewSettings,
) {
  return invokeTimed<ProjectFile[]>("list_project_files", {
    repoId,
    query: { query, limit },
    settings,
  });
}

export function loadFileDiff(repoId: string, fileId: FileId) {
  return invokeTimed<FileDiff>("load_file_diff", { repoId, fileId });
}

export function loadFilePreview(repoId: string, fileId: FileId) {
  return invokeTimed<FilePreview>("load_file_preview", { repoId, fileId });
}

export function updateSelection(repoId: string, op: SelectionOp) {
  return invokeTimed<SelectionSnapshot>("update_selection", { repoId, op });
}

export function buildReviewContext(
  repoId: string,
  instruction: string,
  templateBody?: string,
  limits: BuildContextLimits = {},
) {
  return invokeTimed<ContextBuildResult>("build_review_context", {
    repoId,
    options: { instruction, templateBody, ...limits },
  });
}

export function fileKey(id: FileId) {
  return `${id.repoId}\u0000${id.path}`;
}

function invokeTimed<T>(command: string, args?: Record<string, unknown>) {
  const start = performance.now();
  return invoke<T>(command, args).finally(() => {
    if (import.meta.env.DEV) {
      const elapsed = Math.round(performance.now() - start);
      console.debug(`[ai-review] ${command} ${elapsed}ms`);
    }
  });
}
