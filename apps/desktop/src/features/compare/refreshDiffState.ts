import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  type DiffMode,
  type DiffSummary,
  type FileDiff,
  type FilePreview,
  type ProjectFile,
  type ReviewSettings,
  type SelectionSnapshot,
  setDiffSpec,
  updateSelection,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import {
  DEFAULT_PROMPT_DRAFT,
  defaultExpandedForDiff,
  diffKey,
  type TabKey,
} from "@/lib/appState";
import { diffToTreeFile, type TreeFile } from "@/lib/fileTree";
import type { DesktopSettings, RepoWorkspaceState } from "@/lib/settings";

type RefreshOptions = {
  autoOpenFirst?: boolean;
  deferOpen?: boolean;
};

export type RefreshDiffStateArgs = {
  repoRoot: string;
  repoId: string;
  base: string;
  compare: string;
  baseSha: string;
  compareSha: string;
  mode: DiffMode;
  renameDetection: boolean;
  reviewSettings: ReviewSettings;
  preferredPath: string;
  restoreWorkspace?: RepoWorkspaceState;
  options?: RefreshOptions;
  settings: DesktopSettings;
  diffLoadSeq: MutableRefObject<number>;
  fileLoadSeq: MutableRefObject<number>;
  setPromptDraft: Dispatch<SetStateAction<string>>;
  setSummary: Dispatch<SetStateAction<DiffSummary | null>>;
  setSelection: Dispatch<SetStateAction<SelectionSnapshot>>;
  setProjectFiles: Dispatch<SetStateAction<ProjectFile[]>>;
  setProjectLoadedForKey: Dispatch<SetStateAction<string>>;
  setFileDiff: Dispatch<SetStateAction<FileDiff | null>>;
  setFilePreview: Dispatch<SetStateAction<FilePreview | null>>;
  setOpenedPath: Dispatch<SetStateAction<string>>;
  setIsFileLoading: Dispatch<SetStateAction<boolean>>;
  setInspectorMode: Dispatch<SetStateAction<InspectorViewMode>>;
  setExpandedForTab: (tab: TabKey, folders: Set<string>) => void;
  loadFileDetails: (
    repoId: string,
    file: TreeFile,
    mode?: InspectorViewMode,
    cacheScopeOverride?: string,
  ) => Promise<void>;
  persistWorkspaceForRepo: (
    repoRoot: string,
    patch: Partial<RepoWorkspaceState>,
    selection?: SelectionSnapshot,
    summary?: DiffSummary | null,
  ) => void;
};

export async function refreshDiffState({
  repoRoot,
  repoId,
  base,
  compare,
  baseSha,
  compareSha,
  mode,
  renameDetection,
  reviewSettings,
  preferredPath,
  restoreWorkspace,
  options = { autoOpenFirst: true },
  settings,
  diffLoadSeq,
  fileLoadSeq,
  setPromptDraft,
  setSummary,
  setSelection,
  setProjectFiles,
  setProjectLoadedForKey,
  setFileDiff,
  setFilePreview,
  setOpenedPath,
  setIsFileLoading,
  setInspectorMode,
  setExpandedForTab,
  loadFileDetails,
  persistWorkspaceForRepo,
}: RefreshDiffStateArgs) {
  if (!base || !compare) {
    return;
  }

  const requestId = diffLoadSeq.current + 1;
  diffLoadSeq.current = requestId;
  const diffResult = await setDiffSpec(
    repoId,
    {
      base: { branch: base, commit: baseSha || undefined },
      compare: { branch: compare, commit: compareSha || undefined },
      mode,
      renameDetection,
    },
    reviewSettings,
  );
  if (diffLoadSeq.current !== requestId) {
    return;
  }

  const key = diffKey(diffResult.summary);
  const nextSelection = await restoreSelection({
    repoId,
    key,
    restoreWorkspace,
    initialSelection: diffResult.selection,
    requestId,
    diffLoadSeq,
  });
  if (!nextSelection) {
    return;
  }

  const workspaceForPrompt = restoreWorkspace ?? settings.workspacesByRepo[repoRoot];
  setPromptDraft(
    workspaceForPrompt?.promptDraftByDiffKey?.[key] ??
      settings.lastInstruction ??
      DEFAULT_PROMPT_DRAFT,
  );
  setSummary(diffResult.summary);
  setSelection(nextSelection);
  setProjectFiles([]);
  setProjectLoadedForKey("");
  setExpandedForTab(
    "diff",
    defaultExpandedForDiff(diffResult.summary.files.map((file) => file.path)),
  );

  const nextOpen = chooseNextOpenFile(diffResult.summary, preferredPath, options.autoOpenFirst);
  if (!nextOpen) {
    clearOpenedFile({
      repoRoot,
      base,
      compare,
      baseSha,
      compareSha,
      mode,
      diffResultSummary: diffResult.summary,
      nextSelection,
      fileLoadSeq,
      setFileDiff,
      setFilePreview,
      setOpenedPath,
      setIsFileLoading,
      setInspectorMode,
      persistWorkspaceForRepo,
    });
    return;
  }

  const treeFile = diffToTreeFile(nextOpen);
  const restoredMode = restoreWorkspace?.fileViewModeByPath?.[nextOpen.path] ?? "diff";
  const openFile = () => void loadFileDetails(repoId, treeFile, restoredMode, key);
  if (options.deferOpen) {
    window.setTimeout(openFile, 150);
  } else {
    await loadFileDetails(repoId, treeFile, restoredMode, key);
  }
  persistWorkspaceForRepo(
    repoRoot,
    {
      targetBranch: base,
      sourceBranch: compare,
      targetCommit: baseSha || undefined,
      sourceCommit: compareSha || undefined,
      comparisonMode: mode,
      openedPath: nextOpen.path,
    },
    nextSelection,
    diffResult.summary,
  );
}

