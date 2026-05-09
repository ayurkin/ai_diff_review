import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  type CommitInfo,
  type DiffMode,
  type DiffSummary,
  type FileId,
  fileKey,
  type FileDiff,
  type FilePreview,
  type RefInfo,
  type RepoSnapshot,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { PromptComposerSheet } from "@/components/PromptComposerSheet";
import { SettingsSheet } from "@/components/SettingsSheet";
import {
  clampSidebarWidth,
  DEFAULT_PROMPT_DRAFT,
  expandedParentFolders,
  type TabKey,
  type ToastState,
} from "@/lib/appState";
import { formatTokens, type TreeFile } from "@/lib/fileTree";
import {
  DEFAULT_SETTINGS,
  type DesktopSettings,
  normalizeInstruction,
  type RepoWorkspaceState,
  saveDesktopSettings,
  toReviewSettings,
} from "@/lib/settings";
import { CompareBar } from "@/features/compare/CompareBar";
import {
  changeBranchState,
  changeCommitState,
  changeModeState,
  changeRenameDetectionState,
  loadMoreCommitsState,
  refreshCurrentDiffState,
} from "@/features/compare/compareActions";
import { refreshDiffState } from "@/features/compare/refreshDiffState";
import { FileSidebar } from "@/features/files/FileSidebar";
import { setManySelection, toggleFileSelection } from "@/features/files/selectionActions";
import { useFileTreeController } from "@/features/files/useFileTreeController";
import { InspectorPane } from "@/features/inspector/InspectorPane";
import { PromptBar } from "@/features/prompt/PromptBar";
import { RepositoryBar } from "@/features/repo/RepositoryBar";
import { chooseRepository, openRepositoryState } from "@/features/repo/repositoryActions";
import {
  changeInspectorModeState,
  type FileContentCaches,
  loadFileDetailsState,
} from "@/features/inspector/fileInspectorActions";
import { usePromptActions } from "@/features/prompt/usePromptActions";
import { usePersistentSidebar } from "@/lib/usePersistentSidebar";
import { useDesktopStartup } from "@/lib/useDesktopStartup";
import { useFontShortcuts } from "@/lib/useFontShortcuts";
import { usePromptDraftPersistence } from "@/lib/usePromptDraftPersistence";
import { useWorkspacePersistence } from "@/lib/useWorkspacePersistence";

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptComposerOpen, setPromptComposerOpen] = useState(false);
  const [promptPreview, setPromptPreview] = useState("");
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [refs, setRefs] = useState<RefInfo[]>([]);
  const [baseBranch, setBaseBranch] = useState("");
  const [compareBranch, setCompareBranch] = useState("");
  const [baseCommit, setBaseCommit] = useState("");
  const [compareCommit, setCompareCommit] = useState("");
  const [baseCommits, setBaseCommits] = useState<CommitInfo[]>([]);
  const [compareCommits, setCompareCommits] = useState<CommitInfo[]>([]);
  const [baseCommitNextSkip, setBaseCommitNextSkip] = useState<number | undefined>();
  const [compareCommitNextSkip, setCompareCommitNextSkip] = useState<number | undefined>();
  const [loadingMoreCommits, setLoadingMoreCommits] = useState<"base" | "compare" | null>(null);
  const [mode, setMode] = useState<DiffMode>("mergeBase");
  const [renameDetection, setRenameDetection] = useState(true);
  const [summary, setSummary] = useState<DiffSummary | null>(null);
  const [openedPath, setOpenedPath] = useState("");
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [filePreview, setFilePreview] = useState<FilePreview | null>(null);
  const [inspectorMode, setInspectorMode] = useState<InspectorViewMode>("diff");
  const [fileViewModes, setFileViewModes] = useState<Record<string, InspectorViewMode>>({});
  const [isFileLoading, setIsFileLoading] = useState(false);
  const [promptDraft, setPromptDraft] = useState(DEFAULT_PROMPT_DRAFT);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<ToastState>(null);
  const [isBusy, setIsBusy] = useState(false);
  const diffLoadSeq = useRef(0);
  const fileLoadSeq = useRef(0);
  const editorLineByPath = useRef<Record<string, number>>({});
  const fileContentCaches = useRef<FileContentCaches>({
    diffs: new Map(),
    previews: new Map(),
  });
  const {
    workspaceRef,
    setSidebarWidth,
    handleSplitPointerDown,
    handleSplitDoubleClick,
  } = usePersistentSidebar(persistSidebarWidth);

  useDesktopStartup({
    setSettings,
    setPromptDraft,
    setSidebarWidth,
    setSettingsLoaded,
    onOpenRepository: openRepository,
  });

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timeout = window.setTimeout(() => setToast(null), toast.kind === "error" ? 6000 : 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (error) {
      setToast({ message: error, kind: "error" });
    }
  }, [error]);

  useFontShortcuts(setSettings);

  const reviewSettings = useMemo(() => toReviewSettings(settings), [settings]);
  const branchRefs = refs;
  const {
    activeTab,
    currentDiffKey,
    diffFiles,
    isProjectLoading,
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
    treeRows,
    visibleFiles,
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

  usePromptDraftPersistence({
    settingsLoaded,
    repoRoot: repo?.root,
    diffKey: currentDiffKey,
    promptDraft,
    setSettings,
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

  const {
    copyPrompt,
    savePrompt,
    previewPrompt,
  } = usePromptActions({
    repo,
    selection,
    setPreview: setPromptPreview,
    setError,
    setBusy: setIsBusy,
    showToast,
  });
  const commitSetters = {
    setBaseCommits,
    setCompareCommits,
    setBaseCommitNextSkip,
    setCompareCommitNextSkip,
  };
  const repositorySetters = {
    setSettings,
    setRepo,
    setRefs,
    setSelection,
    setOpenedPath,
    setFileDiff,
    setFilePreview,
    setInspectorMode,
    setProjectFiles,
    setProjectLoadedForKey,
    setBaseBranch,
    setCompareBranch,
    setBaseCommit,
    setCompareCommit,
    setBaseCommits,
    setCompareCommits,
    setBaseCommitNextSkip,
    setCompareCommitNextSkip,
    setMode,
    setActiveTab,
    setFileViewModes,
    setBusy: setIsBusy,
    setError,
  };

  async function handleChooseRepository() {
    await chooseRepository({ settings, openRepository, setError });
  }

  function showToast(message: string, kind: "info" | "error" = "info") {
    if (message) {
      setToast({ message, kind });
    }
  }

  async function openRepository(
    path: string,
    options: { restoreWorkspace?: boolean; settingsOverride?: DesktopSettings } = {},
  ) {
    await openRepositoryState({
      path,
      options,
      settings,
      mode,
      renameDetection,
      fileContentCaches,
      setters: repositorySetters,
      refreshDiff,
      showToast,
    });
  }

  async function loadMoreCommits(side: "base" | "compare") {
    await loadMoreCommitsState({
      repo,
      side,
      branch: side === "base" ? baseBranch : compareBranch,
      nextSkip: side === "base" ? baseCommitNextSkip : compareCommitNextSkip,
      setters: commitSetters,
      setLoadingMoreCommits,
      setError,
    });
  }

  async function refreshCurrentDiff() {
    await refreshCurrentDiffState({
      repo,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      mode,
      renameDetection,
      reviewSettings,
      openedPath,
      refreshDiff,
      setBusy: setIsBusy,
      setError,
      showToast,
    });
  }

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
      repoRoot,
      repoId,
      base,
      compare,
      baseSha,
      compareSha,
      mode: nextMode,
      renameDetection: nextRenameDetection,
      reviewSettings: activeSettings,
      preferredPath,
      restoreWorkspace,
      options,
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
    });
  }

  async function loadFileDetails(
    repoId: string,
    file: TreeFile,
    nextMode?: InspectorViewMode,
    cacheScopeOverride?: string,
  ) {
    await loadFileDetailsState({
      repoId,
      file,
      mode: nextMode,
      cacheScopeOverride,
      currentDiffKey,
      fileViewModes,
      selection,
      fileLoadSeq,
      fileContentCaches,
      setOpenedPath,
      setInspectorMode,
      setIsFileLoading,
      setFileDiff,
      setFilePreview,
      setError,
      persistWorkspace,
    });
  }

  async function handleInspectorModeChange(nextMode: InspectorViewMode) {
    if (!repo || !openedPath) {
      return;
    }
    await changeInspectorModeState({
      repoId: repo.repoId,
      openedPath,
      mode: nextMode,
      fileViewModes,
      selection,
      currentDiffKey,
      fileDiff,
      filePreview,
      fileLoadSeq,
      fileContentCaches,
      setInspectorMode,
      setFileViewModes,
      setIsFileLoading,
      setFilePreview,
      setError,
      persistWorkspace,
    });
  }

  async function handleOpenFile(file: TreeFile) {
    if (!repo) {
      return;
    }
    await loadFileDetails(repo.repoId, file);
  }

  async function handleToggleFile(id: FileId) {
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

  async function handleSetMany(ids: FileId[], selected: boolean) {
    if (!repo) {
      return;
    }
    await setManySelection({
      repoId: repo.repoId,
      ids,
      selected,
      setSelection,
      setError,
      persistWorkspace,
    });
  }

  async function setVisibleSelection(selected: boolean) {
    const ids = visibleFiles.map((file) => file.id);
    await handleSetMany(ids, selected);
  }

  async function handleBranchChange(side: "base" | "compare", branch: string) {
    await changeBranchState({
      repo,
      side,
      branch,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      mode,
      renameDetection,
      setters: commitSetters,
      setBaseBranch,
      setCompareBranch,
      setBaseCommit,
      setCompareCommit,
      refreshDiff,
    });
  }

  async function handleCommitChange(side: "base" | "compare", sha: string) {
    await changeCommitState({
      repo,
      side,
      sha,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      mode,
      renameDetection,
      setBaseCommit,
      setCompareCommit,
      setMode,
      refreshDiff,
    });
  }

  async function handleModeChange(value: string) {
    await changeModeState({
      repo,
      value,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      renameDetection,
      setMode,
      refreshDiff,
    });
  }

  async function handleRenameDetectionChange(enabled: boolean) {
    await changeRenameDetectionState({
      repo,
      enabled,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      mode,
      setRenameDetection,
      refreshDiff,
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

  async function handleSavePromptComposerSettings(nextSettings: DesktopSettings) {
    const updatedSettings = {
      ...nextSettings,
      lastInstruction: normalizeInstruction(promptDraft),
    };
    setSettings(updatedSettings);
    await saveDesktopSettings(updatedSettings);
    showToast("Prompt saved");
  }

  function handlePromptDraftChange(value: string) {
    setPromptDraft(value);
    setPromptPreview("");
  }

  function handleActiveTabChange(value: string) {
    const nextTab = value as TabKey;
    setActiveTab(nextTab);
    persistWorkspace({ activeList: nextTab }, selection);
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

  return (
    <main className="dark app-shell" style={appShellStyle}>
      <RepositoryBar
        repo={repo}
        recentRepos={settings.recentRepos}
        isBusy={isBusy}
        onChooseRepository={() => void handleChooseRepository()}
        onOpenRecent={(recent) => void openRepository(recent)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <CompareBar
        baseBranch={baseBranch}
        compareBranch={compareBranch}
        baseCommit={baseCommit}
        compareCommit={compareCommit}
        refs={branchRefs}
        baseCommits={baseCommits}
        compareCommits={compareCommits}
        baseCommitNextSkip={baseCommitNextSkip}
        compareCommitNextSkip={compareCommitNextSkip}
        loadingMoreCommits={loadingMoreCommits}
        mode={mode}
        renameDetection={renameDetection}
        summary={summary}
        disabled={!repo}
        isBusy={isBusy}
        onBranchChange={(side, value) => void handleBranchChange(side, value)}
        onCommitChange={(side, value) => void handleCommitChange(side, value)}
        onLoadMoreCommits={(side) => void loadMoreCommits(side)}
        onRefresh={() => void refreshCurrentDiff()}
        onModeChange={(value) => void handleModeChange(value)}
        onRenameDetectionChange={(value) => void handleRenameDetectionChange(value)}
      />

      <section className="workspace" ref={workspaceRef}>
        <FileSidebar
          rows={treeRows}
          selected={selectedSet}
          activePath={openedPath}
          activeTab={activeTab}
          search={search}
          rowHeight={treeRowHeight}
          visibleFiles={visibleFiles}
          diffCount={diffFiles.length}
          projectCount={projectTreeFiles.length}
          selectedCount={selection.selected.length}
          projectLoadedForCurrentDiff={projectLoadedForKey === currentDiffKey}
          isProjectLoading={isProjectLoading}
          disabled={!repo}
          onSearchChange={setSearch}
          onActiveTabChange={handleActiveTabChange}
          onSetVisibleSelection={(selected) => void setVisibleSelection(selected)}
          onExpandAll={() =>
            setExpandedForTab(
              activeTab,
              expandedParentFolders(visibleFiles.map((file) => file.path)),
            )
          }
          onCollapseAll={() => setExpandedForTab(activeTab, new Set())}
          onToggleFile={(id) => void handleToggleFile(id)}
          onToggleFolder={(ids, selected) => void handleSetMany(ids, selected)}
          onToggleExpanded={(path) => {
            setExpandedFolders((current) => {
              const nextSet = new Set(current[activeTab]);
              if (nextSet.has(path)) {
                nextSet.delete(path);
              } else {
                nextSet.add(path);
              }
              return { ...current, [activeTab]: nextSet };
            });
          }}
          onOpen={(file) => void handleOpenFile(file)}
        />

        <button
          type="button"
          className="split-handle"
          aria-label="Resize file tree"
          onPointerDown={handleSplitPointerDown}
          onDoubleClick={handleSplitDoubleClick}
        />

        <InspectorPane
          diff={fileDiff}
          preview={filePreview}
          viewMode={inspectorMode}
          selected={Boolean(fileDiff && selectedSet.has(fileKey(fileDiff.file.id)))}
          isLoading={isFileLoading}
          editorFontSize={settings.editorFontSize}
          mouseWheelEditorZoom={settings.mouseWheelEditorZoom}
          getInitialLine={(path) => editorLineByPath.current[path]}
          onEditorLineChange={(path, line) => {
            editorLineByPath.current[path] = line;
          }}
          onToggleSelected={(id) => void handleToggleFile(id)}
          onViewModeChange={(nextMode) => void handleInspectorModeChange(nextMode)}
        />
      </section>

      <PromptBar
        changedCount={summary?.files.length ?? null}
        selectedCount={selection.selected.length}
        selectedTokenLabel={formatTokens(selectedTokenTotal)}
        disabled={!repo}
        isBusy={isBusy}
        onOpenPrompt={() => setPromptComposerOpen(true)}
        onSavePrompt={() => void savePrompt(promptDraft)}
        onCopyPrompt={() => void copyPrompt(promptDraft)}
      />

      {toast ? <div className={`app-toast toast-${toast.kind}`}>{toast.message}</div> : null}

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onOpenChange={setSettingsOpen}
        onSave={(nextSettings) => void handleSaveSettings(nextSettings)}
      />
      <PromptComposerSheet
        open={promptComposerOpen}
        settings={settings}
        promptDraft={promptDraft}
        preview={promptPreview}
        selectedCount={selection.selected.length}
        selectedTokenLabel={formatTokens(selectedTokenTotal)}
        isBusy={isBusy}
        onOpenChange={setPromptComposerOpen}
        onPromptDraftChange={handlePromptDraftChange}
        onSaveSettings={(nextSettings) => void handleSavePromptComposerSettings(nextSettings)}
        onError={setError}
        onPreview={(nextSettings, nextPromptDraft) => void previewPrompt(nextSettings, nextPromptDraft)}
        onCopyPrompt={(nextPromptDraft) => void copyPrompt(nextPromptDraft)}
        onSavePrompt={(nextPromptDraft) => void savePrompt(nextPromptDraft)}
      />
    </main>
  );
}
