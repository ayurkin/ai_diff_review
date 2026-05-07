import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  CheckSquare,
  ChevronDown,
  Clipboard,
  FolderOpen,
  RefreshCw,
  Search,
  Settings,
  Square,
  Trash2,
} from "lucide-react";
import {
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
  type FileStatus,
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
  setDiffSpec,
  updateSelection,
} from "@/api";
import { DiffViewer, PreviewViewer } from "@/components/DiffViewer";
import { FileTree } from "@/components/FileTree";
import { SettingsSheet } from "@/components/SettingsSheet";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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
  type DesktopSettings,
  loadDesktopSettings,
  rememberRepo,
  saveDesktopSettings,
  toReviewSettings,
} from "@/lib/settings";

type TabKey = "diff" | "project" | "selected";
type DetailTab = "diff" | "preview" | "prompt";
type StatusFilter = "all" | FileStatus;

const DEFAULT_INSTRUCTION = "Review changes.";
const DEFAULT_SIDEBAR_RATIO = 0.36;
const MIN_SIDEBAR_WIDTH = 300;
const MIN_DETAIL_WIDTH = 420;
const SPLIT_HANDLE_WIDTH = 6;
const EMPTY_SELECTION: SelectionSnapshot = {
  selected: [],
  staleSelected: [],
  revision: 0,
};

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [refs, setRefs] = useState<RefInfo[]>([]);
  const [baseBranch, setBaseBranch] = useState("");
  const [compareBranch, setCompareBranch] = useState("");
  const [baseCommit, setBaseCommit] = useState("");
  const [compareCommit, setCompareCommit] = useState("");
  const [baseCommits, setBaseCommits] = useState<CommitInfo[]>([]);
  const [compareCommits, setCompareCommits] = useState<CommitInfo[]>([]);
  const [mode, setMode] = useState<DiffMode>("mergeBase");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [summary, setSummary] = useState<DiffSummary | null>(null);
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [selection, setSelection] = useState<SelectionSnapshot>(EMPTY_SELECTION);
  const [activeTab, setActiveTab] = useState<TabKey>("diff");
  const [detailTab, setDetailTab] = useState<DetailTab>("diff");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [openedPath, setOpenedPath] = useState("");
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [filePreview, setFilePreview] = useState<FilePreview | null>(null);
  const [isFileLoading, setIsFileLoading] = useState(false);
  const [instruction, setInstruction] = useState(DEFAULT_INSTRUCTION);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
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
        if (current.lastInstruction === instruction) {
          return current;
        }
        const nextSettings = {
          ...current,
          lastInstruction: instruction,
        };
        void saveDesktopSettings(nextSettings);
        return nextSettings;
      });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [instruction, settingsLoaded]);

  const reviewSettings = useMemo(() => toReviewSettings(settings), [settings]);
  const branchNames = useMemo(
    () => refs.filter((ref) => ref.kind === "local").map((ref) => ref.name),
    [refs],
  );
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
    if (statusFilter === "all") {
      return diffFiles;
    }
    return diffFiles.filter((file) => file.status === statusFilter);
  }, [activeTab, diffFiles, projectTreeFiles, selectedTreeFiles, statusFilter]);
  const treeRows = useMemo(
    () => buildTreeRows(visibleFiles, expandedFolders, selectedSet, search, staleSet),
    [expandedFolders, search, selectedSet, staleSet, visibleFiles],
  );
  const selectedTokenTotal = useMemo(
    () =>
      selection.selected.reduce(
        (sum, id) => sum + (allFilesByPath.get(id.path)?.tokenCount ?? 0),
        0,
      ),
    [allFilesByPath, selection.selected],
  );
  const statusCounts = useMemo(() => {
    const counts = new Map<StatusFilter, number>([["all", diffFiles.length]]);
    for (const file of diffFiles) {
      if (file.status) {
        counts.set(file.status, (counts.get(file.status) ?? 0) + 1);
      }
    }
    return counts;
  }, [diffFiles]);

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

  async function openRepository(path: string) {
    setIsBusy(true);
    setError("");
    setStatus("Opening repository");
    try {
      const opened = await openRepo(path);
      const nextSettings = rememberRepo(settings, opened.snapshot.root);
      setSettings(nextSettings);
      await saveDesktopSettings(nextSettings);
      setRepo(opened.snapshot);
      setSelection(opened.selection);
      setOpenedPath("");
      setFileDiff(null);
      setFilePreview(null);
      setDetailTab("diff");

      const nextRefs = await listRefs(opened.snapshot.repoId);
      setRefs(nextRefs);
      const locals = nextRefs
        .filter((ref) => ref.kind === "local")
        .map((ref) => ref.name);
      const nextBase = chooseBaseBranch(locals);
      const nextCompare =
        opened.snapshot.currentBranch && locals.includes(opened.snapshot.currentBranch)
          ? opened.snapshot.currentBranch
          : locals.find((name) => name !== nextBase) ?? nextBase;

      setBaseBranch(nextBase);
      setCompareBranch(nextCompare);
      setBaseCommit("");
      setCompareCommit("");
      await Promise.all([
        loadCommitOptions(opened.snapshot.repoId, nextBase, "base"),
        loadCommitOptions(opened.snapshot.repoId, nextCompare, "compare"),
      ]);
      await refreshDiff(
        opened.snapshot.repoId,
        nextBase,
        nextCompare,
        "",
        "",
        mode,
        toReviewSettings(nextSettings),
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
      return;
    }
    const page = await listCommits(repoId, branch);
    if (side === "base") {
      setBaseCommits(page.commits);
    } else {
      setCompareCommits(page.commits);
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
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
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
    repoId: string,
    base: string,
    compare: string,
    baseSha: string,
    compareSha: string,
    nextMode: DiffMode,
    activeSettings = reviewSettings,
    preferredPath = openedPath,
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
        renameDetection: true,
      },
      activeSettings,
    );
    setSummary(diffResult.summary);
    setSelection(diffResult.selection);
    const files = await listProjectFiles(repoId, undefined, undefined, activeSettings);
    setProjectFiles(files);

    const nextOpen =
      diffResult.summary.files.find((file) => file.path === preferredPath) ??
      diffResult.summary.files[0];
    setExpandedFolders(defaultExpandedFolders(diffResult.summary.files.map((file) => file.path)));
    if (nextOpen) {
      await loadFileDetails(repoId, diffToTreeFile(nextOpen), "diff");
    } else {
      fileLoadSeq.current += 1;
      setFileDiff(null);
      setFilePreview(null);
      setOpenedPath("");
      setIsFileLoading(false);
      setDetailTab("diff");
    }
  }

  async function loadFileDetails(repoId: string, file: TreeFile, nextTab?: DetailTab) {
    const requestId = fileLoadSeq.current + 1;
    fileLoadSeq.current = requestId;
    const openingDiff = file.isDiffFile;
    setOpenedPath(file.path);
    setIsFileLoading(true);
    setError("");
    setDetailTab(nextTab ?? (file.isDiffFile ? "diff" : "preview"));
    try {
      if (openingDiff) {
        const [diff, preview] = await Promise.all([
          loadFileDiff(repoId, file.id),
          loadFilePreview(repoId, file.id),
        ]);
        if (fileLoadSeq.current !== requestId) {
          return;
        }
        setFileDiff(diff);
        setFilePreview(preview);
      } else {
        const preview = await loadFilePreview(repoId, file.id);
        if (fileLoadSeq.current !== requestId) {
          return;
        }
        setFilePreview(preview);
      }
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
    setSelection(toggleSnapshot(selection, id));
    try {
      setSelection(await updateSelection(repo.repoId, { type: "toggle", fileId: id }));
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
      setSelection(
        await updateSelection(repo.repoId, {
          type: "setMany",
          fileIds: ids,
          selected,
        }),
      );
    } catch (caught) {
      setError(String(caught));
    }
  }

  async function setVisibleSelection(selected: boolean) {
    const ids = visibleFiles.map((file) => file.id);
    await handleSetMany(ids, selected);
  }

  async function clearAllSelection() {
    if (!repo) {
      return;
    }
    setSelection(await updateSelection(repo.repoId, { type: "clear" }));
  }

  async function handleCopyPrompt() {
    if (!repo || selection.selected.length === 0) {
      return;
    }
    setIsBusy(true);
    setError("");
    try {
      const result = await buildReviewContext(repo.repoId, instruction);
      setDetailTab("prompt");
      await copyText(result.prompt);
      setStatus(
        `Copied prompt: ${result.diffFileCount} diff files, ${result.contextFileCount} context files`,
      );
    } catch (caught) {
      setError(String(caught));
    } finally {
      setIsBusy(false);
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
      repo.repoId,
      nextBase,
      nextCompare,
      nextBaseCommit,
      nextCompareCommit,
      mode,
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
      repo.repoId,
      baseBranch,
      compareBranch,
      nextBaseCommit,
      nextCompareCommit,
      nextMode,
    );
  }

  async function handleModeChange(value: string) {
    if (!value) {
      return;
    }
    const nextMode = value as DiffMode;
    setMode(nextMode);
    if (repo) {
      await refreshDiff(
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        nextMode,
      );
    }
  }

  async function handleSaveSettings(nextSettings: DesktopSettings) {
    setSettings(nextSettings);
    await saveDesktopSettings(nextSettings);
    if (repo) {
      await refreshDiff(
        repo.repoId,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
        toReviewSettings(nextSettings),
        openedPath,
      );
      setStatus("Filters saved");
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
            <DropdownMenuContent align="start">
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
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={16} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Filters & Ignore</TooltipContent>
        </Tooltip>
      </header>

      <section className="compare-bar">
        <SelectField
          className="branch-control"
          label="Base"
          value={baseBranch}
          options={branchNames}
          disabled={!repo}
          onChange={(value) => void handleBranchChange("base", value)}
        />
        <SelectField
          className="branch-control"
          label="Compare"
          value={compareBranch}
          options={branchNames}
          disabled={!repo}
          onChange={(value) => void handleBranchChange("compare", value)}
        />
        <label className="mode-control">
          <span>Mode</span>
          <ToggleGroup type="single" value={mode} onValueChange={(value) => void handleModeChange(value)}>
            <ToggleGroupItem value="mergeBase">Review</ToggleGroupItem>
            <ToggleGroupItem value="exact">Exact</ToggleGroupItem>
          </ToggleGroup>
        </label>
        <span className="sha-chip">
          {summary ? `${shortSha(summary.resolved.leftRev)} -> ${shortSha(summary.resolved.rightRev)}` : "SHA range"}
        </span>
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
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline" disabled={!repo}>
              Advanced
              <ChevronDown size={14} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="advanced-compare">
            <CommitField
              label="Base commit"
              value={baseCommit}
              commits={baseCommits}
              disabled={!repo || !baseBranch}
              onChange={(value) => void handleCommitChange("base", value)}
            />
            <CommitField
              label="Compare commit"
              value={compareCommit}
              commits={compareCommits}
              disabled={!repo || !compareBranch}
              onChange={(value) => void handleCommitChange("compare", value)}
            />
          </CollapsibleContent>
        </Collapsible>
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

          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as TabKey)}>
            <TabsList className="file-tabs">
              <TabsTrigger value="diff">Changed {diffFiles.length}</TabsTrigger>
              <TabsTrigger value="project">Project {projectTreeFiles.length}</TabsTrigger>
              <TabsTrigger value="selected">Selected {selection.selected.length}</TabsTrigger>
            </TabsList>
          </Tabs>

          {activeTab === "diff" ? (
            <div className="status-filters">
              {(["all", "modified", "added", "deleted", "renamed"] as StatusFilter[]).map(
                (filter) => (
                  <Button
                    key={filter}
                    type="button"
                    size="xs"
                    variant={statusFilter === filter ? "secondary" : "ghost"}
                    onClick={() => setStatusFilter(filter)}
                  >
                    {statusLabel(filter)} {statusCounts.get(filter) ?? 0}
                  </Button>
                ),
              )}
            </div>
          ) : null}

          <div className="file-tree-meta">
            <span>{visibleFiles.length.toLocaleString()} files</span>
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
                const next = new Set(current);
                if (next.has(path)) {
                  next.delete(path);
                } else {
                  next.add(path);
                }
                return next;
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
          <Tabs
            value={detailTab}
            onValueChange={(value) => setDetailTab(value as DetailTab)}
            className="detail-tabs"
          >
            <div className="detail-tabs-bar">
              <TabsList className="detail-tabs-list" variant="line">
                <TabsTrigger value="diff">Diff</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="prompt">Prompt</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="diff" className="detail-tab-content" forceMount>
              <DiffViewer
                diff={fileDiff}
                selected={Boolean(fileDiff && selectedSet.has(fileKey(fileDiff.file.id)))}
                isLoading={isFileLoading && detailTab === "diff"}
                onToggleSelected={(id) => void handleToggleFile(id)}
              />
            </TabsContent>
            <TabsContent value="preview" className="detail-tab-content" forceMount>
              <PreviewViewer
                preview={filePreview}
                isLoading={isFileLoading && detailTab === "preview"}
              />
            </TabsContent>
            <TabsContent value="prompt" className="detail-tab-content" forceMount>
              <section className="prompt-workspace">
                <div className="prompt-head">
                  <div>
                    <h2>Prompt</h2>
                    <p>
                      {selection.selected.length} selected · {formatTokens(selectedTokenTotal)} tokens
                    </p>
                  </div>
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
                <Textarea
                  aria-label="Review instruction"
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              </section>
            </TabsContent>
          </Tabs>
        </section>
      </section>

      <footer className="status-bar">
        <span className={error ? "status-error" : ""}>{error || status}</span>
        <span>
          {summary
            ? `${summary.files.length.toLocaleString()} changed · ${selection.selected.length.toLocaleString()} selected`
            : "Open a repository"}
        </span>
      </footer>

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onOpenChange={setSettingsOpen}
        onSave={(nextSettings) => void handleSaveSettings(nextSettings)}
      />
    </main>
  );
}

