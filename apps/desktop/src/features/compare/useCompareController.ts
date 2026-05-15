import { useState, type Dispatch, type SetStateAction } from "react";
import type { CommitInfo, DiffMode, DiffSummary, RefInfo, RepoSnapshot, ReviewSettings } from "@/api";
import {
  changeBranchState,
  changeCommitState,
  changeModeState,
  changeRenameDetectionState,
  loadMoreCommitsState,
  refreshCurrentDiffState,
} from "@/features/compare/compareActions";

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

type CompareControllerOptions = {
  repo: RepoSnapshot | null;
  refs: RefInfo[];
  reviewSettings: ReviewSettings;
  openedPath: string;
  refreshDiff: RefreshDiff;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  showToast: (message: string, kind?: "info" | "error") => void;
};

export function useCompareController({
  repo,
  refs,
  reviewSettings,
  openedPath,
  refreshDiff,
  setBusy,
  setError,
  showToast,
}: CompareControllerOptions) {
  const [baseBranch, setBaseBranch] = useState("");
  const [compareBranch, setCompareBranch] = useState("");
  const [baseCommit, setBaseCommit] = useState("");
  const [compareCommit, setCompareCommit] = useState("");
  const [baseCommits, setBaseCommits] = useState<CommitInfo[]>([]);
  const [compareCommits, setCompareCommits] = useState<CommitInfo[]>([]);
  const [baseCommitNextSkip, setBaseCommitNextSkip] = useState<number | undefined>();
  const [compareCommitNextSkip, setCompareCommitNextSkip] = useState<number | undefined>();
  const [loadingMoreCommits, setLoadingMoreCommits] = useState<CompareSide | null>(null);
  const [mode, setMode] = useState<DiffMode>("mergeBase");
  const [renameDetection, setRenameDetection] = useState(true);
  const [summary, setSummary] = useState<DiffSummary | null>(null);
  const setters = {
    setBaseCommits,
    setCompareCommits,
    setBaseCommitNextSkip,
    setCompareCommitNextSkip,
  };

  return {
    baseBranch,
    baseCommit,
    baseCommitNextSkip,
    baseCommits,
    branchRefs: refs,
    compareBranch,
    compareCommit,
    compareCommitNextSkip,
    compareCommits,
    loadingMoreCommits,
    mode,
    renameDetection,
    setBaseBranch,
    setBaseCommit,
    setBaseCommitNextSkip,
    setBaseCommits,
    setCompareBranch,
    setCompareCommit,
    setCompareCommitNextSkip,
    setCompareCommits,
    setMode,
    setRenameDetection,
    setSummary,
    summary,
    changeBranch: (side: CompareSide, branch: string) =>
      changeBranchState({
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
      }),
    changeCommit: (side: CompareSide, sha: string) =>
      changeCommitState({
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
      }),
    changeMode: (value: string) =>
      changeModeState({
        repo,
        value,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        renameDetection,
        setMode,
        refreshDiff,
      }),
    changeRenameDetection: (enabled: boolean) =>
      changeRenameDetectionState({
        repo,
        enabled,
        baseBranch,
        compareBranch,
        baseCommit,
        compareCommit,
        mode,
        setRenameDetection,
        refreshDiff,
      }),
    loadMoreCommits: (side: CompareSide) =>
      loadMoreCommitsState({
        repo,
        side,
        branch: side === "base" ? baseBranch : compareBranch,
        nextSkip: side === "base" ? baseCommitNextSkip : compareCommitNextSkip,
        setters,
        setLoadingMoreCommits,
        setError,
      }),
    refreshCurrentDiff: () =>
      refreshCurrentDiffState({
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
      }),
  };
}
