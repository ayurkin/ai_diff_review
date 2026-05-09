import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  type CommitInfo,
  type DiffMode,
  type DiffSummary,
  type FileId,
  fileKey,
  type FileDiff,
  type FilePreview,
  listCommits,
  loadFilePreview,
  listProjectFiles,
  listRefs,
  openRepo,
  type ProjectFile,
  type RefInfo,
  type RepoSnapshot,
  type SelectionSnapshot,
  setDiffSpec,
  updateSelection,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { PromptComposerSheet } from "@/components/PromptComposerSheet";
import { SettingsSheet } from "@/components/SettingsSheet";
import {
  appendUniqueCommits,
  chooseBaseBranch,
  clampSidebarWidth,
  defaultExpandedForDiff,
  DEFAULT_PROMPT_DRAFT,
  diffKey,
  EMPTY_EXPANDED,
  EMPTY_SELECTION,
  expandedParentFolders,
  type TabKey,
  type ToastState,
  toggleSnapshot,
  validBranch,
  validCommit,
} from "@/lib/appState";
import {
  buildFileMap,
  buildTreeRows,
  diffToTreeFile,
  formatTokens,
  projectToTreeFile,
  selectedRowsFromMaps,
  type TreeFile,
} from "@/lib/fileTree";
import {
  DEFAULT_SETTINGS,
  type DesktopSettings,
  normalizeInstruction,
  type RepoWorkspaceState,
  rememberRepo,
  saveDesktopSettings,
  toReviewSettings,
} from "@/lib/settings";
import { CompareBar } from "@/features/compare/CompareBar";
import { FileSidebar } from "@/features/files/FileSidebar";
import { InspectorPane } from "@/features/inspector/InspectorPane";
import { PromptBar } from "@/features/prompt/PromptBar";
import { RepositoryBar } from "@/features/repo/RepositoryBar";
import {
  cachedPreviewForDiff,
  type FileContentCaches,
  loadTreeFileContent,
  rememberPreviewForDiff,
} from "@/features/inspector/fileContentCache";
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
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [projectLoadedForKey, setProjectLoadedForKey] = useState("");
  const [isProjectLoading, setIsProjectLoading] = useState(false);
  const [selection, setSelection] = useState<SelectionSnapshot>(EMPTY_SELECTION);
  const [activeTab, setActiveTab] = useState<TabKey>("diff");
  const [search, setSearch] = useState("");
  const [expandedFolders, setExpandedFolders] =
    useState<Record<TabKey, Set<string>>>(EMPTY_EXPANDED);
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
  const visibleFiles = useMemo(() => {
    if (activeTab === "project") {
      return projectTreeFiles;
    }
    if (activeTab === "selected") {
      return selectedTreeFiles;
    }
    return diffFiles;
  }, [activeTab, diffFiles, projectTreeFiles, selectedTreeFiles]);
  const treeRows = useMemo(
    () => buildTreeRows(visibleFiles, expandedFolders[activeTab], selectedSet, search, staleSet),
    [activeTab, expandedFolders, search, selectedSet, staleSet, visibleFiles],
  );
  const appShellStyle = useMemo(
    () =>
      ({
        "--ui-font-size": `${settings.uiFontSize}px`,
      }) as CSSProperties,
    [settings.uiFontSize],
  );

  usePromptDraftPersistence({
    settingsLoaded,
    repoRoot: repo?.root,
    diffKey: currentDiffKey,
    promptDraft,
    setSettings,
  });
  const selectedTokenTotal = useMemo(
    () =>
      selection.selected.reduce(
        (sum, id) => sum + (allFilesByPath.get(id.path)?.tokenCount ?? 0),
        0,
      ),
    [allFilesByPath, selection.selected],
  );
  useEffect(() => {
    if (!repo || !summary || activeTab !== "project" || !currentDiffKey || projectLoadedForKey === currentDiffKey) {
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
  }, [activeTab, currentDiffKey, projectLoadedForKey, repo, reviewSettings, summary]);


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

  async function handleChooseRepository() {
    setError("");
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        title: "Choose Repository",
      });
      if (typeof selected === "string") {
        await openRepository(selected);
      }
    } catch {
      const fallback = window.prompt("Repository path", settings.recentRepos[0] ?? "");
      if (fallback) {
        await openRepository(fallback);
      }
    }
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
    const sourceSettings = options.settingsOverride ?? settings;
    setIsBusy(true);
    setError("");
    showToast("Opening repository");
    try {
      const opened = await openRepo(path);
      const nextSettings = rememberRepo(sourceSettings, opened.snapshot.root);
      const workspace = options.restoreWorkspace
        ? nextSettings.workspacesByRepo[opened.snapshot.root]
        : undefined;
      setSettings(nextSettings);
      await saveDesktopSettings(nextSettings);
      setRepo(opened.snapshot);
      setSelection(opened.selection);
      setOpenedPath("");
      setFileDiff(null);
      setFilePreview(null);
      setInspectorMode("diff");
      setProjectFiles([]);
      setProjectLoadedForKey("");
      fileContentCaches.current.diffs.clear();
      fileContentCaches.current.previews.clear();

      const nextRefs = await listRefs(opened.snapshot.repoId);
      setRefs(nextRefs);
      const locals = nextRefs.filter((ref) => ref.kind === "local").map((ref) => ref.name);
      const branchNames = nextRefs.map((ref) => ref.name);
      const fallbackTarget = chooseBaseBranch(locals.length ? locals : branchNames);
      const fallbackSource =
        opened.snapshot.currentBranch && branchNames.includes(opened.snapshot.currentBranch)
          ? opened.snapshot.currentBranch
          : branchNames.find((name) => name !== fallbackTarget) ?? fallbackTarget;
      const nextBase = validBranch(workspace?.targetBranch, branchNames) ?? fallbackTarget;
      const nextCompare = validBranch(workspace?.sourceBranch, branchNames) ?? fallbackSource;
      const nextMode = workspace?.comparisonMode ?? mode;

      const [targetCommits, sourceCommits] = await Promise.all([
        listCommits(opened.snapshot.repoId, nextBase),
        listCommits(opened.snapshot.repoId, nextCompare),
      ]);
      const nextBaseCommit = validCommit(workspace?.targetCommit, targetCommits.commits);
      const nextCompareCommit = validCommit(workspace?.sourceCommit, sourceCommits.commits);

      setBaseBranch(nextBase);
      setCompareBranch(nextCompare);
      setBaseCommit(nextBaseCommit);
      setCompareCommit(nextCompareCommit);
      setBaseCommits(targetCommits.commits);
      setCompareCommits(sourceCommits.commits);
      setBaseCommitNextSkip(targetCommits.nextSkip);
      setCompareCommitNextSkip(sourceCommits.nextSkip);
      setMode(nextMode);
      setActiveTab(workspace?.activeList ?? "diff");
      setFileViewModes(workspace?.fileViewModeByPath ?? {});
      await refreshDiff(
        opened.snapshot.root,
        opened.snapshot.repoId,
        nextBase,
        nextCompare,
        nextBaseCommit,
        nextCompareCommit,
        nextMode,
        renameDetection,
        toReviewSettings(nextSettings),
        workspace?.openedPath,
        workspace,
        {
          autoOpenFirst: !options.restoreWorkspace,
          deferOpen: options.restoreWorkspace,
        },
      );
      showToast(`Opened ${opened.snapshot.root}`);
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function loadCommitOptions(
    repoId: string,
    branch: string,
    side: "base" | "compare",
  ) {
    if (!branch) {
      if (side === "base") {
        setBaseCommits([]);
      } else {
        setCompareCommits([]);
      }
      return [];
    }
    const page = await listCommits(repoId, branch);
    if (side === "base") {
      setBaseCommits(page.commits);
      setBaseCommitNextSkip(page.nextSkip);
    } else {
      setCompareCommits(page.commits);
      setCompareCommitNextSkip(page.nextSkip);
    }
    return page.commits;
  }

  async function loadMoreCommits(side: "base" | "compare") {
    if (!repo) {
      return;
    }
    const branch = side === "base" ? baseBranch : compareBranch;
    const nextSkip = side === "base" ? baseCommitNextSkip : compareCommitNextSkip;
    if (!branch || nextSkip === undefined) {
      return;
    }
    setLoadingMoreCommits(side);
    try {
      const page = await listCommits(repo.repoId, branch, nextSkip);
      if (side === "base") {
        setBaseCommits((current) => appendUniqueCommits(current, page.commits));
        setBaseCommitNextSkip(page.nextSkip);
      } else {
        setCompareCommits((current) => appendUniqueCommits(current, page.commits));
        setCompareCommitNextSkip(page.nextSkip);
      }
    } catch (caught) {
      setError(String(caught));
    } finally {
      setLoadingMoreCommits(null);
    }
  }

  async function refreshCurrentDiff() {
    if (!repo) {
      return;
    }
    setIsBusy(true);
    setError("");
    try {
      await refreshDiff(
        repo.root,
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
        renameDetection,
        reviewSettings,
        openedPath,
      );
      showToast("Diff refreshed");
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsBusy(false);
    }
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
        mode: nextMode,
        renameDetection: nextRenameDetection,
      },
      activeSettings,
    );
    if (diffLoadSeq.current !== requestId) {
      return;
    }
    let nextSelection = diffResult.selection;
    const key = diffKey(diffResult.summary);
    const workspaceForPrompt = restoreWorkspace ?? settings.workspacesByRepo[repoRoot];
    setPromptDraft(
      workspaceForPrompt?.promptDraftByDiffKey?.[key] ??
        settings.lastInstruction ??
        DEFAULT_PROMPT_DRAFT,
    );
    const restoredPaths = restoreWorkspace?.selectedPathsByDiffKey?.[key];
    if (restoredPaths) {
      await updateSelection(repoId, { type: "clear" });
      nextSelection = restoredPaths.length
        ? await updateSelection(repoId, {
            type: "setMany",
            fileIds: restoredPaths.map((path) => ({ repoId, path })),
            selected: true,
          })
        : await updateSelection(repoId, { type: "clear" });
      if (diffLoadSeq.current !== requestId) {
        return;
      }
    }
    setSummary(diffResult.summary);
    setSelection(nextSelection);
    setProjectFiles([]);
    setProjectLoadedForKey("");

    const preferredOpen = preferredPath
      ? diffResult.summary.files.find((file) => file.path === preferredPath)
      : undefined;
    const nextOpen = preferredOpen ?? (options.autoOpenFirst ? diffResult.summary.files[0] : undefined);
    setExpandedForTab(
      "diff",
      defaultExpandedForDiff(diffResult.summary.files.map((file) => file.path)),
    );
    if (nextOpen) {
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
          comparisonMode: nextMode,
          openedPath: nextOpen.path,
        },
        nextSelection,
        diffResult.summary,
      );
    } else {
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
          comparisonMode: nextMode,
          openedPath: undefined,
        },
        nextSelection,
        diffResult.summary,
      );
    }
  }

  async function loadFileDetails(
    repoId: string,
    file: TreeFile,
    nextMode?: InspectorViewMode,
    cacheScopeOverride?: string,
  ) {
    const requestId = fileLoadSeq.current + 1;
    fileLoadSeq.current = requestId;
    const openingDiff = file.isDiffFile;
    const cacheScope = cacheScopeOverride || currentDiffKey || repoId;
    const resolvedMode = nextMode ?? fileViewModes[file.path] ?? (openingDiff ? "diff" : "content");
    setOpenedPath(file.path);
    setInspectorMode(resolvedMode);
    setIsFileLoading(true);
    setError("");
    if (openingDiff) {
      setFilePreview(null);
    } else {
      setFileDiff(null);
    }
    try {
      const loaded = await loadTreeFileContent({
        repoId,
        file,
        mode: resolvedMode,
        cacheScope,
        caches: fileContentCaches.current,
      });
      if (fileLoadSeq.current !== requestId) {
        return;
      }
      setFileDiff(loaded.diff);
      if (loaded.preview) {
        setFilePreview(loaded.preview);
      }
      persistWorkspace({ openedPath: file.path }, selection);
    } catch (caught) {
      if (fileLoadSeq.current === requestId) {
        if (openingDiff) {
          setFileDiff(null);
        }
        setFilePreview(null);
        setError(String(caught));
      }
    } finally {
      if (fileLoadSeq.current === requestId) {
        setIsFileLoading(false);
      }
    }
  }

  async function handleInspectorModeChange(nextMode: InspectorViewMode) {
    if (!repo || !openedPath) {
      return;
    }
    setInspectorMode(nextMode);
    const nextModes = { ...fileViewModes, [openedPath]: nextMode };
    setFileViewModes(nextModes);
    persistWorkspace({ fileViewModeByPath: nextModes }, selection);
    if (nextMode === "result" && fileDiff && !filePreview) {
      const cacheScope = currentDiffKey || repo.repoId;
      const cachedPreview = cachedPreviewForDiff(
        fileContentCaches.current,
        cacheScope,
        fileDiff,
      );
      if (cachedPreview) {
        rememberPreviewForDiff(fileContentCaches.current, cacheScope, fileDiff, cachedPreview);
        setFilePreview(cachedPreview);
        return;
      }
      const requestId = fileLoadSeq.current + 1;
      fileLoadSeq.current = requestId;
      setIsFileLoading(true);
      try {
        const preview = await loadFilePreview(repo.repoId, fileDiff.file.id);
        if (fileLoadSeq.current !== requestId) {
          return;
        }
        rememberPreviewForDiff(fileContentCaches.current, cacheScope, fileDiff, preview);
        setFilePreview(preview);
      } catch (caught) {
        if (fileLoadSeq.current === requestId) {
          setError(String(caught));
        }
      } finally {
        if (fileLoadSeq.current === requestId) {
          setIsFileLoading(false);
        }
      }
    }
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
    const previous = selection;
    const optimistic = toggleSnapshot(selection, id);
    setSelection(optimistic);
    try {
      const nextSelection = await updateSelection(repo.repoId, { type: "toggle", fileId: id });
      setSelection(nextSelection);
      persistWorkspace({}, nextSelection);
    } catch (caught) {
      setSelection(previous);
      setError(String(caught));
    }
  }

  async function handleSetMany(ids: FileId[], selected: boolean) {
    if (!repo || ids.length === 0) {
      return;
    }
    try {
      const nextSelection = await updateSelection(repo.repoId, {
        type: "setMany",
        fileIds: ids,
        selected,
      });
      setSelection(nextSelection);
      persistWorkspace({}, nextSelection);
    } catch (caught) {
      setError(String(caught));
    }
  }

  async function setVisibleSelection(selected: boolean) {
    const ids = visibleFiles.map((file) => file.id);
    await handleSetMany(ids, selected);
  }

  async function handleBranchChange(side: "base" | "compare", branch: string) {
    if (!repo) {
      return;
    }
    const nextBase = side === "base" ? branch : baseBranch;
    const nextCompare = side === "compare" ? branch : compareBranch;
    const nextBaseCommit = side === "base" ? "" : baseCommit;
    const nextCompareCommit = side === "compare" ? "" : compareCommit;
    if (side === "base") {
      setBaseBranch(branch);
      setBaseCommit("");
    } else {
      setCompareBranch(branch);
      setCompareCommit("");
    }
    await loadCommitOptions(repo.repoId, branch, side);
    await refreshDiff(
      repo.root,
      repo.repoId,
      nextBase,
      nextCompare,
      nextBaseCommit,
      nextCompareCommit,
      mode,
      renameDetection,
    );
  }

  async function handleCommitChange(side: "base" | "compare", sha: string) {
    if (!repo) {
      return;
    }
    const normalized = sha === "tip" ? "" : sha;
    const nextBaseCommit = side === "base" ? normalized : baseCommit;
    const nextCompareCommit = side === "compare" ? normalized : compareCommit;
    const nextMode = normalized ? "exact" : mode;
    if (side === "base") {
      setBaseCommit(normalized);
    } else {
      setCompareCommit(normalized);
    }
    if (nextMode !== mode) {
      setMode(nextMode);
    }
    await refreshDiff(
      repo.root,
      repo.repoId,
      baseBranch,
      compareBranch,
      nextBaseCommit,
      nextCompareCommit,
      nextMode,
      renameDetection,
    );
  }

  async function handleModeChange(value: string) {
    if (!value || (value !== "mergeBase" && value !== "exact")) {
      return;
    }
    const nextMode: DiffMode = value;
    setMode(nextMode);
    if (repo) {
      await refreshDiff(
        repo.root,
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        nextMode,
        renameDetection,
      );
    }
  }

  async function handleRenameDetectionChange(enabled: boolean) {
    setRenameDetection(enabled);
    if (repo) {
      await refreshDiff(
        repo.root,
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
        enabled,
      );
    }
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

  function setExpandedForTab(tab: TabKey, folders: Set<string>) {
    setExpandedFolders((current) => ({ ...current, [tab]: folders }));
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