type SelectFieldProps = {
  className?: string;
  label: string;
  value: string;
  options: string[];
  disabled: boolean;
  onChange: (value: string) => void;
};

function SelectField({ className = "", label, value, options, disabled, onChange }: SelectFieldProps) {
  return (
    <label className={`field-control ${className}`}>
      <span>{label}</span>
      <Select value={value} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder="Select" />
        </SelectTrigger>
        <SelectContent align="start">
          <SelectGroup>
            {options.map((option) => (
              <SelectItem className="select-option" key={option} value={option}>
                <span className="select-option-text">{option}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </label>
  );
}

type CommitFieldProps = {
  label: string;
  value: string;
  commits: CommitInfo[];
  disabled: boolean;
  onChange: (value: string) => void;
};

function CommitField({ label, value, commits, disabled, onChange }: CommitFieldProps) {
  return (
    <label className="field-control commit-control">
      <span>{label}</span>
      <Select value={value || "tip"} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start" className="commit-select-content">
          <SelectGroup>
            <SelectItem className="commit-select-item" value="tip">
              <span className="commit-row">
                <span className="commit-subject">Latest</span>
              </span>
            </SelectItem>
            {commits.map((commit) => (
              <SelectItem className="commit-select-item" key={commit.sha} value={commit.sha}>
                <span className="commit-row">
                  <span className="commit-sha">{commit.shortSha}</span>
                  <span className="commit-subject">{commit.subject}</span>
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </label>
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

function shortSha(value: string) {
  return value.slice(0, 10);
}

function defaultExpandedFolders(paths: string[]) {
  return new Set(
    paths
      .map((path) => path.split("/")[0])
      .filter((part, index, parts) => part && parts.indexOf(part) === index),
  );
}

function countSelectedHere(files: TreeFile[], selected: Set<string>) {
  return files.filter((file) => selected.has(fileKey(file.id))).length;
}

function statusLabel(status: StatusFilter) {
  switch (status) {
    case "all":
      return "All";
    case "modified":
      return "M";
    case "added":
      return "A";
    case "deleted":
      return "D";
    case "renamed":
      return "R";
    default:
      return status;
  }
}

function defaultSidebarWidth() {
  return Math.round(window.innerWidth * DEFAULT_SIDEBAR_RATIO);
}

function clampSidebarWidth(width: number, container?: HTMLElement | null) {
  const containerWidth = container?.getBoundingClientRect().width ?? window.innerWidth;
  const maxFromViewport = Math.round(window.innerWidth * 0.55);
  const maxFromDetail = Math.round(containerWidth - MIN_DETAIL_WIDTH - SPLIT_HANDLE_WIDTH);
  const maxWidth = Math.max(
    MIN_SIDEBAR_WIDTH,
    Math.min(maxFromViewport, maxFromDetail),
  );
  return Math.round(Math.min(Math.max(width, MIN_SIDEBAR_WIDTH), maxWidth));
}
