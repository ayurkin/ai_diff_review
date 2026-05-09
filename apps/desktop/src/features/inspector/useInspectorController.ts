import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { FileDiff, FilePreview, RepoSnapshot, SelectionSnapshot } from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import type { RepoWorkspaceState } from "@/lib/settings";
import type { TreeFile } from "@/lib/fileTree";
import {
  changeInspectorModeState,
  type FileContentCaches,
  loadFileDetailsState,
} from "@/features/inspector/fileInspectorActions";

type PersistWorkspace = (
  patch: Partial<RepoWorkspaceState>,
  selection?: SelectionSnapshot,
) => void;

export function useInspectorState() {
  const [openedPath, setOpenedPath] = useState("");
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [filePreview, setFilePreview] = useState<FilePreview | null>(null);
  const [inspectorMode, setInspectorMode] = useState<InspectorViewMode>("diff");
  const [fileViewModes, setFileViewModes] = useState<Record<string, InspectorViewMode>>({});
  const [isFileLoading, setIsFileLoading] = useState(false);
  const fileLoadSeq = useRef(0);
  const editorLineByPath = useRef<Record<string, number>>({});
  const fileContentCaches = useRef<FileContentCaches>({
    diffs: new Map(),
    previews: new Map(),
  });

  return {
    editorLineByPath,
    fileContentCaches,
    fileDiff,
    fileLoadSeq,
    filePreview,
    fileViewModes,
    inspectorMode,
    isFileLoading,
    openedPath,
    setFileDiff,
    setFilePreview,
    setFileViewModes,
    setInspectorMode,
    setIsFileLoading,
    setOpenedPath,
    getInitialLine: (path: string) => editorLineByPath.current[path],
    setEditorLine: (path: string, line: number) => {
      editorLineByPath.current[path] = line;
    },
  };
}

export function useInspectorActions({
  repo,
  currentDiffKey,
  selection,
  persistWorkspace,
  setError,
  state,
}: {
  repo: RepoSnapshot | null;
  currentDiffKey: string;
  selection: SelectionSnapshot;
  persistWorkspace: PersistWorkspace;
  setError: Dispatch<SetStateAction<string>>;
  state: ReturnType<typeof useInspectorState>;
}) {
  async function loadFileDetails(
    repoId: string,
    file: TreeFile,
    mode?: InspectorViewMode,
    cacheScopeOverride?: string,
  ) {
    await loadFileDetailsState({
      repoId,
      file,
      mode,
      cacheScopeOverride,
      currentDiffKey,
      fileViewModes: state.fileViewModes,
      selection,
      fileLoadSeq: state.fileLoadSeq,
      fileContentCaches: state.fileContentCaches,
      setOpenedPath: state.setOpenedPath,
      setInspectorMode: state.setInspectorMode,
      setIsFileLoading: state.setIsFileLoading,
      setFileDiff: state.setFileDiff,
      setFilePreview: state.setFilePreview,
      setError,
      persistWorkspace,
    });
  }

  async function changeInspectorMode(mode: InspectorViewMode) {
    if (!repo || !state.openedPath) {
      return;
    }
    await changeInspectorModeState({
      repoId: repo.repoId,
      openedPath: state.openedPath,
      mode,
      fileViewModes: state.fileViewModes,
      selection,
      currentDiffKey,
      fileDiff: state.fileDiff,
      filePreview: state.filePreview,
      fileLoadSeq: state.fileLoadSeq,
      fileContentCaches: state.fileContentCaches,
      setInspectorMode: state.setInspectorMode,
      setFileViewModes: state.setFileViewModes,
      setIsFileLoading: state.setIsFileLoading,
      setFilePreview: state.setFilePreview,
      setError,
      persistWorkspace,
    });
  }

  async function openFile(file: TreeFile) {
    if (repo) {
      await loadFileDetails(repo.repoId, file);
    }
  }

  return {
    changeInspectorMode,
    loadFileDetails,
    openFile,
  };
}
