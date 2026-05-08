import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  CheckSquare,
  ChevronDown,
  Clipboard,
  FileDown,
  FolderOpen,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Trash2,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  buildReviewContext,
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
  loadFileDiff,
  openRepo,
  type ProjectFile,
  type RefInfo,
  type RepoSnapshot,
  type SelectionSnapshot,
  saveReviewContextToFile,
  setDiffSpec,
  updateSelection,
  type BuildContextLimits,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { FileTree } from "@/components/FileTree";
import { PromptSettingsSheet } from "@/components/PromptSettingsSheet";
import { SettingsSheet } from "@/components/SettingsSheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  DEFAULT_TEMPLATE_ID,
  PROMPT_PREVIEW_CHARS,
  type DesktopSettings,
  loadDesktopSettings,
  normalizeInstruction,
  type RepoWorkspaceState,
  rememberRepo,
  saveDesktopSettings,
  toReviewSettings,
} from "@/lib/settings";

const FileInspector = lazy(() => import("@/components/FileInspector"));

type TabKey = "diff" | "project" | "selected";

const DEFAULT_INSTRUCTION = "Review changes.";
const DEFAULT_SIDEBAR_RATIO = 0.36;
const MIN_SIDEBAR_WIDTH = 300;
const MIN_DETAIL_WIDTH = 420;
const SPLIT_HANDLE_WIDTH = 6;
const COPY_PROMPT_LIMIT_BYTES = 5 * 1024 * 1024;
const SAVE_PROMPT_LIMIT_BYTES = 50 * 1024 * 1024;
const EMPTY_SELECTION: SelectionSnapshot = {
  selected: [],
  staleSelected: [],
  revision: 0,
};

