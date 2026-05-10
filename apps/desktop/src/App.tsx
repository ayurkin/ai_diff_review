import { useMemo, useRef, useState, type CSSProperties } from "react";
import { type DiffMode, type RefInfo, type RepoSnapshot } from "@/api";
import { AppShell } from "@/AppShell";
import { clampSidebarWidth, copyText } from "@/lib/appState";
import { DEFAULT_SETTINGS, type DesktopSettings, type RepoWorkspaceState, saveDesktopSettings, toReviewSettings } from "@/lib/settings";
import { refreshDiffState } from "@/features/compare/refreshDiffState";
import { useCompareController } from "@/features/compare/useCompareController";
import { useFileTreeActions } from "@/features/files/useFileTreeActions";
import { useFileTreeController } from "@/features/files/useFileTreeController";
import { useRepositoryController } from "@/features/repo/useRepositoryController";
import { useInspectorActions, useInspectorState } from "@/features/inspector/useInspectorController";
import { usePromptController } from "@/features/prompt/usePromptController";
import { usePersistentSidebar } from "@/lib/usePersistentSidebar";
import { useDesktopStartup } from "@/lib/useDesktopStartup";
import { useFontShortcuts } from "@/lib/useFontShortcuts";
import { useResolvedTheme } from "@/lib/useResolvedTheme";
import { useToastState } from "@/lib/useToastState";
import { useWorkspacePersistence } from "@/lib/useWorkspacePersistence";

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [refs, setRefs] = useState<RefInfo[]>([]);
  const { setError, setToast, showToast, toast } = useToastState();
  const [isBusy, setIsBusy] = useState(false);
  const diffLoadSeq = useRef(0);
  const inspector = useInspectorState();
  const {
    fileContentCaches, fileDiff, fileLoadSeq, filePreview, fileViewModes, getInitialLine,
    inspectorMode, isFileLoading, openedPath, setEditorLine, setFileDiff, setFilePreview,
    setFileViewModes, setInspectorMode, setIsFileLoading, setOpenedPath,
  } = inspector;
  const { workspaceRef, setSidebarWidth, handleSplitPointerDown, handleSplitDoubleClick } =
    usePersistentSidebar(persistSidebarWidth);

  useFontShortcuts(setSettings);
  const resolvedTheme = useResolvedTheme(settings.theme);

  const reviewSettings = useMemo(() => toReviewSettings(settings), [settings]);
  const compare = useCompareController({
    repo,
    refs,
    reviewSettings,
    openedPath,
    refreshDiff,
    setBusy: setIsBusy,
    setError,
    showToast,
  });
  const {
    baseBranch, baseCommit, baseCommitNextSkip, baseCommits, branchRefs, compareBranch,
    compareCommit, compareCommitNextSkip, compareCommits, loadingMoreCommits, mode,
    renameDetection, setBaseBranch, setBaseCommit, setBaseCommitNextSkip, setBaseCommits,
    setCompareBranch, setCompareCommit, setCompareCommitNextSkip, setCompareCommits, setMode,
    setSummary, summary,
  } = compare;
  const {
    activeTab, currentDiffKey, diffFiles, isProjectLoading, projectLoadedForKey,
    projectTreeFiles, search, selectedSet, selectedTokenTotal, selection, setActiveTab,
    setExpandedFolders, setExpandedForTab, setProjectFiles, setProjectLoadedForKey, setSearch,
    setSelection, treeRows, visibleFiles,
  } = useFileTreeController({ repo, summary, reviewSettings, setError });
  const treeRowHeight = useMemo(
    () => Math.max(22, Math.round(settings.uiFontSize * 2)),
    [settings.uiFontSize],
  );
  const appShellStyle = useMemo(
    () =>
      ({
        "--ui-font-size": `${settings.uiFontSize}px`,
        "--tree-row-height": `${treeRowHeight}px`,
      }) as CSSProperties,
    [settings.uiFontSize, treeRowHeight],
  );
  const {
    copyPrompt, handlePromptDraftChange, previewPrompt, promptComposerOpen, promptDraft,
    promptPreview, savePromptComposerSettings, setPromptComposerOpen, setPromptDraft,
  } = usePromptController({
    settingsLoaded,
    repo,
    currentDiffKey,
    selection,
    setSettings,
    setError,
    setBusy: setIsBusy,
    setToast,
  });
  const { persistWorkspace, persistWorkspaceForRepo } = useWorkspacePersistence({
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
  });
  const { changeInspectorMode, loadFileDetails, openFile } = useInspectorActions({
    repo,
    currentDiffKey,
    selection,
    persistWorkspace,
    setError,
    state: inspector,
  });
  const fileTreeActions = useFileTreeActions({
    repo,
    activeTab,
    selection,
    visibleFiles,
    setActiveTab,
    setExpandedFolders,
    setSelection,
    setError,
    persistWorkspace,
  });

  const { chooseRepository: handleChooseRepository, openRepository } = useRepositoryController({
    settings, mode, renameDetection, fileContentCaches, setSettings, setRepo, setRefs,
    setSelection, setOpenedPath, setFileDiff, setFilePreview, setInspectorMode, setProjectFiles,
    setProjectLoadedForKey, setBaseBranch, setCompareBranch, setBaseCommit, setCompareCommit,
    setBaseCommits, setCompareCommits, setBaseCommitNextSkip, setCompareCommitNextSkip, setMode,
    setActiveTab, setFileViewModes, setBusy: setIsBusy, setError, setToast, refreshDiff,
  });

  useDesktopStartup({
    setSettings,
    setPromptDraft,
    setSidebarWidth,
    setSettingsLoaded,
    onOpenRepository: openRepository,
  });

  async function refreshDiff(
    repoRoot: string,
    repoId: string,
    base: string,
    compare: string,
    baseSha: string,
    compareSha: string,
    nextMode: DiffMode,
    nextRenameDetection = renameDetection,
    activeSettings = reviewSettings,
    preferredPath = openedPath,
    restoreWorkspace?: RepoWorkspaceState,
    options: { autoOpenFirst?: boolean; deferOpen?: boolean } = { autoOpenFirst: true },
  ) {
    await refreshDiffState({
      repoRoot, repoId, base, compare, baseSha, compareSha, mode: nextMode,
      renameDetection: nextRenameDetection, reviewSettings: activeSettings, preferredPath,
      restoreWorkspace, options, settings, diffLoadSeq, fileLoadSeq, setPromptDraft, setSummary,
      setSelection, setProjectFiles, setProjectLoadedForKey, setFileDiff, setFilePreview,
      setOpenedPath, setIsFileLoading, setInspectorMode, setExpandedForTab, loadFileDetails,
      persistWorkspaceForRepo,
    });
  }

  async function handleSaveSettings(nextSettings: DesktopSettings) {
    setSettings(nextSettings);
    await saveDesktopSettings(nextSettings);
    setProjectLoadedForKey("");
    if (repo) {
      await refreshDiff(
        repo.root,
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
        renameDetection,
        toReviewSettings(nextSettings),
        openedPath,
      );
      showToast("Filters saved");
    }
  }

  function persistSidebarWidth(width: number) {
    const nextWidth = clampSidebarWidth(width, workspaceRef.current);
    setSettings((current) => {
      if (current.sidebarWidthPx === nextWidth) {
        return current;
      }
      const nextSettings = { ...current, sidebarWidthPx: nextWidth };
      void saveDesktopSettings(nextSettings);
      return nextSettings;
    });
  }

  async function handleCopyTreePaths(paths: string[], absolute: boolean) {
    if (paths.length === 0) {
      return;
    }
    const repoRoot = repo?.root.replace(/\/$/, "");
    const text = paths
      .map((path) => (absolute && repoRoot ? `${repoRoot}/${path}` : path))
      .join("\n");
    try {
      await copyText(text);
      showToast(
        paths.length === 1
          ? `Copied ${absolute ? "full" : "relative"} path`
          : `Copied ${paths.length} paths`,
      );
    } catch (caught) {
      setError(String(caught));
    }
  }

  const appShellProps = {
    activeTab, appShellStyle, baseBranch, baseCommit, baseCommitNextSkip, baseCommits, branchRefs,
    compareBranch, compareCommit, compareCommitNextSkip, compareCommits, currentDiffKey, diffFiles,
    fileDiff, filePreview, handleSplitDoubleClick, handleSplitPointerDown, inspectorMode, isBusy,
    isFileLoading, isProjectLoading, loadingMoreCommits, mode, openedPath, projectLoadedForKey,
    projectTreeFiles, promptComposerOpen, promptDraft, promptPreview, renameDetection, repo, search,
    resolvedTheme, selectedSet, selectedTokenTotal, selectionCount: selection.selected.length,
    settings, settingsOpen, summary, toast, treeRows, treeRowHeight, visibleFiles, workspaceRef,
    getInitialLine,
    onActiveTabChange: fileTreeActions.changeActiveTab,
    onBranchChange: (side: "base" | "compare", value: string) => void compare.changeBranch(side, value),
    onChooseRepository: () => void handleChooseRepository(),
    onCollapseAll: fileTreeActions.collapseAll,
    onCommitChange: (side: "base" | "compare", value: string) => void compare.changeCommit(side, value),
    onCopyTreePaths: (paths: string[], absolute: boolean) => void handleCopyTreePaths(paths, absolute),
    onCopyPrompt: (nextPromptDraft: string) => void copyPrompt(nextPromptDraft),
    onDiffLayoutChange: (diffLayout: DesktopSettings["diffLayout"]) => {
      setSettings((current) => {
        if (current.diffLayout === diffLayout) {
          return current;
        }
        const nextSettings = { ...current, diffLayout };
        void saveDesktopSettings(nextSettings);
        return nextSettings;
      });
    },
    onEditorLineChange: setEditorLine,
    onExpandAll: fileTreeActions.expandAll,
    onInspectorModeChange: (nextMode: Parameters<typeof changeInspectorMode>[0]) => void changeInspectorMode(nextMode),
    onLoadMoreCommits: (side: "base" | "compare") => void compare.loadMoreCommits(side),
    onModeChange: (value: string) => void compare.changeMode(value),
    onOpenFile: (file: Parameters<typeof openFile>[0]) => void openFile(file),
    onOpenPrompt: () => setPromptComposerOpen(true),
    onOpenRecent: (recent: string) => void openRepository(recent),
    onOpenSettings: () => setSettingsOpen(true),
    onPromptDraftChange: handlePromptDraftChange,
    onPromptError: setError,
    onPromptPreview: (nextSettings: DesktopSettings, nextPromptDraft: string) => void previewPrompt(nextSettings, nextPromptDraft),
    onRefresh: () => void compare.refreshCurrentDiff(),
    onRenameDetectionChange: (value: boolean) => void compare.changeRenameDetection(value),
    onSavePromptSettings: (nextSettings: DesktopSettings) => void savePromptComposerSettings(nextSettings),
    onSaveSettings: (nextSettings: DesktopSettings) => void handleSaveSettings(nextSettings),
    onSearchChange: setSearch,
    onSetPromptComposerOpen: setPromptComposerOpen,
    onSetSettingsOpen: setSettingsOpen,
    onSetFilesSelection: (ids: Parameters<typeof fileTreeActions.setFilesSelection>[0], selected: boolean) =>
      void fileTreeActions.setFilesSelection(ids, selected),
    onSetVisibleSelection: (selected: boolean) => void fileTreeActions.setVisibleSelection(selected),
    onToggleExpanded: fileTreeActions.toggleExpanded,
    onToggleFile: (id: Parameters<typeof fileTreeActions.toggleFile>[0]) => void fileTreeActions.toggleFile(id),
    onToggleFolder: (ids: Parameters<typeof fileTreeActions.toggleFolder>[0], selected: boolean) =>
      void fileTreeActions.toggleFolder(ids, selected),
  };

  return <AppShell {...appShellProps} />;
}
