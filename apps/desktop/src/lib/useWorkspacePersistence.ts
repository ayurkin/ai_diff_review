import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { DiffMode, DiffSummary, RepoSnapshot, SelectionSnapshot } from "@/api";
import { diffKey, type TabKey } from "@/lib/appState";
import {
  normalizeInstruction,
  saveDesktopSettings,
  type DesktopSettings,
  type RepoWorkspaceState,
} from "@/lib/settings";
import type { InspectorViewMode } from "@/components/FileInspector";

type WorkspacePersistenceOptions = {
  repo: RepoSnapshot | null;
  selection: SelectionSnapshot;
  summary: DiffSummary | null;
  promptDraft: string;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  mode: DiffMode;
  openedPath: string;
  activeTab: TabKey;
  fileViewModes: Record<string, InspectorViewMode>;
  setSettings: Dispatch<SetStateAction<DesktopSettings>>;
};

export function useWorkspacePersistence({
  repo,
  selection,
  summary,
  promptDraft,
  baseBranch,
  compareBranch,
  baseCommit,
  compareCommit,
  mode,
  openedPath,
  activeTab,
  fileViewModes,
  setSettings,
}: WorkspacePersistenceOptions) {
  const persistWorkspaceForRepo = useCallback(
    (
      repoRoot: string,
      patch: Partial<RepoWorkspaceState>,
      nextSelection = selection,
      nextSummary = summary,
    ) => {
      setSettings((current) => {
        const existing = current.workspacesByRepo[repoRoot] ?? { repoPath: repoRoot };
        const selectedPathsByDiffKey = { ...(existing.selectedPathsByDiffKey ?? {}) };
        const promptDraftByDiffKey = { ...(existing.promptDraftByDiffKey ?? {}) };
        if (nextSummary) {
          selectedPathsByDiffKey[diffKey(nextSummary)] = nextSelection.selected.map((id) => id.path);
          promptDraftByDiffKey[diffKey(nextSummary)] = normalizeInstruction(promptDraft);
        }
        const nextWorkspace: RepoWorkspaceState = {
          ...existing,
          repoPath: repoRoot,
          targetBranch: baseBranch,
          sourceBranch: compareBranch,
          targetCommit: baseCommit || undefined,
          sourceCommit: compareCommit || undefined,
          comparisonMode: mode,
          openedPath,
          activeList: activeTab,
          fileViewModeByPath: fileViewModes,
          selectedPathsByDiffKey,
          promptDraftByDiffKey,
          ...patch,
        };
        const nextSettings = {
          ...current,
          workspacesByRepo: {
            ...current.workspacesByRepo,
            [repoRoot]: nextWorkspace,
          },
        };
        void saveDesktopSettings(nextSettings);
        return nextSettings;
      });
    },
    [
      activeTab,
      baseBranch,
      baseCommit,
      compareBranch,
      compareCommit,
      fileViewModes,
      mode,
      openedPath,
      promptDraft,
      selection,
      setSettings,
      summary,
    ],
  );

  const persistWorkspace = useCallback(
    (
      patch: Partial<RepoWorkspaceState>,
      nextSelection = selection,
      nextSummary = summary,
    ) => {
      if (!repo) {
        return;
      }
      persistWorkspaceForRepo(repo.root, patch, nextSelection, nextSummary);
    },
    [persistWorkspaceForRepo, repo, selection, summary],
  );

  return {
    persistWorkspace,
    persistWorkspaceForRepo,
  };
}
