import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { CommitInfo, DiffSummary, FileId, SelectionSnapshot } from "@/api";
import { fileKey } from "@/api";

export type TabKey = "diff" | "project" | "selected";
export type ToastState = { message: string; kind: "info" | "error" } | null;

export const DEFAULT_PROMPT_DRAFT =
  "Review the changes. Pay attention to bugs, logical errors, performance, and code quality.";
export const DEFAULT_SIDEBAR_RATIO = 0.36;
export const MIN_SIDEBAR_WIDTH = 300;
export const MIN_DETAIL_WIDTH = 320;
export const SPLIT_HANDLE_WIDTH = 4;
export const COPY_PROMPT_LIMIT_BYTES = 5 * 1024 * 1024;

export const EMPTY_SELECTION: SelectionSnapshot = {
  selected: [],
  staleSelected: [],
  revision: 0,
};

export const EMPTY_EXPANDED: Record<TabKey, Set<string>> = {
  diff: new Set(),
  project: new Set(),
  selected: new Set(),
};

export function chooseBaseBranch(branches: string[]) {
  return (
    branches.find((branch) => branch === "main") ??
    branches.find((branch) => branch === "master") ??
    branches[0] ??
    ""
  );
}

export function validBranch(value: string | undefined, branches: string[]) {
  return value && branches.includes(value) ? value : undefined;
}

export function validCommit(value: string | undefined, commits: CommitInfo[]) {
  return value && commits.some((commit) => commit.sha === value) ? value : "";
}

export function appendUniqueCommits(current: CommitInfo[], next: CommitInfo[]) {
  const seen = new Set(current.map((commit) => commit.sha));
  return [
    ...current,
    ...next.filter((commit) => {
      if (seen.has(commit.sha)) {
        return false;
      }
      seen.add(commit.sha);
      return true;
    }),
  ];
}

export function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.ceil(bytes / 1024).toLocaleString()} KB`;
  }
  return `${bytes.toLocaleString()} B`;
}

export function toggleSnapshot(snapshot: SelectionSnapshot, id: FileId): SelectionSnapshot {
  const key = fileKey(id);
  const selected = new Map(snapshot.selected.map((file) => [fileKey(file), file]));
  if (selected.has(key)) {
    selected.delete(key);
  } else {
    selected.set(key, id);
  }
  return {
    ...snapshot,
    selected: Array.from(selected.values()),
    revision: snapshot.revision + 1,
  };
}

export function setManySnapshot(
  snapshot: SelectionSnapshot,
  ids: FileId[],
  selected: boolean,
): SelectionSnapshot {
  const nextSelected = new Map(snapshot.selected.map((file) => [fileKey(file), file]));
  for (const id of ids) {
    const key = fileKey(id);
    if (selected) {
      nextSelected.set(key, id);
    } else {
      nextSelected.delete(key);
    }
  }
  return {
    ...snapshot,
    selected: Array.from(nextSelected.values()),
    revision: snapshot.revision + 1,
  };
}

export async function copyText(text: string) {
  try {
    await writeText(text);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}

export function diffKey(summary: DiffSummary) {
  return `${summary.resolved.leftRev}:${summary.resolved.rightRev}`;
}

export function defaultExpandedForDiff(paths: string[]) {
  if (paths.length <= 300) {
    return expandedParentFolders(paths);
  }
  return new Set(paths.map((path) => path.split("/")[0]).filter(Boolean));
}

export function expandedParentFolders(paths: string[]) {
  const expanded = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/").slice(0, -1);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      expanded.add(current);
    }
  }
  return expanded;
}

export function defaultSidebarWidth() {
  return Math.round(window.innerWidth * DEFAULT_SIDEBAR_RATIO);
}

export function clampSidebarWidth(width: number, container?: HTMLElement | null) {
  const availableWidth = container?.clientWidth ?? window.innerWidth;
  const maxByViewport = Math.floor(availableWidth * 0.55);
  const maxByDetail = Math.max(
    MIN_SIDEBAR_WIDTH,
    availableWidth - MIN_DETAIL_WIDTH - SPLIT_HANDLE_WIDTH,
  );
  const max = Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxByViewport, maxByDetail));
  return Math.min(Math.max(Math.round(width), MIN_SIDEBAR_WIDTH), max);
}
