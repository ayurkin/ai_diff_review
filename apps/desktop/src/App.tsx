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
import { useEffect, useMemo, useState } from "react";
import {
  buildReviewContext,
  type CommitInfo,
  type DiffMode,
  type DiffSummary,
  type FileChange,
  type FileId,
  type FileStatus,
  fileKey,
  type FileDiff,
  listCommits,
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
import { DiffViewer } from "@/components/DiffViewer";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
type StatusFilter = "all" | FileStatus;

const DEFAULT_INSTRUCTION = "Review changes.";
const EMPTY_SELECTION: SelectionSnapshot = {
  selected: [],
  staleSelected: [],
  revision: 0,
};

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(DEFAULT_SETTINGS);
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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [openedPath, setOpenedPath] = useState("");
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [instruction, setInstruction] = useState(DEFAULT_INSTRUCTION);
  const [promptPreview, setPromptPreview] = useState("");
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void loadDesktopSettings().then(setSettings);
  }, []);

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
  const projectTreeFiles = useMemo(
    () => projectFiles.map(projectToTreeFile),
    [projectFiles],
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
      setPromptPreview("");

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
      await openDiffFile(repoId, nextOpen);
    } else {
      setFileDiff(null);
      setOpenedPath("");
    }
  }

  async function openDiffFile(repoId: string, file: FileChange) {
    try {
      const diff = await loadFileDiff(repoId, file.id);
      setFileDiff(diff);
      setOpenedPath(file.path);
    } catch (caught) {
      setFileDiff({
        file,
        patch: String(caught),
        isTooLarge: false,
      });
      setOpenedPath(file.path);
    }
  }

  async function handleOpenFile(file: TreeFile) {
    setOpenedPath(file.path);
    setPromptPreview("");
    if (!repo || !file.isDiffFile) {
      setFileDiff(null);
      return;
    }
    const changedFile = summary?.files.find((candidate) => candidate.path === file.path);
    if (changedFile) {
      await openDiffFile(repo.repoId, changedFile);
    }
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
      setPromptPreview(result.prompt);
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
    if (side === "base") {
      setBaseCommit(normalized);
    } else {
      setCompareCommit(normalized);
    }
    await refreshDiff(
      repo.repoId,
      baseBranch,
      compareBranch,
      nextBaseCommit,
      nextCompareCommit,
      mode,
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
          label="Base"
          value={baseBranch}
          options={branchNames}
          disabled={!repo}
          onChange={(value) => void handleBranchChange("base", value)}
        />
        <SelectField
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

      <section className="workspace">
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

        <section className="detail-pane">
          <DiffViewer
            diff={fileDiff}
            selected={Boolean(fileDiff && selectedSet.has(fileKey(fileDiff.file.id)))}
            onToggleSelected={(id) => void handleToggleFile(id)}
          />
          <section className="prompt-panel">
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
            {promptPreview ? (
              <>
                <Separator />
                <ScrollArea className="prompt-preview">
                  <pre>{promptPreview}</pre>
                </ScrollArea>
              </>
            ) : null}
          </section>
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
  label: string;
  value: string;
  options: string[];
  disabled: boolean;
  onChange: (value: string) => void;
};

function SelectField({ label, value, options, disabled, onChange }: SelectFieldProps) {
  return (
    <label className="field-control">
      <span>{label}</span>
      <Select value={value} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder="Select" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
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
        <SelectContent>
          <SelectItem value="tip">tip</SelectItem>
          {commits.map((commit) => (
            <SelectItem key={commit.sha} value={commit.sha}>
              {commit.shortSha} {commit.subject}
            </SelectItem>
          ))}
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
