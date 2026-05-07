import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  GitPullRequestArrow,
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
  onToggleFile: (id: FileId) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
  onToggleExpanded: (path: string) => void;
  onOpen: (file: TreeFile) => void;
};

export function FileTree({
  rows,
  selected,
  activePath,
  onToggleFile,
  onToggleFolder,
  onToggleExpanded,
  onOpen,
}: FileTreeProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 30,
    overscan: 14,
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
                  paddingLeft: row.depth * 14 + 8,
                }}
              >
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
                  {row.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <Folder size={15} />
                  <span className="tree-name">{row.name}</span>
                </button>
                <span className="tree-count">{row.fileCount}</span>
                <span className="tree-token">{row.tokenLabel}</span>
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
                paddingLeft: row.depth * 14 + 8,
              }}
            >
              <span className="tree-gutter" />
              <Checkbox
                checked={checked}
                aria-label={`Select ${row.file.path}`}
                onCheckedChange={() => onToggleFile(row.file.id)}
              />
              <button
                type="button"
                className="tree-open-target file-target"
                onClick={() => onOpen(row.file)}
              >
                <span className={`status-dot ${status.className}`} />
                <span className="status-text">{status.label}</span>
                <span className="tree-file-main">
                  <span className="tree-name">{row.file.path}</span>
                  {row.file.oldPath ? <span className="tree-subpath">{row.file.oldPath}</span> : null}
                </span>
                <span className="tree-token">{row.file.tokenLabel}</span>
                <span className="tree-icons">
                  {row.file.isDiffFile ? <GitPullRequestArrow size={13} /> : null}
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

function statusMeta(
  status: FileStatus | undefined,
  label: string | undefined,
  isDiffFile: boolean,
  stale: boolean | undefined,
) {
  if (stale) {
    return { label: "Stale", className: "status-stale" };
  }
  if (!isDiffFile) {
    return { label: "Context", className: "status-context" };
  }

  const key = status ?? statusFromLabel(label);
  switch (key) {
    case "added":
      return { label: "Added", className: "status-added" };
    case "modified":
      return { label: "Modified", className: "status-modified" };
    case "deleted":
      return { label: "Deleted", className: "status-deleted" };
    case "renamed":
      return { label: "Renamed", className: "status-renamed" };
    case "copied":
      return { label: "Copied", className: "status-copied" };
    case "unmerged":
      return { label: "Unmerged", className: "status-unmerged" };
    default:
      return { label: "Changed", className: "status-unknown" };
  }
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
