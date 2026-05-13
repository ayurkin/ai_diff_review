import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  fileKey,
  type DiffSummary,
  listProjectFiles,
  type ProjectFile,
  type RepoSnapshot,
  type ReviewSettings,
  type SelectionSnapshot,
} from "@/api";
import {
  diffKey,
  EMPTY_EXPANDED,
  EMPTY_SELECTION,
  type TabKey,
} from "@/lib/appState";
import {
  buildFileMap,
  buildTreeIndex,
  diffToTreeFile,
  projectToTreeFile,
  selectedRowsFromMaps,
  treeRowsFromIndex,
} from "@/lib/fileTree";

export function useFileTreeController({
  repo,
  summary,
  reviewSettings,
  setError,
}: {
  repo: RepoSnapshot | null;
  summary: DiffSummary | null;
  reviewSettings: ReviewSettings;
  setError: (message: string) => void;
}) {
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [projectLoadedForKey, setProjectLoadedForKey] = useState("");
  const [isProjectLoading, setIsProjectLoading] = useState(false);
  const [selection, setSelection] = useState<SelectionSnapshot>(EMPTY_SELECTION);
  const [activeTab, setActiveTab] = useState<TabKey>("diff");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [expandedFolders, setExpandedFolders] =
    useState<Record<TabKey, Set<string>>>(EMPTY_EXPANDED);

  const currentDiffKey = useMemo(() => (summary ? diffKey(summary) : ""), [summary]);
  const selectedSet = useMemo(
    () => new Set(selection.selected.map(fileKey)),
    [selection.selected],
  );
  const staleSet = useMemo(
    () => new Set(selection.staleSelected.map(fileKey)),
    [selection.staleSelected],
  );
  const diffFiles = useMemo(
    () => (summary?.files ?? []).map(diffToTreeFile),
    [summary?.files],
  );
  const diffFileByPath = useMemo(
    () => new Map(diffFiles.map((file) => [file.path, file])),
    [diffFiles],
  );
  const projectTreeFiles = useMemo(
    () => projectFiles.map((file) => diffFileByPath.get(file.path) ?? projectToTreeFile(file)),
    [diffFileByPath, projectFiles],
  );
  const allFilesByPath = useMemo(() => {
    const files = buildFileMap(projectTreeFiles);
    for (const file of diffFiles) {
      files.set(file.path, file);
    }
    return files;
  }, [diffFiles, projectTreeFiles]);
  const selectedTreeFiles = useMemo(
    () => selectedRowsFromMaps(selection.selected, allFilesByPath, staleSet),
    [allFilesByPath, selection.selected, staleSet],
  );
  const selectedNeedsProjectMetadata = useMemo(
    () =>
      activeTab === "selected" &&
      selection.selected.some((id) => !diffFileByPath.has(id.path) && !allFilesByPath.has(id.path)),
    [activeTab, allFilesByPath, diffFileByPath, selection.selected],
  );
  const visibleFiles = useMemo(() => {
    if (activeTab === "project") {
      return projectTreeFiles;
    }
    if (activeTab === "selected") {
      return selectedTreeFiles;
    }
    return diffFiles;
  }, [activeTab, diffFiles, projectTreeFiles, selectedTreeFiles]);
  const treeIndex = useMemo(
    () => buildTreeIndex(visibleFiles, deferredSearch),
    [deferredSearch, visibleFiles],
  );
  const treeRows = useMemo(
    () => treeRowsFromIndex(treeIndex, expandedFolders[activeTab], selectedSet, staleSet),
    [activeTab, expandedFolders, selectedSet, staleSet, treeIndex],
  );
  const selectedTokenTotal = useMemo(
    () =>
      selection.selected.reduce(
        (sum, id) => sum + (allFilesByPath.get(id.path)?.tokenCount ?? 0),
        0,
      ),
    [allFilesByPath, selection.selected],
  );

  useEffect(() => {
    if (
      !repo ||
      !summary ||
      (activeTab !== "project" && !selectedNeedsProjectMetadata) ||
      !currentDiffKey ||
      projectLoadedForKey === currentDiffKey
    ) {
      return;
    }
    setIsProjectLoading(true);
    void listProjectFiles(repo.repoId, undefined, undefined, reviewSettings)
      .then((files) => {
        setProjectFiles(files);
        setProjectLoadedForKey(currentDiffKey);
        setExpandedFolders((current) => ({
          ...current,
          project: new Set(),
        }));
      })
      .catch((caught: unknown) => setError(String(caught)))
      .finally(() => setIsProjectLoading(false));
  }, [
    activeTab,
    currentDiffKey,
    projectLoadedForKey,
    repo,
    reviewSettings,
    selectedNeedsProjectMetadata,
    setError,
    summary,
  ]);

  function setExpandedForTab(tab: TabKey, folders: Set<string>) {
    setExpandedFolders((current) => ({ ...current, [tab]: folders }));
  }

  return {
    activeTab,
    allFilesByPath,
    currentDiffKey,
    diffFiles,
    expandedFolders,
    isProjectLoading,
    projectFiles,
    projectLoadedForKey,
    projectTreeFiles,
    search,
    selectedSet,
    selectedTokenTotal,
    selection,
    setActiveTab,
    setExpandedFolders,
    setExpandedForTab,
    setProjectFiles,
    setProjectLoadedForKey,
    setSearch,
    setSelection,
    staleSet,
    treeRows,
    visibleFiles,
  };
}
