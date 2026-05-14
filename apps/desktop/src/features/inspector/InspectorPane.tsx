import { lazy, Suspense } from "react";
import type { FileDiff, FilePreview } from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { Skeleton } from "@/components/ui/skeleton";
import type { DiffLayout } from "@/lib/settings";
import type { ResolvedTheme } from "@/lib/useResolvedTheme";

const FileInspector = lazy(() => import("@/components/FileInspector"));

type InspectorPaneProps = {
  diff: FileDiff | null;
  preview: FilePreview | null;
  contentScope: string;
  viewMode: InspectorViewMode;
  isLoading: boolean;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
  diffLayout: DiffLayout;
  colorTheme: ResolvedTheme;
  getInitialLine: (path: string) => number | undefined;
  onEditorLineChange: (path: string, line: number) => void;
  onViewModeChange: (nextMode: InspectorViewMode) => void;
  onDiffLayoutChange: (layout: DiffLayout) => void;
};

export function InspectorPane({
  diff,
  preview,
  contentScope,
  viewMode,
  isLoading,
  editorFontSize,
  mouseWheelEditorZoom,
  diffLayout,
  colorTheme,
  getInitialLine,
  onEditorLineChange,
  onViewModeChange,
  onDiffLayoutChange,
}: InspectorPaneProps) {
  return (
    <section className="detail-pane">
      {diff || preview || isLoading ? (
        <Suspense fallback={<InspectorFallback />}>
          <FileInspector
            diff={diff}
            preview={preview}
            contentScope={contentScope}
            viewMode={viewMode}
            isLoading={isLoading}
            editorFontSize={editorFontSize}
            mouseWheelEditorZoom={mouseWheelEditorZoom}
            diffLayout={diffLayout}
            colorTheme={colorTheme}
            getInitialLine={getInitialLine}
            onEditorLineChange={onEditorLineChange}
            onViewModeChange={onViewModeChange}
            onDiffLayoutChange={onDiffLayoutChange}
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
