import type { Dispatch, SetStateAction } from "react";
import type { FileId, RepoSnapshot, SelectionSnapshot } from "@/api";
import { expandedParentFolders, type TabKey } from "@/lib/appState";
import type { RepoWorkspaceState } from "@/lib/settings";
import type { TreeFile } from "@/lib/fileTree";
import { setManySelection, toggleFileSelection } from "@/features/files/selectionActions";

type PersistWorkspace = (
  patch: Partial<RepoWorkspaceState>,
  selection?: SelectionSnapshot,
) => void;

export function useFileTreeActions({
  repo,
  activeTab,
  selection,
  visibleFiles,
  setActiveTab,
  setExpandedFolders,
  setSelection,
  setError,
  persistWorkspace,
}: {
  repo: RepoSnapshot | null;
  activeTab: TabKey;
  selection: SelectionSnapshot;
  visibleFiles: TreeFile[];
  setActiveTab: Dispatch<SetStateAction<TabKey>>;
  setExpandedFolders: Dispatch<SetStateAction<Record<TabKey, Set<string>>>>;
  setSelection: Dispatch<SetStateAction<SelectionSnapshot>>;
  setError: Dispatch<SetStateAction<string>>;
  persistWorkspace: PersistWorkspace;
}) {
  async function toggleFile(id: FileId) {
    if (!repo) {
      return;
    }
    await toggleFileSelection({
      repoId: repo.repoId,
      id,
      selection,
      setSelection,
      setError,
      persistWorkspace,
    });
  }

  async function setMany(ids: FileId[], selected: boolean) {
    if (!repo) {
      return;
    }
    await setManySelection({
      repoId: repo.repoId,
      ids,
      selected,
      selection,
      setSelection,
      setError,
      persistWorkspace,
    });
  }

  function changeActiveTab(value: string) {
    const nextTab = value as TabKey;
    setActiveTab(nextTab);
    persistWorkspace({ activeList: nextTab }, selection);
  }

  return {
    changeActiveTab,
    collapseAll: () => setExpandedFolders((current) => ({ ...current, [activeTab]: new Set() })),
    expandAll: () =>
      setExpandedFolders((current) => ({
        ...current,
        [activeTab]: expandedParentFolders(visibleFiles.map((file) => file.path)),
      })),
    setVisibleSelection: (selected: boolean) =>
      setMany(visibleFiles.map((file) => file.id), selected),
    setFilesSelection: setMany,
    toggleExpanded: (path: string) => {
      setExpandedFolders((current) => {
        const nextSet = new Set(current[activeTab]);
        if (nextSet.has(path)) {
          nextSet.delete(path);
        } else {
          nextSet.add(path);
        }
        return { ...current, [activeTab]: nextSet };
      });
    },
    toggleFile,
    toggleFolder: setMany,
  };
}
