import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { FileId, FileStatus } from "@/api";
import { fileKey } from "@/api";
import { Checkbox } from "@/components/ui/checkbox";
import { TreeContextMenu, type TreeContextMenuState } from "@/components/FileTreeContextMenu";
import type { FolderRow, TreeFile, TreeRow } from "@/lib/fileTree";

type FileTreeProps = {
  rows: TreeRow[];
  selected: Set<string>;
  activePath?: string;
  rowHeight: number;
  repoRoot?: string;
  showPathContext?: boolean;
  onToggleFile: (id: FileId) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
  onSetFiles: (ids: FileId[], selected: boolean) => void;
  onCopyPaths: (paths: string[], absolute: boolean) => void;
  onToggleExpanded: (path: string) => void;
  onOpen: (file: TreeFile) => void;
};

type FileTreeFileRow = Extract<TreeRow, { kind: "file" }>;
type FileTreeFolderRow = Extract<TreeRow, { kind: "folder" }>;
type TreeContextMenuTarget =
  | {
      kind: "file";
      file: TreeFile;
    }
  | {
      kind: "folder";
      folder: FolderRow;
    };

function isFileRow(row: TreeRow): row is FileTreeFileRow {
  return row.kind === "file";
}

export function FileTree({
  rows,
  selected,
  activePath,
  rowHeight,
  repoRoot,
  showPathContext = false,
  onToggleFile,
  onToggleFolder,
  onSetFiles,
  onCopyPaths,
  onToggleExpanded,
  onOpen,
}: FileTreeProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<TreeContextMenuState | null>(null);
  const [rangeAnchorPath, setRangeAnchorPath] = useState<string | null>(null);
  const [highlightedPaths, setHighlightedPaths] = useState<Set<string>>(() => new Set());
  const visibleFileRows = useMemo(() => rows.filter(isFileRow), [rows]);
  const highlightedFileRows = useMemo(() => visibleFileRows.filter((row) => highlightedPaths.has(row.file.path)), [
    highlightedPaths,
    visibleFileRows,
  ]);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 18,
  });

  useEffect(() => {
    if (!contextMenu) {
      return undefined;
    }
    const close = () => setContextMenu(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [contextMenu]);

  useEffect(() => {
    const visiblePaths = new Set(visibleFileRows.map((row) => row.file.path));
    if (rangeAnchorPath && !visiblePaths.has(rangeAnchorPath)) {
      setRangeAnchorPath(null);
    }
    setHighlightedPaths((current) => {
      const next = new Set([...current].filter((path) => visiblePaths.has(path)));
      return setsEqual(current, next) ? current : next;
    });
  }, [rangeAnchorPath, visibleFileRows]);

  function openContextMenu(event: MouseEvent, menu: TreeContextMenuTarget) {
    event.preventDefault();
    event.stopPropagation();
    if (menu.kind === "file") {
      const files =
        highlightedPaths.has(menu.file.path) && highlightedFileRows.length > 0
          ? highlightedFileRows.map((row) => row.file)
          : [menu.file];
      if (!highlightedPaths.has(menu.file.path)) {
        setHighlightedPaths(new Set([menu.file.path]));
        setRangeAnchorPath(menu.file.path);
      }
      setContextMenu({
        kind: "files",
        files,
        x: event.clientX,
        y: event.clientY,
      });
      return;
    }
    setContextMenu({
      ...menu,
      x: event.clientX,
      y: event.clientY,
    });
  }

  function handleFileCheckboxClick(
    event: MouseEvent<HTMLButtonElement>,
    file: TreeFile,
  ) {
    event.stopPropagation();
    if (event.shiftKey && rangeAnchorPath) {
      event.preventDefault();
      const files = rangeFileRows(visibleFileRows, rangeAnchorPath, file.path);
      setHighlightedPaths(new Set(files.length ? files.map((row) => row.file.path) : [file.path]));
      return;
    }
    setHighlightedPaths(new Set([file.path]));
    setRangeAnchorPath(file.path);
    onToggleFile(file.id);
  }

  function handleFileOpenClick(event: MouseEvent<HTMLButtonElement>, file: TreeFile) {
    event.stopPropagation();
    if (event.shiftKey && rangeAnchorPath) {
      event.preventDefault();
      const files = rangeFileRows(visibleFileRows, rangeAnchorPath, file.path);
      setHighlightedPaths(new Set(files.length ? files.map((row) => row.file.path) : [file.path]));
      return;
    }
    setHighlightedPaths(new Set([file.path]));
    setRangeAnchorPath(file.path);
    onOpen(file);
  }

  if (rows.length === 0) {
    return <EmptyFileTree />;
  }

  return (
    <div className="file-tree" ref={parentRef}>
      <div style={{ height: rowVirtualizer.getTotalSize(), position: "relative" }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const row = rows[virtualRow.index];
          const sharedProps = {
            rowHeight,
            y: virtualRow.start,
            onContextMenu: openContextMenu,
          };
          return row.kind === "folder" ? (
            <FolderTreeRow
              key={row.key}
              row={row}
              {...sharedProps}
              repoRoot={repoRoot}
              onToggleExpanded={onToggleExpanded}
              onToggleFolder={onToggleFolder}
            />
          ) : (
            <FileTreeRow
              key={row.key}
              row={row}
              {...sharedProps}
              active={activePath === row.file.path}
              highlighted={highlightedPaths.has(row.file.path)}
              checked={selected.has(fileKey(row.file.id))}
              repoRoot={repoRoot}
              showPathContext={showPathContext}
              onCheckboxClick={handleFileCheckboxClick}
              onOpenClick={handleFileOpenClick}
            />
          );
        })}
      </div>
      {contextMenu ? (
        <TreeContextMenu
          menu={contextMenu}
          onSetFiles={onSetFiles}
          onCopyPaths={onCopyPaths}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </div>
  );
}

function EmptyFileTree() {
  return (
    <div className="empty-list">
      <FileText size={18} />
      <span>No files</span>
    </div>
  );
}

function FolderTreeRow({
  row,
  rowHeight,
  y,
  repoRoot,
  onContextMenu,
  onToggleExpanded,
  onToggleFolder,
}: {
  row: FileTreeFolderRow;
  rowHeight: number;
  y: number;
  repoRoot?: string;
  onContextMenu: (event: MouseEvent, menu: TreeContextMenuTarget) => void;
  onToggleExpanded: (path: string) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
}) {
  const checked =
    row.selection === "indeterminate" ? "indeterminate" : row.selection === "checked";

  return (
    <div
      className="tree-row folder-row"
      onContextMenu={(event) => onContextMenu(event, { kind: "folder", folder: row })}
      style={{
        transform: `translateY(${y}px)`,
        paddingLeft: row.depth * 12 + 6,
        height: rowHeight,
      }}
    >
      <button
        type="button"
        className="tree-disclosure"
        aria-label={row.expanded ? `Collapse ${row.path}` : `Expand ${row.path}`}
        onClick={() => onToggleExpanded(row.path)}
      >
        {row.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      <Checkbox
        className="tree-checkbox"
        checked={checked}
        aria-label={`Select ${row.path}`}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={(value) => onToggleFolder(row.fileIds, value === true)}
      />
      <button
        type="button"
        className="tree-open-target folder-target"
        title={fullPathTitle(repoRoot, row.path)}
        onClick={() => onToggleExpanded(row.path)}
      >
        <Folder size={15} />
        <span className="tree-name">{row.name}</span>
      </button>
      <span className="tree-folder-metrics" title={folderMetricTitle(row)}>
        {folderMetric(row)}
      </span>
    </div>
  );
}

function FileTreeRow({
  row,
  rowHeight,
  y,
  active,
  highlighted,
  checked,
  repoRoot,
  showPathContext,
  onContextMenu,
  onCheckboxClick,
  onOpenClick,
}: {
  row: FileTreeFileRow;
  rowHeight: number;
  y: number;
  active: boolean;
  highlighted: boolean;
  checked: boolean;
  repoRoot?: string;
  showPathContext: boolean;
  onContextMenu: (event: MouseEvent, menu: TreeContextMenuTarget) => void;
  onCheckboxClick: (
    event: MouseEvent<HTMLButtonElement>,
    file: TreeFile,
  ) => void;
  onOpenClick: (event: MouseEvent<HTMLButtonElement>, file: TreeFile) => void;
}) {
  const status = statusMeta(row.file.status, row.file.statusLabel, row.file.isDiffFile, row.stale);

  return (
    <div
      className={`tree-row file-row${checked ? " is-selected" : ""}${
        active ? " is-active" : ""
      }${highlighted ? " is-highlighted" : ""}`}
      onContextMenu={(event) => onContextMenu(event, { kind: "file", file: row.file })}
      style={{
        transform: `translateY(${y}px)`,
        paddingLeft: row.depth * 12 + 6,
        height: rowHeight,
      }}
    >
      <span className="tree-disclosure-spacer" />
      <Checkbox
        className="tree-checkbox"
        checked={checked}
        aria-label={`Select ${row.file.path}`}
        onClick={(event) => onCheckboxClick(event, row.file)}
      />
      <button
        type="button"
        className="tree-open-target file-target"
        title={
          row.file.oldPath
            ? `${fullPathTitle(repoRoot, row.file.oldPath)} -> ${fullPathTitle(repoRoot, row.file.path)}`
            : fullPathTitle(repoRoot, row.file.path)
        }
        onClick={(event) => onOpenClick(event, row.file)}
      >
        <span className="tree-file-main">
          <span className="tree-name">{basename(row.file.path)}</span>
          {showPathContext && !row.file.oldPath ? (
            <span className="tree-subpath">{dirname(row.file.path)}</span>
          ) : null}
        </span>
        {status.letter ? (
          <span className={`status-letter ${status.className}`} title={status.label}>
            {status.letter}
          </span>
        ) : null}
        <span className="tree-token">{row.file.tokenLabel}</span>
        <span className="tree-icons">{row.stale ? <RotateCcw size={13} /> : null}</span>
      </button>
    </div>
  );
}

function rangeFileRows(
  rows: Extract<TreeRow, { kind: "file" }>[],
  startPath: string,
  endPath: string,
) {
  const start = rows.findIndex((row) => row.file.path === startPath);
  const end = rows.findIndex((row) => row.file.path === endPath);
  if (start < 0 || end < 0) {
    return [];
  }
  const [from, to] = start <= end ? [start, end] : [end, start];
  return rows.slice(from, to + 1);
}

function setsEqual(left: Set<string>, right: Set<string>) {
  if (left.size !== right.size) {
    return false;
  }
  for (const value of left) {
    if (!right.has(value)) {
      return false;
    }
  }
  return true;
}

function folderMetric(row: Extract<TreeRow, { kind: "folder" }>) {
  if (row.selectedTokenCount > 0) {
    return `${row.tokenLabel} · ${row.selectedTokenLabel} selected`;
  }
  return row.tokenLabel;
}

function folderMetricTitle(row: Extract<TreeRow, { kind: "folder" }>) {
  if (row.selectedFileCount > 0) {
    return `${row.fileCount} files, ${row.selectedFileCount} selected`;
  }
  return `${row.fileCount} files`;
}

function statusMeta(
  status: FileStatus | undefined,
  label: string | undefined,
  isDiffFile: boolean,
  stale: boolean | undefined,
) {
  if (stale) {
    return { letter: "S", label: "Stale", className: "status-stale" };
  }
  if (!isDiffFile) {
    return { letter: "", label: "Context", className: "status-context" };
  }

  const key = status ?? statusFromLabel(label);
  switch (key) {
    case "added":
      return { letter: "A", label: "Added", className: "status-added" };
    case "modified":
      return { letter: "M", label: "Modified", className: "status-modified" };
    case "deleted":
      return { letter: "D", label: "Deleted", className: "status-deleted" };
    case "renamed":
      return { letter: "R", label: "Renamed", className: "status-renamed" };
    case "copied":
      return { letter: "C", label: "Copied", className: "status-copied" };
    case "unmerged":
      return { letter: "U", label: "Unmerged", className: "status-unmerged" };
    default:
      return { letter: "?", label: "Changed", className: "status-unknown" };
  }
}

function basename(path: string) {
  return path.split("/").pop() || path;
}

function dirname(path: string) {
  const parts = path.split("/");
  parts.pop();
  return parts.join("/");
}

function fullPathTitle(repoRoot: string | undefined, relativePath: string) {
  if (!repoRoot) {
    return relativePath;
  }
  const root = repoRoot.replace(/\/+$/, "");
  const path = relativePath.replace(/^\/+/, "");
  return homeTilde(`${root}/${path}`);
}

function homeTilde(path: string) {
  return path
    .replace(/^\/Users\/[^/]+(?=\/|$)/, "~")
    .replace(/^\/home\/[^/]+(?=\/|$)/, "~");
}

function statusFromLabel(label: string | undefined): FileStatus | undefined {
  switch (label?.charAt(0)) {
    case "A":
      return "added";
    case "M":
      return "modified";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "C":
      return "copied";
    default:
      return undefined;
  }
}
