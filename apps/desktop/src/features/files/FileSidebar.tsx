import { CheckSquare, ListCollapse, ListTree, Search, Square } from "lucide-react";
import type { FileId } from "@/api";
import { FileTree } from "@/components/FileTree";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import type { TabKey } from "@/lib/appState";
import type { TreeFile, TreeRow } from "@/lib/fileTree";

type FileSidebarProps = {
  rows: TreeRow[];
  selected: Set<string>;
  activePath: string;
  activeTab: TabKey;
  search: string;
  rowHeight: number;
  repoRoot?: string;
  visibleFiles: TreeFile[];
  diffCount: number;
  projectCount: number;
  selectedCount: number;
  projectLoadedForCurrentDiff: boolean;
  isProjectLoading: boolean;
  disabled: boolean;
  onSearchChange: (value: string) => void;
  onActiveTabChange: (value: TabKey) => void;
  onSetVisibleSelection: (selected: boolean) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onToggleFile: (id: FileId) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
  onSetFiles: (ids: FileId[], selected: boolean) => void;
  onCopyPaths: (paths: string[], absolute: boolean) => void;
  onToggleExpanded: (path: string) => void;
  onOpen: (file: TreeFile) => void;
};

export function FileSidebar({
  rows,
  selected,
  activePath,
  activeTab,
  search,
  rowHeight,
  repoRoot,
  visibleFiles,
  diffCount,
  projectCount,
  selectedCount,
  projectLoadedForCurrentDiff,
  isProjectLoading,
  disabled,
  onSearchChange,
  onActiveTabChange,
  onSetVisibleSelection,
  onExpandAll,
  onCollapseAll,
  onToggleFile,
  onToggleFolder,
  onSetFiles,
  onCopyPaths,
  onToggleExpanded,
  onOpen,
}: FileSidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-toolbar">
        <div className="search-box">
          <Search size={14} />
          <Input
            aria-label="Search files"
            placeholder="Search files"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <div className="selection-tools">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={disabled || visibleFiles.length === 0}
            onClick={() => onSetVisibleSelection(true)}
            title="Select all files in this tab"
          >
            <CheckSquare size={15} />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={disabled || visibleFiles.length === 0}
            onClick={() => onSetVisibleSelection(false)}
            title="Deselect all files in this tab"
          >
            <Square size={15} />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={disabled || visibleFiles.length === 0}
            onClick={onExpandAll}
            title="Expand all folders"
          >
            <ListTree size={15} />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={disabled || visibleFiles.length === 0}
            onClick={onCollapseAll}
            title="Collapse all folders"
          >
            <ListCollapse size={15} />
          </Button>
        </div>
      </div>

      <ToggleGroup
        type="single"
        value={activeTab}
        onValueChange={(value) => value && onActiveTabChange(value as TabKey)}
        className="file-tabs"
      >
        <ToggleGroupItem value="diff">Changed {diffCount}</ToggleGroupItem>
        <ToggleGroupItem value="project">
          Project {isProjectLoading ? "..." : projectLoadedForCurrentDiff ? projectCount : ""}
        </ToggleGroupItem>
        <ToggleGroupItem value="selected">Selected {selectedCount}</ToggleGroupItem>
      </ToggleGroup>

      <FileTree
        rows={rows}
        selected={selected}
        activePath={activePath}
        rowHeight={rowHeight}
        repoRoot={repoRoot}
        showPathContext={Boolean(search.trim())}
        onToggleFile={onToggleFile}
        onToggleFolder={onToggleFolder}
        onSetFiles={onSetFiles}
        onCopyPaths={onCopyPaths}
        onToggleExpanded={onToggleExpanded}
        onOpen={onOpen}
      />
    </aside>
  );
}
