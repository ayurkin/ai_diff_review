import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type {
  CommitInfo,
  DiffMode,
  FileDiff,
  FilePreview,
  ProjectFile,
  RefInfo,
  RepoSnapshot,
  SelectionSnapshot,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import type { TabKey, ToastState } from "@/lib/appState";
import type { DesktopSettings } from "@/lib/settings";
import type { FileContentCaches } from "@/features/inspector/fileContentCache";
import { chooseRepository, openRepositoryState } from "@/features/repo/repositoryActions";

type RefreshDiff = Parameters<typeof openRepositoryState>[0]["refreshDiff"];

type RepositoryControllerOptions = {
  settings: DesktopSettings;
  mode: DiffMode;
  renameDetection: boolean;
  fileContentCaches: MutableRefObject<FileContentCaches>;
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
  setToast: Dispatch<SetStateAction<ToastState>>;
  refreshDiff: RefreshDiff;
};

export function useRepositoryController({
  settings,
  mode,
  renameDetection,
  fileContentCaches,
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
  setBusy,
  setError,
  setToast,
  refreshDiff,
}: RepositoryControllerOptions) {
  const setters = {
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
    setBusy,
    setError,
  };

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
      setters,
      refreshDiff,
      showToast,
    });
  }

  async function handleChooseRepository() {
    await chooseRepository({ settings, openRepository, setError });
  }

  return {
    chooseRepository: handleChooseRepository,
    openRepository,
    showToast,
  };
}
