import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  RotateCcw,
} from "lucide-react";
import { useRef } from "react";
import type { FileId, FileStatus } from "@/api";
import { fileKey } from "@/api";
import { Checkbox } from "@/components/ui/checkbox";
import type { TreeFile, TreeRow } from "@/lib/fileTree";

type FileTreeProps = {
  rows: TreeRow[];
  selected: Set<string>;
  activePath?: string;
  rowHeight: number;
  showPathContext?: boolean;
  onToggleFile: (id: FileId) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
  onToggleExpanded: (path: string) => void;
  onOpen: (file: TreeFile) => void;
};

export function FileTree({
  rows,
  selected,
  activePath,
  rowHeight,
  showPathContext = false,
  onToggleFile,
  onToggleFolder,
  onToggleExpanded,
  onOpen,
}: FileTreeProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 18,
  });

  if (rows.length === 0) {
    return (
      <div className="empty-list">
        <FileText size={18} />
        <span>No files</span>
      </div>
    );
  }

  return (
    <div className="file-tree" ref={parentRef}>
      <div style={{ height: rowVirtualizer.getTotalSize(), position: "relative" }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const row = rows[virtualRow.index];
          if (row.kind === "folder") {
            const checked =
              row.selection === "indeterminate" ? "indeterminate" : row.selection === "checked";
            return (
              <div
                className="tree-row folder-row"
                key={row.key}
                style={{
                  transform: `translateY(${virtualRow.start}px)`,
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
                  checked={checked}
                  aria-label={`Select ${row.path}`}
                  onCheckedChange={(value) =>
                    onToggleFolder(row.fileIds, value === true)
                  }
                />
                <button
                  type="button"
                  className="tree-open-target folder-target"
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

          const checked = selected.has(fileKey(row.file.id));
          const active = activePath === row.file.path;
          const status = statusMeta(row.file.status, row.file.statusLabel, row.file.isDiffFile, row.stale);
          return (
            <div
              className={`tree-row file-row${checked ? " is-selected" : ""}${
                active ? " is-active" : ""
              }`}
              key={row.key}
              style={{
                transform: `translateY(${virtualRow.start}px)`,
                paddingLeft: row.depth * 12 + 6,
                height: rowHeight,
              }}
            >
              <span className="tree-disclosure-spacer" />
              <Checkbox
                checked={checked}
                aria-label={`Select ${row.file.path}`}
                onCheckedChange={() => onToggleFile(row.file.id)}
              />
              <button
                type="button"
                className="tree-open-target file-target"
                title={row.file.path}
                onClick={() => onOpen(row.file)}
              >
                <span className="tree-file-main">
                  <span className="tree-name">{basename(row.file.path)}</span>
                  {row.file.oldPath || showPathContext ? (
                    <span className="tree-subpath">
                      {row.file.oldPath
                        ? `${basename(row.file.oldPath)} -> ${dirname(row.file.path)}`
                        : dirname(row.file.path)}
                    </span>
                  ) : null}
                </span>
                {status.letter ? (
                  <span className={`status-letter ${status.className}`} title={status.label}>
                    {status.letter}
                  </span>
                ) : null}
                <span className="tree-token">{row.file.tokenLabel}</span>
                <span className="tree-icons">
                  {row.stale ? <RotateCcw size={13} /> : null}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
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
