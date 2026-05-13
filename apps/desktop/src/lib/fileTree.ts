import type { FileChange, FileId, FileStatus, ProjectFile } from "@/api";
import { fileKey } from "@/api";

export type TreeFile = {
  id: FileId;
  path: string;
  oldPath?: string;
  status?: FileStatus;
  statusLabel?: string;
  isDiffFile: boolean;
  tokenCount: number;
  tokenLabel: string;
};

export type FolderSelectionState = "checked" | "unchecked" | "indeterminate";

export type FolderRow = {
  kind: "folder";
  key: string;
  path: string;
  name: string;
  depth: number;
  fileCount: number;
  selectedFileCount: number;
  tokenCount: number;
  tokenLabel: string;
  selectedTokenCount: number;
  selectedTokenLabel: string;
  fileIds: FileId[];
  selection: FolderSelectionState;
  expanded: boolean;
};

export type FileRow = {
  kind: "file";
  key: string;
  depth: number;
  file: TreeFile;
  stale?: boolean;
};

export type TreeRow = FolderRow | FileRow;

type FolderNode = {
  path: string;
  name: string;
  depth: number;
  folders: Map<string, FolderNode>;
  files: TreeFile[];
  fileIds: FileId[];
  tokenCount: number;
};

export type TreeIndex = {
  root: FolderNode;
  forceExpanded: boolean;
};

export function diffToTreeFile(file: FileChange): TreeFile {
  return {
    id: file.id,
    path: file.path,
    oldPath: file.oldPath,
    status: file.status,
    statusLabel: file.statusLabel,
    isDiffFile: true,
    tokenCount: file.tokenCount,
    tokenLabel: file.tokenLabel,
  };
}

export function projectToTreeFile(file: ProjectFile): TreeFile {
  return {
    id: file.id,
    path: file.path,
    statusLabel: file.isDiffFile ? undefined : "C",
    isDiffFile: file.isDiffFile,
    tokenCount: file.tokenCount,
    tokenLabel: file.tokenLabel,
  };
}

export function buildTreeRows(
  files: TreeFile[],
  expandedFolders: Set<string>,
  selected: Set<string>,
  search: string,
  staleSelected: Set<string>,
): TreeRow[] {
  return treeRowsFromIndex(buildTreeIndex(files, search), expandedFolders, selected, staleSelected);
}

export function buildTreeIndex(files: TreeFile[], search: string): TreeIndex {
  const normalizedSearch = search.trim().toLowerCase();
  const visibleFiles = normalizedSearch
    ? files.filter((file) => file.path.toLowerCase().includes(normalizedSearch))
    : files;
  const root = makeFolder("", "", -1);

  for (const file of visibleFiles) {
    addFile(root, file);
  }

  sortFolder(root);
  return {
    root,
    forceExpanded: Boolean(normalizedSearch),
  };
}

export function treeRowsFromIndex(
  index: TreeIndex,
  expandedFolders: Set<string>,
  selected: Set<string>,
  staleSelected: Set<string>,
): TreeRow[] {
  const rows: TreeRow[] = [];
  appendRows(index.root, rows, expandedFolders, selected, staleSelected, index.forceExpanded);
  return rows;
}

export function selectedRowsFromMaps(
  selectedIds: FileId[],
  fileByPath: Map<string, TreeFile>,
  staleSelected: Set<string>,
): TreeFile[] {
  return selectedIds
    .map((id) => {
      const known = fileByPath.get(id.path);
      if (known) {
        return known;
      }
      return {
        id,
        path: id.path,
        statusLabel: "S",
        isDiffFile: false,
        tokenCount: 0,
        tokenLabel: "0",
      };
    })
    .map((file) =>
      staleSelected.has(fileKey(file.id))
        ? { ...file, statusLabel: file.statusLabel || "S" }
        : file,
    )
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function buildFileMap(files: TreeFile[]) {
  const map = new Map<string, TreeFile>();
  for (const file of files) {
    map.set(file.path, file);
  }
  return map;
}

export function formatTokens(count: number) {
  if (count >= 1_000) {
    const shortened = Math.round((count / 1_000) * 10) / 10;
    return `${Number.isInteger(shortened) ? shortened.toFixed(0) : shortened}K`;
  }
  return count.toLocaleString();
}

function addFile(root: FolderNode, file: TreeFile) {
  const parts = file.path.split("/");
  let current = root;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const name = parts[index];
    const path = current.path ? `${current.path}/${name}` : name;
    let folder = current.folders.get(name);
    if (!folder) {
      folder = makeFolder(path, name, index);
      current.folders.set(name, folder);
    }
    folder.fileIds.push(file.id);
    folder.tokenCount += file.tokenCount;
    current = folder;
  }
  current.files.push(file);
}

function sortFolder(folder: FolderNode) {
  folder.files.sort((a, b) => a.path.localeCompare(b.path));
  const sortedFolders = Array.from(folder.folders.entries()).sort(([, left], [, right]) =>
    left.name.localeCompare(right.name),
  );
  folder.folders = new Map(sortedFolders);
  for (const child of folder.folders.values()) {
    sortFolder(child);
  }
}

function appendRows(
  folder: FolderNode,
  rows: TreeRow[],
  expandedFolders: Set<string>,
  selected: Set<string>,
  staleSelected: Set<string>,
  forceExpanded: boolean,
) {
  for (const child of folder.folders.values()) {
    const expanded = forceExpanded || expandedFolders.has(child.path);
    const childSelection = folderSelectionMetrics(child, selected);
    rows.push({
      kind: "folder",
      key: `folder:${child.path}`,
      path: child.path,
      name: child.name,
      depth: child.depth,
      fileCount: child.fileIds.length,
      selectedFileCount: childSelection.fileCount,
      tokenCount: child.tokenCount,
      tokenLabel: formatTokens(child.tokenCount),
      selectedTokenCount: childSelection.tokenCount,
      selectedTokenLabel: formatTokens(childSelection.tokenCount),
      fileIds: child.fileIds,
      selection: selectionStateFromCounts(childSelection.fileCount, child.fileIds.length),
      expanded,
    });
    if (expanded) {
      appendRows(child, rows, expandedFolders, selected, staleSelected, forceExpanded);
    }
  }

  for (const file of folder.files) {
    rows.push({
      kind: "file",
      key: fileKey(file.id),
      depth: file.path.split("/").length - 1,
      file,
      stale: staleSelected.has(fileKey(file.id)),
    });
  }
}

function folderSelectionMetrics(folder: FolderNode, selected: Set<string>) {
  let fileCount = 0;
  let tokenCount = 0;
  const directFiles = new Map(folder.files.map((file) => [fileKey(file.id), file]));
  for (const id of folder.fileIds) {
    if (!selected.has(fileKey(id))) {
      continue;
    }
    fileCount += 1;
    tokenCount += directFiles.get(fileKey(id))?.tokenCount ?? 0;
  }
  for (const child of folder.folders.values()) {
    const childMetrics = folderSelectionMetrics(child, selected);
    tokenCount += childMetrics.tokenCount;
  }
  return { fileCount, tokenCount };
}

function selectionStateFromCounts(
  selectedCount: number,
  fileCount: number,
): FolderSelectionState {
  if (selectedCount === 0) {
    return "unchecked";
  }
  if (selectedCount === fileCount) {
    return "checked";
  }
  return "indeterminate";
}

function makeFolder(path: string, name: string, depth: number): FolderNode {
  return {
    path,
    name,
    depth,
    folders: new Map(),
    files: [],
    fileIds: [],
    tokenCount: 0,
  };
}
