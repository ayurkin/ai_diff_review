import { lazy, Suspense } from "react";
import type { FileId, FileDiff, FilePreview } from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { Skeleton } from "@/components/ui/skeleton";

const FileInspector = lazy(() => import("@/components/FileInspector"));

type InspectorPaneProps = {
  diff: FileDiff | null;
  preview: FilePreview | null;
  viewMode: InspectorViewMode;
  selected: boolean;
  isLoading: boolean;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
  getInitialLine: (path: string) => number | undefined;
  onEditorLineChange: (path: string, line: number) => void;
  onToggleSelected: (id: FileId) => void;
  onViewModeChange: (nextMode: InspectorViewMode) => void;
};

export function InspectorPane({
  diff,
  preview,
  viewMode,
  selected,
  isLoading,
  editorFontSize,
  mouseWheelEditorZoom,
  getInitialLine,
  onEditorLineChange,
  onToggleSelected,
  onViewModeChange,
}: InspectorPaneProps) {
  return (
    <section className="detail-pane">
      {diff || preview || isLoading ? (
        <Suspense fallback={<InspectorFallback />}>
          <FileInspector
            diff={diff}
            preview={preview}
            viewMode={viewMode}
            selected={selected}
            isLoading={isLoading}
            editorFontSize={editorFontSize}
            mouseWheelEditorZoom={mouseWheelEditorZoom}
            getInitialLine={getInitialLine}
            onEditorLineChange={onEditorLineChange}
            onToggleSelected={onToggleSelected}
            onViewModeChange={onViewModeChange}
          />
        </Suspense>
      ) : (
        <EmptyInspector />
      )}
    </section>
  );
}

function InspectorFallback() {
  return (
    <div className="empty-detail">
      <Skeleton className="inspector-skeleton" />
      <span>Loading editor...</span>
    </div>
  );
}

function EmptyInspector() {
  return (
    <div className="empty-detail">
      <span>Select a file to open Diff, Result, or Content.</span>
    </div>
  );
}
