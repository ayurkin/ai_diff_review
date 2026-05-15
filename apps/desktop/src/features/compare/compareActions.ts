import type { Dispatch, SetStateAction } from "react";
import {
  type CommitInfo,
  type DiffMode,
  type ReviewSettings,
  type RepoSnapshot,
  listCommits,
} from "@/api";
import { appendUniqueCommits } from "@/lib/appState";

type CompareSide = "base" | "compare";

type RefreshDiff = (
  repoRoot: string,
  repoId: string,
  base: string,
  compare: string,
  baseSha: string,
  compareSha: string,
  mode: DiffMode,
  renameDetection?: boolean,
  reviewSettings?: ReviewSettings,
  preferredPath?: string,
) => Promise<void>;

type CommitSetters = {
  setBaseCommits: Dispatch<SetStateAction<CommitInfo[]>>;
  setCompareCommits: Dispatch<SetStateAction<CommitInfo[]>>;
  setBaseCommitNextSkip: Dispatch<SetStateAction<number | undefined>>;
  setCompareCommitNextSkip: Dispatch<SetStateAction<number | undefined>>;
};

export async function loadCommitOptionsState({
  repoId,
  branch,
  side,
  setters,
}: {
  repoId: string;
  branch: string;
  side: CompareSide;
  setters: CommitSetters;
}) {
  if (!branch) {
    if (side === "base") {
      setters.setBaseCommits([]);
    } else {
      setters.setCompareCommits([]);
    }
    return [];
  }

  const page = await listCommits(repoId, branch);
  if (side === "base") {
    setters.setBaseCommits(page.commits);
    setters.setBaseCommitNextSkip(page.nextSkip);
  } else {
    setters.setCompareCommits(page.commits);
    setters.setCompareCommitNextSkip(page.nextSkip);
  }
  return page.commits;
}

export async function loadMoreCommitsState({
  repo,
  side,
  branch,
  nextSkip,
  setters,
  setLoadingMoreCommits,
  setError,
}: {
  repo: RepoSnapshot | null;
  side: CompareSide;
  branch: string;
  nextSkip: number | undefined;
  setters: CommitSetters;
  setLoadingMoreCommits: Dispatch<SetStateAction<CompareSide | null>>;
  setError: Dispatch<SetStateAction<string>>;
}) {
  if (!repo || !branch || nextSkip === undefined) {
    return;
  }
  setLoadingMoreCommits(side);
  try {
    const page = await listCommits(repo.repoId, branch, nextSkip);
    if (side === "base") {
      setters.setBaseCommits((current) => appendUniqueCommits(current, page.commits));
      setters.setBaseCommitNextSkip(page.nextSkip);
    } else {
      setters.setCompareCommits((current) => appendUniqueCommits(current, page.commits));
      setters.setCompareCommitNextSkip(page.nextSkip);
    }
  } catch (caught) {
    setError(String(caught));
  } finally {
    setLoadingMoreCommits(null);
  }
}

export async function refreshCurrentDiffState({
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
  setBusy,
  setError,
  showToast,
}: {
  repo: RepoSnapshot | null;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  mode: DiffMode;
  renameDetection: boolean;
  reviewSettings: ReviewSettings;
  openedPath: string;
  refreshDiff: RefreshDiff;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  showToast: (message: string, kind?: "info" | "error") => void;
}) {
  if (!repo) {
    return;
  }
  setBusy(true);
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
    setBusy(false);
  }
}

export async function changeBranchState({
  repo,
  side,
  branch,
  baseBranch,
  compareBranch,
  baseCommit,
  compareCommit,
  mode,
  renameDetection,
  setters,
  setBaseBranch,
  setCompareBranch,
  setBaseCommit,
  setCompareCommit,
  setMode,
  refreshDiff,
}: {
  repo: RepoSnapshot | null;
  side: CompareSide;
  branch: string;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  mode: DiffMode;
  renameDetection: boolean;
  setters: CommitSetters;
  setBaseBranch: Dispatch<SetStateAction<string>>;
  setCompareBranch: Dispatch<SetStateAction<string>>;
  setBaseCommit: Dispatch<SetStateAction<string>>;
  setCompareCommit: Dispatch<SetStateAction<string>>;
  setMode: Dispatch<SetStateAction<DiffMode>>;
  refreshDiff: RefreshDiff;
}) {
  if (!repo) {
    return;
  }
  const nextBase = side === "base" ? branch : baseBranch;
  const nextCompare = side === "compare" ? branch : compareBranch;
  const nextBaseCommit = side === "base" ? "" : baseCommit;
  const nextCompareCommit = side === "compare" ? "" : compareCommit;
  const nextMode: DiffMode = nextBaseCommit || nextCompareCommit ? "exact" : "mergeBase";
  if (side === "base") {
    setBaseBranch(branch);
    setBaseCommit("");
  } else {
    setCompareBranch(branch);
    setCompareCommit("");
  }
  if (nextMode !== mode) {
    setMode(nextMode);
  }
  await loadCommitOptionsState({ repoId: repo.repoId, branch, side, setters });
  await refreshDiff(
    repo.root,
    repo.repoId,
    nextBase,
    nextCompare,
    nextBaseCommit,
    nextCompareCommit,
    nextMode,
    renameDetection,
  );
}

export async function changeCommitState({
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
}: {
  repo: RepoSnapshot | null;
  side: CompareSide;
  sha: string;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  mode: DiffMode;
  renameDetection: boolean;
  setBaseCommit: Dispatch<SetStateAction<string>>;
  setCompareCommit: Dispatch<SetStateAction<string>>;
  setMode: Dispatch<SetStateAction<DiffMode>>;
  refreshDiff: RefreshDiff;
}) {
  if (!repo) {
    return;
  }
  const normalized = sha === "tip" ? "" : sha;
  const nextBaseCommit = side === "base" ? normalized : baseCommit;
  const nextCompareCommit = side === "compare" ? normalized : compareCommit;
  const nextMode: DiffMode = nextBaseCommit || nextCompareCommit ? "exact" : "mergeBase";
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

export async function changeModeState({
  repo,
  value,
  baseBranch,
  compareBranch,
  baseCommit,
  compareCommit,
  renameDetection,
  setMode,
  refreshDiff,
}: {
  repo: RepoSnapshot | null;
  value: string;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  renameDetection: boolean;
  setMode: Dispatch<SetStateAction<DiffMode>>;
  refreshDiff: RefreshDiff;
}) {
  if (value !== "mergeBase" && value !== "exact") {
    return;
  }
  setMode(value);
  if (repo) {
    await refreshDiff(
      repo.root,
      repo.repoId,
      baseBranch,
      compareBranch,
      baseCommit,
      compareCommit,
      value,
      renameDetection,
    );
  }
}

export async function changeRenameDetectionState({
  repo,
  enabled,
  baseBranch,
  compareBranch,
  baseCommit,
  compareCommit,
  mode,
  setRenameDetection,
  refreshDiff,
}: {
  repo: RepoSnapshot | null;
  enabled: boolean;
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  mode: DiffMode;
  setRenameDetection: Dispatch<SetStateAction<boolean>>;
  refreshDiff: RefreshDiff;
}) {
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
