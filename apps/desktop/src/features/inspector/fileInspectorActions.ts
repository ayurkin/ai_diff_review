import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import {
  type FileDiff,
  type FilePreview,
  loadFilePreview,
  type SelectionSnapshot,
} from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import type { RepoWorkspaceState } from "@/lib/settings";
import type { TreeFile } from "@/lib/fileTree";
import {
  cachedPreviewForDiff,
  type FileContentCaches,
  loadTreeFileContent,
  rememberPreviewForDiff,
} from "@/features/inspector/fileContentCache";

export type { FileContentCaches } from "@/features/inspector/fileContentCache";

type PersistWorkspace = (
  patch: Partial<RepoWorkspaceState>,
  selection?: SelectionSnapshot,
) => void;

export type LoadFileDetailsArgs = {
  repoId: string;
  file: TreeFile;
  mode?: InspectorViewMode;
  cacheScopeOverride?: string;
  currentDiffKey: string;
  fileViewModes: Record<string, InspectorViewMode>;
  selection: SelectionSnapshot;
  fileLoadSeq: MutableRefObject<number>;
  fileContentCaches: MutableRefObject<FileContentCaches>;
  setOpenedPath: Dispatch<SetStateAction<string>>;
  setInspectorMode: Dispatch<SetStateAction<InspectorViewMode>>;
  setIsFileLoading: Dispatch<SetStateAction<boolean>>;
  setFileDiff: Dispatch<SetStateAction<FileDiff | null>>;
  setFilePreview: Dispatch<SetStateAction<FilePreview | null>>;
  setError: Dispatch<SetStateAction<string>>;
  persistWorkspace: PersistWorkspace;
};

export async function loadFileDetailsState({
  repoId,
  file,
  mode,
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
}: LoadFileDetailsArgs) {
  const requestId = fileLoadSeq.current + 1;
  fileLoadSeq.current = requestId;
  const openingDiff = file.isDiffFile;
  const cacheScope = cacheScopeOverride || currentDiffKey || repoId;
  const resolvedMode = mode ?? fileViewModes[file.path] ?? (openingDiff ? "diff" : "content");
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

export type ChangeInspectorModeArgs = {
  repoId: string;
  openedPath: string;
  mode: InspectorViewMode;
  fileViewModes: Record<string, InspectorViewMode>;
  selection: SelectionSnapshot;
  currentDiffKey: string;
  fileDiff: FileDiff | null;
  filePreview: FilePreview | null;
  fileLoadSeq: MutableRefObject<number>;
  fileContentCaches: MutableRefObject<FileContentCaches>;
  setInspectorMode: Dispatch<SetStateAction<InspectorViewMode>>;
  setFileViewModes: Dispatch<SetStateAction<Record<string, InspectorViewMode>>>;
  setIsFileLoading: Dispatch<SetStateAction<boolean>>;
  setFilePreview: Dispatch<SetStateAction<FilePreview | null>>;
  setError: Dispatch<SetStateAction<string>>;
  persistWorkspace: PersistWorkspace;
};

export async function changeInspectorModeState({
  repoId,
  openedPath,
  mode,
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
}: ChangeInspectorModeArgs) {
  setInspectorMode(mode);
  const nextModes = { ...fileViewModes, [openedPath]: mode };
  setFileViewModes(nextModes);
  persistWorkspace({ fileViewModeByPath: nextModes }, selection);

  if (mode !== "result" || !fileDiff || filePreview) {
    return;
  }

  const cacheScope = currentDiffKey || repoId;
  const cachedPreview = cachedPreviewForDiff(fileContentCaches.current, cacheScope, fileDiff);
  if (cachedPreview) {
    rememberPreviewForDiff(fileContentCaches.current, cacheScope, fileDiff, cachedPreview);
    setFilePreview(cachedPreview);
    return;
  }

  const requestId = fileLoadSeq.current + 1;
  fileLoadSeq.current = requestId;
  setIsFileLoading(true);
  try {
    const preview = await loadFilePreview(repoId, fileDiff.file.id);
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