async function restoreSelection({
  repoId,
  key,
  restoreWorkspace,
  initialSelection,
  requestId,
  diffLoadSeq,
}: {
  repoId: string;
  key: string;
  restoreWorkspace?: RepoWorkspaceState;
  initialSelection: SelectionSnapshot;
  requestId: number;
  diffLoadSeq: MutableRefObject<number>;
}) {
  const restoredPaths = restoreWorkspace?.selectedPathsByDiffKey?.[key];
  if (!restoredPaths) {
    return initialSelection;
  }

  await updateSelection(repoId, { type: "clear" });
  const nextSelection = restoredPaths.length
    ? await updateSelection(repoId, {
        type: "setMany",
        fileIds: restoredPaths.map((path) => ({ repoId, path })),
        selected: true,
      })
    : await updateSelection(repoId, { type: "clear" });

  return diffLoadSeq.current === requestId ? nextSelection : null;
}

function chooseNextOpenFile(
  summary: DiffSummary,
  preferredPath: string,
  autoOpenFirst = false,
) {
  const preferredOpen = preferredPath
    ? summary.files.find((file) => file.path === preferredPath)
    : undefined;
  return preferredOpen ?? (autoOpenFirst ? summary.files[0] : undefined);
}

function clearOpenedFile({
  repoRoot,
  base,
  compare,
  baseSha,
  compareSha,
  mode,
  diffResultSummary,
  nextSelection,
  fileLoadSeq,
  setFileDiff,
  setFilePreview,
  setOpenedPath,
  setIsFileLoading,
  setInspectorMode,
  persistWorkspaceForRepo,
}: {
  repoRoot: string;
  base: string;
  compare: string;
  baseSha: string;
  compareSha: string;
  mode: DiffMode;
  diffResultSummary: DiffSummary;
  nextSelection: SelectionSnapshot;
  fileLoadSeq: MutableRefObject<number>;
  setFileDiff: Dispatch<SetStateAction<FileDiff | null>>;
  setFilePreview: Dispatch<SetStateAction<FilePreview | null>>;
  setOpenedPath: Dispatch<SetStateAction<string>>;
  setIsFileLoading: Dispatch<SetStateAction<boolean>>;
  setInspectorMode: Dispatch<SetStateAction<InspectorViewMode>>;
  persistWorkspaceForRepo: RefreshDiffStateArgs["persistWorkspaceForRepo"];
}) {
  fileLoadSeq.current += 1;
  setFileDiff(null);
  setFilePreview(null);
  setOpenedPath("");
  setIsFileLoading(false);
  setInspectorMode("diff");
  persistWorkspaceForRepo(
    repoRoot,
    {
      targetBranch: base,
      sourceBranch: compare,
      targetCommit: baseSha || undefined,
      sourceCommit: compareSha || undefined,
      comparisonMode: mode,
      openedPath: undefined,
    },
    nextSelection,
    diffResultSummary,
  );
}
