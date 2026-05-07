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
import type { FileId } from "@/api";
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
                role="button"
                style={{
                  transform: `translateY(${virtualRow.start}px)`,
                  paddingLeft: row.depth * 14 + 8,
                }}
                tabIndex={0}
                onClick={() => onToggleExpanded(row.path)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onToggleExpanded(row.path);
                  }
                }}
              >
                {row.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <Checkbox
                  checked={checked}
                  aria-label={`Select ${row.path}`}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={(value) =>
                    onToggleFolder(row.fileIds, value === true || value === "indeterminate")
                  }
                />
                <Folder size={15} />
                <span className="tree-name">{row.name}</span>
                <span className="tree-count">{row.fileCount}</span>
                <span className="tree-token">{row.tokenLabel}</span>
              </div>
            );
          }

          const checked = selected.has(fileKey(row.file.id));
          const active = activePath === row.file.path;
          return (
            <div
              className={`tree-row file-row${checked ? " is-selected" : ""}${
                active ? " is-active" : ""
              }`}
              key={row.key}
              role="button"
              style={{
                transform: `translateY(${virtualRow.start}px)`,
                paddingLeft: row.depth * 14 + 8,
              }}
              tabIndex={0}
              onClick={() => onOpen(row.file)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onOpen(row.file);
                }
              }}
            >
              <span className="tree-gutter" />
              <Checkbox
                checked={checked}
                aria-label={`Select ${row.file.path}`}
                onClick={(event) => event.stopPropagation()}
                onCheckedChange={() => onToggleFile(row.file.id)}
              />
              <span className="status-pill">{row.file.statusLabel ?? "C"}</span>
              <span className="tree-file-main">
                <span className="tree-name">{row.file.path}</span>
                {row.file.oldPath ? <span className="tree-subpath">{row.file.oldPath}</span> : null}
              </span>
              <span className="tree-token">{row.file.tokenLabel}</span>
              <span className="tree-icons">
                {row.file.isDiffFile ? <GitPullRequestArrow size={13} /> : null}
                {row.stale ? <RotateCcw size={13} /> : null}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
