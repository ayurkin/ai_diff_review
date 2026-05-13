import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  type CommitInfo,
  type DiffMode,
  type FileDiff,
  type FilePreview,
  getCommit,
  listCommits,
  listRefs,
  openRepo,
  type ProjectFile,
  type RefInfo,
  type RepoSnapshot,
  type SelectionSnapshot,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import {
  chooseBaseBranch,
  type TabKey,
  validBranch,
  validCommit,
} from "@/lib/appState";
import {
  type DesktopSettings,
  rememberRepo,
  type RepoWorkspaceState,
  saveDesktopSettings,
  toReviewSettings,
} from "@/lib/settings";
import type { FileContentCaches } from "@/features/inspector/fileContentCache";

type OpenRepositoryOptions = {
  restoreWorkspace?: boolean;
  settingsOverride?: DesktopSettings;
};

type RefreshDiff = (
  repoRoot: string,
  repoId: string,
  base: string,
  compare: string,
  baseSha: string,
  compareSha: string,
  mode: DiffMode,
  renameDetection?: boolean,
  reviewSettings?: ReturnType<typeof toReviewSettings>,
  preferredPath?: string,
  restoreWorkspace?: RepoWorkspaceState,
  options?: { autoOpenFirst?: boolean; deferOpen?: boolean },
) => Promise<void>;

type RepositorySetters = {
  setSettings: Dispatch<SetStateAction<DesktopSettings>>;
  setRepo: Dispatch<SetStateAction<RepoSnapshot | null>>;
  setRefs: Dispatch<SetStateAction<RefInfo[]>>;
  setSelection: Dispatch<SetStateAction<SelectionSnapshot>>;
  setOpenedPath: Dispatch<SetStateAction<string>>;
  setFileDiff: Dispatch<SetStateAction<FileDiff | null>>;
  setFilePreview: Dispatch<SetStateAction<FilePreview | null>>;
  setInspectorMode: Dispatch<SetStateAction<InspectorViewMode>>;
  setProjectFiles: Dispatch<SetStateAction<ProjectFile[]>>;
  setProjectLoadedForKey: Dispatch<SetStateAction<string>>;
  setBaseBranch: Dispatch<SetStateAction<string>>;
  setCompareBranch: Dispatch<SetStateAction<string>>;
  setBaseCommit: Dispatch<SetStateAction<string>>;
  setCompareCommit: Dispatch<SetStateAction<string>>;
  setBaseCommits: Dispatch<SetStateAction<CommitInfo[]>>;
  setCompareCommits: Dispatch<SetStateAction<CommitInfo[]>>;
  setBaseCommitNextSkip: Dispatch<SetStateAction<number | undefined>>;
  setCompareCommitNextSkip: Dispatch<SetStateAction<number | undefined>>;
  setMode: Dispatch<SetStateAction<DiffMode>>;
  setActiveTab: Dispatch<SetStateAction<TabKey>>;
  setFileViewModes: Dispatch<SetStateAction<Record<string, InspectorViewMode>>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
};