const EMPTY_EXPANDED: Record<TabKey, Set<string>> = {
  diff: new Set(),
  project: new Set(),
  selected: new Set(),
};

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [promptSettingsOpen, setPromptSettingsOpen] = useState(false);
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
  const [instruction, setInstruction] = useState(DEFAULT_INSTRUCTION);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const didAutoOpen = useRef(false);
  const fileLoadSeq = useRef(0);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const splitDragRef = useRef<{ startX: number; startWidth: number; width: number } | null>(null);
  const sidebarWidthRef = useRef<number | null>(null);
  const [sidebarWidthPx, setSidebarWidthPx] = useState<number | null>(null);

  useEffect(() => {
    void loadDesktopSettings().then((nextSettings) => {
      setSettings(nextSettings);
      setInstruction(nextSettings.lastInstruction || DEFAULT_INSTRUCTION);
      setSidebarWidthPx(clampSidebarWidth(nextSettings.sidebarWidthPx ?? defaultSidebarWidth()));
      setSettingsLoaded(true);
      if (!didAutoOpen.current) {
        didAutoOpen.current = true;
        const lastRepo = nextSettings.lastRepo ?? nextSettings.recentRepos[0];
        if (lastRepo) {
          void openRepository(lastRepo, {
            restoreWorkspace: true,
            settingsOverride: nextSettings,
          });
        }
      }
    });
  }, []);

  useEffect(() => {
    sidebarWidthRef.current = sidebarWidthPx;
  }, [sidebarWidthPx]);

  useEffect(() => {
    function handleResize() {
      setSidebarWidthPx((current) => {
        const next = clampSidebarWidth(current ?? defaultSidebarWidth(), workspaceRef.current);
        sidebarWidthRef.current = next;
        return next;
      });
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!settingsLoaded) {
      return;
    }
    const timeout = window.setTimeout(() => {
      setSettings((current) => {
        const normalized = normalizeInstruction(instruction);
        if (current.lastInstruction === normalized) {
          return current;
        }
        const nextSettings = {
          ...current,
          lastInstruction: normalized,
        };
        void saveDesktopSettings(nextSettings);
        return nextSettings;
      });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [instruction, settingsLoaded]);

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
  const selectedTokenTotal = useMemo(
    () =>
      selection.selected.reduce(
        (sum, id) => sum + (allFilesByPath.get(id.path)?.tokenCount ?? 0),
        0,
      ),
    [allFilesByPath, selection.selected],
  );
  const selectedTemplate = useMemo(
    () =>
      settings.promptTemplates.find((template) => template.id === settings.selectedTemplateId) ??
      settings.promptTemplates.find((template) => template.id === DEFAULT_TEMPLATE_ID) ??
      settings.promptTemplates[0],
    [settings.promptTemplates, settings.selectedTemplateId],
  );

  useEffect(() => {
    if (activeTab === "project") {
      void loadProjectFilesForCurrentDiff();
    }
  }, [activeTab, currentDiffKey]);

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

  async function openRepository(
    path: string,
    options: { restoreWorkspace?: boolean; settingsOverride?: DesktopSettings } = {},
  ) {
    const sourceSettings = options.settingsOverride ?? settings;
    setIsBusy(true);
    setError("");
    setStatus("Opening repository");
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
      setStatus(`Opened ${opened.snapshot.root}`);
    } catch (caught) {
      setError(String(caught));
      setStatus("");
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
      setStatus("Diff refreshed");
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
    let nextSelection = diffResult.selection;
    const key = diffKey(diffResult.summary);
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
      const openFile = () => void loadFileDetails(repoId, treeFile, restoredMode);
      if (options.deferOpen) {
        window.setTimeout(openFile, 150);
      } else {
        await loadFileDetails(repoId, treeFile, restoredMode);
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

  async function loadProjectFilesForCurrentDiff() {
    if (!repo || !summary || !currentDiffKey || projectLoadedForKey === currentDiffKey) {
      return;
    }
    setIsProjectLoading(true);
    try {
      const files = await listProjectFiles(repo.repoId, undefined, undefined, reviewSettings);
      setProjectFiles(files);
      setProjectLoadedForKey(currentDiffKey);
      setExpandedForTab("project", defaultExpandedForDiff(files.map((file) => file.path)));
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsProjectLoading(false);
    }
  }

  async function loadFileDetails(
    repoId: string,
    file: TreeFile,
    nextMode?: InspectorViewMode,
  ) {
    const requestId = fileLoadSeq.current + 1;
    fileLoadSeq.current = requestId;
    const openingDiff = file.isDiffFile;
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
      if (openingDiff) {
        const diff = await loadFileDiff(repoId, file.id);
        if (fileLoadSeq.current !== requestId) {
          return;
        }
        setFileDiff(diff);
        if (resolvedMode === "result") {
          const preview = await loadFilePreview(repoId, file.id);
          if (fileLoadSeq.current !== requestId) {
            return;
          }
          setFilePreview(preview);
        }
      } else {
        const preview = await loadFilePreview(repoId, file.id);
        if (fileLoadSeq.current !== requestId) {
          return;
        }
        setFilePreview(preview);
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
      setIsFileLoading(true);
      try {
        setFilePreview(await loadFilePreview(repo.repoId, fileDiff.file.id));
      } catch (caught) {
        setError(String(caught));
      } finally {
        setIsFileLoading(false);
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
    const ids = treeRows
      .filter((row) => row.kind === "file")
      .map((row) => row.file.id);
    await handleSetMany(ids, selected);
  }

  async function clearAllSelection() {
    if (!repo) {
      return;
    }
    const nextSelection = await updateSelection(repo.repoId, { type: "clear" });
    setSelection(nextSelection);
    persistWorkspace({}, nextSelection);
  }

  async function buildPrompt(
    instructionValue = instruction,
    templateBody = selectedTemplate?.body,
    limits: BuildContextLimits = {},
  ) {
    if (!repo || selection.selected.length === 0) {
      return null;
    }
    return buildReviewContext(repo.repoId, instructionValue, templateBody, limits);
  }

  async function handleCopyPrompt() {
    setIsBusy(true);
    setError("");
    try {
      const result = await buildPrompt(instruction, selectedTemplate?.body, {
        maxPromptBytes: COPY_PROMPT_LIMIT_BYTES,
      });
      if (!result) {
        return;
      }
      if (result.truncated) {
        setError(
          "Prompt is too large for clipboard. Use Save Prompt or select fewer files.",
        );
        return;
      }
      await copyText(result.prompt);
      setStatus(
        `Copied prompt: ${result.diffFileCount} diff files, ${result.contextFileCount} context files, ${formatBytes(result.bytes)}`,
      );
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSavePrompt() {
    setIsBusy(true);
    setError("");
    try {
      if (!repo || selection.selected.length === 0) {
        return;
      }
      const path = await saveDialog({
        title: "Save Prompt",
        defaultPath: "ai-review-prompt.txt",
        filters: [{ name: "Text", extensions: ["txt", "md"] }],
      });
      if (!path) {
        return;
      }
      const result = await saveReviewContextToFile(
        repo.repoId,
        path,
        instruction,
        selectedTemplate?.body,
        { maxPromptBytes: SAVE_PROMPT_LIMIT_BYTES },
      );
      setStatus(
        `Saved prompt to ${path}${result.truncated ? " (truncated by safety limit)" : ""}`,
      );
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePreviewPrompt(nextSettings: DesktopSettings, nextInstruction: string) {
    setError("");
    try {
      const template = nextSettings.promptTemplates.find(
        (candidate) => candidate.id === nextSettings.selectedTemplateId,
      );
      const result = await buildPrompt(nextInstruction, template?.body, {
        previewLimitBytes: PROMPT_PREVIEW_CHARS,
      });
      setPromptPreview(result?.prompt ?? "");
      if (result?.truncated) {
        setStatus("Prompt preview truncated to the first 100 KB.");
      }
    } catch (caught) {
      setError(String(caught));
    }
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
    const nextMode = value as DiffMode;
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
      setStatus("Filters saved");
    }
  }

  async function handleSavePromptSettings(
    nextSettings: DesktopSettings,
    nextInstruction: string,
  ) {
    const normalizedInstruction = normalizeInstruction(nextInstruction);
    const updatedSettings = {
      ...nextSettings,
      lastInstruction: normalizedInstruction,
    };
    setSettings(updatedSettings);
    setInstruction(normalizedInstruction);
    await saveDesktopSettings(updatedSettings);
    setStatus("Prompt settings saved");
  }

  function handleActiveTabChange(value: string) {
    const nextTab = value as TabKey;
    setActiveTab(nextTab);
    persistWorkspace({ activeList: nextTab }, selection);
  }

  function setExpandedForTab(tab: TabKey, folders: Set<string>) {
    setExpandedFolders((current) => ({ ...current, [tab]: folders }));
  }

  function persistWorkspace(
    patch: Partial<RepoWorkspaceState>,
    nextSelection = selection,
    nextSummary = summary,
  ) {
    if (!repo) {
      return;
    }
    persistWorkspaceForRepo(repo.root, patch, nextSelection, nextSummary);
  }

  function persistWorkspaceForRepo(
    repoRoot: string,
    patch: Partial<RepoWorkspaceState>,
    nextSelection = selection,
    nextSummary = summary,
  ) {
    setSettings((current) => {
      const existing = current.workspacesByRepo[repoRoot] ?? { repoPath: repoRoot };
      const selectedPathsByDiffKey = { ...(existing.selectedPathsByDiffKey ?? {}) };
      if (nextSummary) {
        selectedPathsByDiffKey[diffKey(nextSummary)] = nextSelection.selected.map((id) => id.path);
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

  function handleSplitPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    const startWidth = clampSidebarWidth(
      sidebarWidthRef.current ?? sidebarWidthPx ?? defaultSidebarWidth(),
      workspaceRef.current,
    );
    splitDragRef.current = {
      startX: event.clientX,
      startWidth,
      width: startWidth,
    };
    document.body.classList.add("is-resizing-split");
    window.addEventListener("pointermove", handleSplitPointerMove);
    window.addEventListener("pointerup", handleSplitPointerUp, { once: true });
  }

  function handleSplitPointerMove(event: PointerEvent) {
    const drag = splitDragRef.current;
    if (!drag) {
      return;
    }
    const nextWidth = clampSidebarWidth(
      drag.startWidth + event.clientX - drag.startX,
      workspaceRef.current,
    );
    drag.width = nextWidth;
    sidebarWidthRef.current = nextWidth;
    setSidebarWidthPx(nextWidth);
  }

  function handleSplitPointerUp() {
    window.removeEventListener("pointermove", handleSplitPointerMove);
    document.body.classList.remove("is-resizing-split");
    const width = splitDragRef.current?.width ?? sidebarWidthRef.current;
    splitDragRef.current = null;
    if (typeof width === "number") {
      persistSidebarWidth(width);
    }
  }

  function handleSplitDoubleClick() {
    const width = clampSidebarWidth(defaultSidebarWidth(), workspaceRef.current);
    sidebarWidthRef.current = width;
    setSidebarWidthPx(width);
    persistSidebarWidth(width);
  }

  const workspaceStyle = sidebarWidthPx
    ? ({ "--sidebar-width": `${sidebarWidthPx}px` } as CSSProperties)
    : undefined;

  return (
    <main className="dark app-shell">
      <header className="repo-bar">
        <div className="repo-actions">
          <Button type="button" onClick={() => void handleChooseRepository()} disabled={isBusy}>
            <FolderOpen size={15} />
            Choose Repository...
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" disabled={settings.recentRepos.length === 0}>
                Recent
                <ChevronDown size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="recent-menu">
              {settings.recentRepos.map((recent) => (
                <DropdownMenuItem key={recent} onSelect={() => void openRepository(recent)}>
                  {recent}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="repo-chip">{repo?.root ?? "No repository"}</span>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Filters & Ignore"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={16} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Filters & Ignore</TooltipContent>
        </Tooltip>
      </header>

      <section className="compare-bar compare-bar-v2">
        <div className="compare-row">
          <EndpointField
            label="Target"
            branch={baseBranch}
            commit={baseCommit}
            refs={branchRefs}
            commits={baseCommits}
            hasMoreCommits={baseCommitNextSkip !== undefined}
            isLoadingMoreCommits={loadingMoreCommits === "base"}
            disabled={!repo}
            onBranchChange={(value) => void handleBranchChange("base", value)}
            onCommitChange={(value) => void handleCommitChange("base", value)}
            onLoadMoreCommits={() => void loadMoreCommits("base")}
          />
          <EndpointField
            label="Source"
            branch={compareBranch}
            commit={compareCommit}
            refs={branchRefs}
            commits={compareCommits}
            hasMoreCommits={compareCommitNextSkip !== undefined}
            isLoadingMoreCommits={loadingMoreCommits === "compare"}
            disabled={!repo}
            onBranchChange={(value) => void handleBranchChange("compare", value)}
            onCommitChange={(value) => void handleCommitChange("compare", value)}
            onLoadMoreCommits={() => void loadMoreCommits("compare")}
          />
          <div className="compare-actions">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={!repo || isBusy}
                  onClick={() => void refreshCurrentDiff()}
                >
                  <RefreshCw size={15} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Refresh</TooltipContent>
            </Tooltip>
            <OptionsMenu
              mode={mode}
              renameDetection={renameDetection}
              summary={summary}
              disabled={!repo}
              onModeChange={(value) => void handleModeChange(value)}
              onRenameDetectionChange={(value) => void handleRenameDetectionChange(value)}
            />
          </div>
        </div>
        <p className="compare-explainer">
          {mode === "mergeBase"
            ? "Showing Source changes relative to Target."
            : "Comparing selected Target and Source revisions directly."}
        </p>
      </section>

      <section className="workspace" ref={workspaceRef} style={workspaceStyle}>
        <aside className="sidebar">
          <div className="sidebar-toolbar">
            <div className="search-box">
              <Search size={14} />
              <Input
                aria-label="Search files"
                placeholder="Search files"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="selection-tools">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={!repo || visibleFiles.length === 0}
                onClick={() => void setVisibleSelection(true)}
              >
                <CheckSquare size={15} />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={!repo || visibleFiles.length === 0}
                onClick={() => void setVisibleSelection(false)}
              >
                <Square size={15} />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={!repo || selection.selected.length === 0}
                onClick={() => void clearAllSelection()}
              >
                <Trash2 size={15} />
              </Button>
            </div>
          </div>

          <ToggleGroup
            type="single"
            value={activeTab}
            onValueChange={(value) => value && handleActiveTabChange(value)}
            className="file-tabs"
          >
            <ToggleGroupItem value="diff">Changed {diffFiles.length}</ToggleGroupItem>
            <ToggleGroupItem value="project">
              Project {projectLoadedForKey === currentDiffKey ? projectTreeFiles.length : ""}
            </ToggleGroupItem>
            <ToggleGroupItem value="selected">Selected {selection.selected.length}</ToggleGroupItem>
          </ToggleGroup>

          <div className="file-tree-meta">
            <span>
              {isProjectLoading && activeTab === "project"
                ? "Loading project files"
                : `${visibleFiles.length.toLocaleString()} files`}
            </span>
            <span>{countSelectedHere(visibleFiles, selectedSet).toLocaleString()} selected here</span>
          </div>
          <FileTree
            rows={treeRows}
            selected={selectedSet}
            activePath={openedPath}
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
        </aside>

        <button
          type="button"
          className="split-handle"
          aria-label="Resize file tree"
          onPointerDown={handleSplitPointerDown}
          onDoubleClick={handleSplitDoubleClick}
        />

        <section className="detail-pane">
          {fileDiff || filePreview || isFileLoading ? (
            <Suspense fallback={<InspectorFallback />}>
              <FileInspector
                diff={fileDiff}
                preview={filePreview}
                viewMode={inspectorMode}
                selected={Boolean(fileDiff && selectedSet.has(fileKey(fileDiff.file.id)))}
                isLoading={isFileLoading}
                onToggleSelected={(id) => void handleToggleFile(id)}
                onViewModeChange={(nextMode) => void handleInspectorModeChange(nextMode)}
              />
            </Suspense>
          ) : (
            <EmptyInspector />
          )}
        </section>
      </section>

      <footer className="prompt-bar">
        <div className="prompt-bar-summary">
          <span>{summary ? `${summary.files.length.toLocaleString()} changed` : "No diff loaded"}</span>
          <span>{selection.selected.length.toLocaleString()} selected</span>
          <span>{formatTokens(selectedTokenTotal)} tokens</span>
        </div>
        <div className="prompt-bar-actions">
          <Select
            value={settings.selectedTemplateId ?? DEFAULT_TEMPLATE_ID}
            onValueChange={(selectedTemplateId) => {
              const nextSettings = { ...settings, selectedTemplateId };
              setSettings(nextSettings);
              void saveDesktopSettings(nextSettings);
            }}
          >
            <SelectTrigger className="prompt-template-trigger">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectGroup>
                {settings.promptTemplates.map((template) => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={() => setPromptSettingsOpen(true)}>
            <SlidersHorizontal size={14} />
            Prompt settings
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!repo || selection.selected.length === 0 || isBusy}
            onClick={() => void handleSavePrompt()}
          >
            <FileDown size={15} />
            Save Prompt
          </Button>
          <Button
            type="button"
            className="primary-action"
            disabled={!repo || selection.selected.length === 0 || isBusy}
            onClick={() => void handleCopyPrompt()}
          >
            <Clipboard size={15} />
            Copy Prompt
          </Button>
        </div>
      </footer>

      <footer className="status-bar">
        <span className={error ? "status-error" : ""}>{error || status}</span>
        <span>{repo ? `Opened ${repo.root}` : "Open a repository"}</span>
      </footer>

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onOpenChange={setSettingsOpen}
        onSave={(nextSettings) => void handleSaveSettings(nextSettings)}
      />
      <PromptSettingsSheet
        open={promptSettingsOpen}
        settings={settings}
        instruction={instruction}
        preview={promptPreview}
        onOpenChange={setPromptSettingsOpen}
        onError={setError}
        onPreview={(nextSettings, nextInstruction) =>
          void handlePreviewPrompt(nextSettings, nextInstruction)
        }
        onSave={(nextSettings, nextInstruction) =>
          void handleSavePromptSettings(nextSettings, nextInstruction)
        }
      />
    </main>
  );
}

function EndpointField({
  label,
  branch,
  commit,
  refs,
  commits,
  hasMoreCommits,
  isLoadingMoreCommits,
  disabled,
  onBranchChange,
  onCommitChange,
  onLoadMoreCommits,
}: {
  label: string;
  branch: string;
  commit: string;
  refs: RefInfo[];
  commits: CommitInfo[];
  hasMoreCommits: boolean;
  isLoadingMoreCommits: boolean;
  disabled: boolean;
  onBranchChange: (value: string) => void;
  onCommitChange: (value: string) => void;
  onLoadMoreCommits: () => void;
}) {
  return (
    <div className="endpoint-field">
      <span className="endpoint-label">{label}</span>
      <BranchField value={branch} refs={refs} disabled={disabled} onChange={onBranchChange} />
      <CommitField
        value={commit}
        commits={commits}
        disabled={disabled || !branch}
        hasMore={hasMoreCommits}
        isLoadingMore={isLoadingMoreCommits}
        onChange={onCommitChange}
        onLoadMore={onLoadMoreCommits}
      />
    </div>
  );
}

function BranchField({
  value,
  refs,
  disabled,
  onChange,
}: {
  value: string;
  refs: RefInfo[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const filteredRefs = useMemo(
    () =>
      refs.filter((ref) => {
        if (!normalizedQuery) {
          return true;
        }
        return [ref.name, ref.subject, ref.author, ref.target]
          .filter(Boolean)
          .some((field) => field?.toLowerCase().includes(normalizedQuery));
      }),
    [normalizedQuery, refs],
  );
  const localRefs = filteredRefs.filter((ref) => ref.kind === "local");
  const remoteRefs = filteredRefs.filter((ref) => ref.kind === "remote");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="branch-trigger" disabled={disabled}>
          <span className="trigger-main">{value || "Select branch"}</span>
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="branch-select-content">
        <div className="dropdown-search">
          <Search size={13} />
          <Input
            value={query}
            placeholder="Search branches"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
        <BranchGroup label="Local branches" refs={localRefs} value={value} onChange={onChange} />
        <BranchGroup label="Remote branches" refs={remoteRefs} value={value} onChange={onChange} />
        {filteredRefs.length === 0 ? (
          <div className="dropdown-empty">No branches found</div>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BranchGroup({
  label,
  refs,
  value,
  onChange,
}: {
  label: string;
  refs: RefInfo[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (refs.length === 0) {
    return null;
  }
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {refs.map((ref) => (
        <DropdownMenuItem
          className="branch-select-item"
          key={ref.fullName}
          onSelect={() => onChange(ref.name)}
        >
          <span className="branch-item">
            <span className="branch-main">
              {ref.name}
              {ref.name === value ? <span className="selected-marker">selected</span> : null}
            </span>
            <span className="branch-meta">
              {shortSha(ref.target)} · {ref.author ?? "Unknown"} ·{" "}
              {formatCommitDate(ref.lastCommitTimestamp)} · {ref.subject ?? "No subject"}
            </span>
          </span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}

function CommitField({
  value,
  commits,
  disabled,
  hasMore,
  isLoadingMore,
  onChange,
  onLoadMore,
}: {
  value: string;
  commits: CommitInfo[];
  disabled: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onChange: (value: string) => void;
  onLoadMore: () => void;
}) {
  const [query, setQuery] = useState("");
  const selectedCommit = commits.find((commit) => commit.sha === value);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredCommits = useMemo(
    () =>
      commits.filter((commit) => {
        if (!normalizedQuery) {
          return true;
        }
        return [commit.sha, commit.shortSha, commit.subject, commit.author].some((field) =>
          field.toLowerCase().includes(normalizedQuery),
        );
      }),
    [commits, normalizedQuery],
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="commit-trigger" disabled={disabled}>
          <span className="trigger-main">
            {selectedCommit
              ? `${selectedCommit.shortSha} ${selectedCommit.subject}`
              : value
                ? shortSha(value)
                : "Latest commit"}
          </span>
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="commit-select-content">
        <div className="dropdown-search">
          <Search size={13} />
          <Input
            value={query}
            placeholder="Search SHA, subject, author"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
        <DropdownMenuGroup>
          <DropdownMenuItem className="commit-select-item" onSelect={() => onChange("tip")}>
            <span className="commit-item">
              <span className="commit-main">
                Latest
                {!value ? <span className="selected-marker">selected</span> : null}
              </span>
              <span className="commit-meta">Use current tip of selected branch</span>
            </span>
          </DropdownMenuItem>
          {filteredCommits.map((commit) => (
            <DropdownMenuItem
              className="commit-select-item"
              key={commit.sha}
              onSelect={() => onChange(commit.sha)}
            >
              <span className="commit-item">
                <span className="commit-main">
                  <span className="commit-sha">{commit.shortSha}</span>
                  <span className="commit-subject">{commit.subject}</span>
                  {commit.sha === value ? <span className="selected-marker">selected</span> : null}
                </span>
                <span className="commit-meta">
                  {commit.author} · {formatCommitDate(commit.timestamp)}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
          {filteredCommits.length === 0 ? (
            <div className="dropdown-empty">No commits found in loaded history</div>
          ) : null}
          {hasMore ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="load-more-commits"
                disabled={isLoadingMore}
                onSelect={(event) => {
                  event.preventDefault();
                  onLoadMore();
                }}
              >
                {isLoadingMore ? "Loading..." : "Load more commits"}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function OptionsMenu({
  mode,
  renameDetection,
  summary,
  disabled,
  onModeChange,
  onRenameDetectionChange,
}: {
  mode: DiffMode;
  renameDetection: boolean;
  summary: DiffSummary | null;
  disabled: boolean;
  onModeChange: (value: string) => void;
  onRenameDetectionChange: (value: boolean) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          Options
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="options-menu">
        <DropdownMenuLabel>Comparison method</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode} onValueChange={onModeChange}>
          <DropdownMenuRadioItem value="mergeBase">
            <span className="option-item">
              <span>Source changes relative to Target</span>
              <span>Best for pull-request style review.</span>
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="exact">
            <span className="option-item">
              <span>Direct snapshot comparison</span>
              <span>Compare selected Target and Source revisions exactly.</span>
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={renameDetection}
          onCheckedChange={(value) => onRenameDetectionChange(value === true)}
        >
          Detect renames
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Resolved revisions</DropdownMenuLabel>
        <div className="resolved-revisions">
          <span>Target: {summary ? shortSha(summary.resolved.baseSha) : "n/a"}</span>
          <span>Source: {summary ? shortSha(summary.resolved.compareSha) : "n/a"}</span>
          <span>Left: {summary ? shortSha(summary.resolved.leftRev) : "n/a"}</span>
          <span>Right: {summary ? shortSha(summary.resolved.rightRev) : "n/a"}</span>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function InspectorFallback() {
  return (
    <div className="empty-detail">
      <Skeleton className="inspector-skeleton" />
      <span>Loading editor...</span>
    </div>
  );
}

function EmptyInspector() {
  return (
    <div className="empty-detail">
      <span>Select a file to open Diff, Result, or Content.</span>
    </div>
  );
}

function chooseBaseBranch(branches: string[]) {
  return (
    branches.find((branch) => branch === "main") ??
    branches.find((branch) => branch === "master") ??
    branches[0] ??
    ""
  );
}

function validBranch(value: string | undefined, branches: string[]) {
  return value && branches.includes(value) ? value : undefined;
}

function validCommit(value: string | undefined, commits: CommitInfo[]) {
  return value && commits.some((commit) => commit.sha === value) ? value : "";
}

function appendUniqueCommits(current: CommitInfo[], next: CommitInfo[]) {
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

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.ceil(bytes / 1024).toLocaleString()} KB`;
  }
  return `${bytes.toLocaleString()} B`;
}

function toggleSnapshot(snapshot: SelectionSnapshot, id: FileId): SelectionSnapshot {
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

async function copyText(text: string) {
  try {
    await writeText(text);
  } catch {
    await navigator.clipboard.writeText(text);
  }
}

function diffKey(summary: DiffSummary) {
  return `${summary.resolved.leftRev}:${summary.resolved.rightRev}`;
}

function shortSha(value: string | undefined) {
  return (value || "").slice(0, 10);
}

function formatCommitDate(value: number | undefined) {
  if (!value) {
    return "unknown date";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value * 1000));
}

function defaultExpandedForDiff(paths: string[]) {
  if (paths.length <= 300) {
    return expandedParentFolders(paths);
  }
  return new Set(paths.map((path) => path.split("/")[0]).filter(Boolean));
}

function expandedParentFolders(paths: string[]) {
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

function countSelectedHere(files: TreeFile[], selected: Set<string>) {
  return files.filter((file) => selected.has(fileKey(file.id))).length;
}

function defaultSidebarWidth() {
  return Math.round(window.innerWidth * DEFAULT_SIDEBAR_RATIO);
}

function clampSidebarWidth(width: number, container?: HTMLElement | null) {
  const availableWidth = container?.clientWidth ?? window.innerWidth;
  const maxByViewport = Math.floor(availableWidth * 0.55);
  const maxByDetail = Math.max(MIN_SIDEBAR_WIDTH, availableWidth - MIN_DETAIL_WIDTH - SPLIT_HANDLE_WIDTH);
  const max = Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxByViewport, maxByDetail));
  return Math.min(Math.max(Math.round(width), MIN_SIDEBAR_WIDTH), max);
}