export async function chooseRepository({
  settings,
  openRepository,
  setError,
}: {
  settings: DesktopSettings;
  openRepository: (path: string) => Promise<void>;
  setError: Dispatch<SetStateAction<string>>;
}) {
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

export async function openRepositoryState({
  path,
  options = {},
  settings,
  mode,
  renameDetection,
  fileContentCaches,
  setters,
  refreshDiff,
  showToast,
}: {
  path: string;
  options?: OpenRepositoryOptions;
  settings: DesktopSettings;
  mode: DiffMode;
  renameDetection: boolean;
  fileContentCaches: MutableRefObject<FileContentCaches>;
  setters: RepositorySetters;
  refreshDiff: RefreshDiff;
  showToast: (message: string, kind?: "info" | "error") => void;
}) {
  const sourceSettings = options.settingsOverride ?? settings;
  setters.setBusy(true);
  setters.setError("");
  showToast("Opening repository");
  try {
    const opened = await openRepo(path);
    const nextSettings = rememberRepo(sourceSettings, opened.snapshot.root);
    const workspace = options.restoreWorkspace
      ? nextSettings.workspacesByRepo[opened.snapshot.root]
      : undefined;
    await applyOpenedRepository({
      opened: opened.snapshot,
      selection: opened.selection,
      nextSettings,
      workspace,
      mode,
      renameDetection,
      options,
      fileContentCaches,
      setters,
      refreshDiff,
    });
    showToast(`Opened ${opened.snapshot.root}`);
  } catch (caught) {
    setters.setError(String(caught));
  } finally {
    setters.setBusy(false);
  }
}

async function applyOpenedRepository({
  opened,
  selection,
  nextSettings,
  workspace,
  mode,
  renameDetection,
  options,
  fileContentCaches,
  setters,
  refreshDiff,
}: {
  opened: RepoSnapshot;
  selection: SelectionSnapshot;
  nextSettings: DesktopSettings;
  workspace: RepoWorkspaceState | undefined;
  mode: DiffMode;
  renameDetection: boolean;
  options: OpenRepositoryOptions;
  fileContentCaches: MutableRefObject<FileContentCaches>;
  setters: RepositorySetters;
  refreshDiff: RefreshDiff;
}) {
  setters.setSettings(nextSettings);
  await saveDesktopSettings(nextSettings);
  setters.setRepo(opened);
  setters.setSelection(selection);
  setters.setOpenedPath("");
  setters.setFileDiff(null);
  setters.setFilePreview(null);
  setters.setInspectorMode("diff");
  setters.setProjectFiles([]);
  setters.setProjectLoadedForKey("");
  fileContentCaches.current.diffs.clear();
  fileContentCaches.current.previews.clear();

  const refs = await listRefs(opened.repoId);
  setters.setRefs(refs);
  const locals = refs.filter((ref) => ref.kind === "local").map((ref) => ref.name);
  const branchNames = refs.map((ref) => ref.name);
  const fallbackTarget = chooseBaseBranch(locals.length ? locals : branchNames);
  const fallbackSource =
    opened.currentBranch && branchNames.includes(opened.currentBranch)
      ? opened.currentBranch
      : branchNames.find((name) => name !== fallbackTarget) ?? fallbackTarget;
  const nextBase = validBranch(workspace?.targetBranch, branchNames) ?? fallbackTarget;
  const nextCompare = validBranch(workspace?.sourceBranch, branchNames) ?? fallbackSource;
  const nextMode = workspace?.comparisonMode ?? mode;

  const [targetCommits, sourceCommits] = await Promise.all([
    listCommits(opened.repoId, nextBase),
    listCommits(opened.repoId, nextCompare),
  ]);
  const restoredBase = await restorePersistedCommit(
    opened.repoId,
    workspace?.targetCommit,
    targetCommits.commits,
  );
  const restoredCompare = await restorePersistedCommit(
    opened.repoId,
    workspace?.sourceCommit,
    sourceCommits.commits,
  );
  const nextBaseCommit = restoredBase.value;
  const nextCompareCommit = restoredCompare.value;

  setters.setBaseBranch(nextBase);
  setters.setCompareBranch(nextCompare);
  setters.setBaseCommit(nextBaseCommit);
  setters.setCompareCommit(nextCompareCommit);
  setters.setBaseCommits(restoredBase.commits);
  setters.setCompareCommits(restoredCompare.commits);
  setters.setBaseCommitNextSkip(targetCommits.nextSkip);
  setters.setCompareCommitNextSkip(sourceCommits.nextSkip);
  setters.setMode(nextMode);
  setters.setActiveTab(workspace?.activeList ?? "diff");
  setters.setFileViewModes(workspace?.fileViewModeByPath ?? {});
  await refreshDiff(
    opened.root,
    opened.repoId,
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
}

async function restorePersistedCommit(
  repoId: string,
  persistedSha: string | undefined,
  commits: CommitInfo[],
) {
  const validLoaded = validCommit(persistedSha, commits);
  if (!persistedSha || validLoaded) {
    return { value: validLoaded, commits };
  }
  try {
    const commit = await getCommit(repoId, persistedSha);
    return { value: commit.sha, commits: [commit, ...commits] };
  } catch {
    return { value: "", commits };
  }
}
