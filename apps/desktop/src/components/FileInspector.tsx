import Editor, { DiffEditor } from "@monaco-editor/react";
import { FileWarning, Loader2 } from "lucide-react";
import type { FileDiff, FilePreview } from "@/api";
import {
  diffModelPath,
  editorModelPath,
  normalizedDiffEditorChromeOptions,
  normalizedEditorChromeOptions,
} from "@/components/monaco/editorChrome";
import {
  editorInstanceKey,
  handleDiffMount,
  handleEditorMount,
  languageForPath,
} from "@/components/monaco/fileInspectorMonaco";
import { setupMonaco } from "@/components/monaco/setupMonaco";
import { defineMonacoThemes, monacoThemeName } from "@/components/monaco/themes";
import { Button } from "@/components/ui/button";
import type { DiffLayout } from "@/lib/settings";
import type { ResolvedTheme } from "@/lib/useResolvedTheme";

export type InspectorViewMode = "diff" | "result" | "content";

type FileInspectorProps = {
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
  onViewModeChange: (mode: InspectorViewMode) => void;
  onDiffLayoutChange: (layout: DiffLayout) => void;
};

setupMonaco();

export default function FileInspector({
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
}: FileInspectorProps) {
  if (isLoading && !diff && !preview) {
    return <LoadingState label="Loading file" />;
  }

  if (diff) {
    return (
      <DiffInspector
        diff={diff}
        preview={preview}
        contentScope={contentScope}
        viewMode={viewMode === "content" ? "result" : viewMode}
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
    );
  }

  if (preview) {
    return (
      <ContentInspector
        preview={preview}
        contentScope={contentScope}
        isLoading={isLoading}
        editorFontSize={editorFontSize}
        mouseWheelEditorZoom={mouseWheelEditorZoom}
        colorTheme={colorTheme}
        getInitialLine={getInitialLine}
        onEditorLineChange={onEditorLineChange}
      />
    );
  }

  return <EmptyState label="Open a file to inspect its contents." />;
}

function DiffInspector({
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
}: FileInspectorProps & { diff: FileDiff; viewMode: "diff" | "result" }) {
  const additions = diff.file.additions ?? 0;
  const deletions = diff.file.deletions ?? 0;
  const hasFallback = diff.file.isBinary || diff.isTooLarge;
  const renameOnly = isRenameOnlyDiff(diff, additions, deletions);

  return (
    <section className="editor-shell">
      <header className="editor-header">
        <div className="editor-title no-checkbox">
          <div>
            <h1 title={renameTitle(diff.file.oldPath, diff.file.path)}>{diff.file.path}</h1>
          </div>
        </div>
        <div className="editor-meta">
          <span className={`file-state ${statusClass(diff.file.statusLabel)}`}>
            {statusText(diff.file.statusLabel)}
          </span>
          <span className="stat-add">+{additions.toLocaleString()}</span>
          <span className="stat-del">-{deletions.toLocaleString()}</span>
          <span className="token-chip">{diff.file.tokenLabel} tok</span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="editor-meta-switch"
            onClick={() => onViewModeChange(viewMode === "diff" ? "result" : "diff")}
          >
            {viewMode === "diff" ? "Result" : "Diff"}
          </Button>
          {viewMode === "diff" ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="editor-meta-switch"
              onClick={() =>
                onDiffLayoutChange(diffLayout === "sideBySide" ? "unified" : "sideBySide")
              }
            >
              {diffLayout === "sideBySide" ? "Unified" : "Split"}
            </Button>
          ) : null}
        </div>
      </header>

      {viewMode === "result" ? (
        <ResultEditor
          preview={preview}
          isLoading={isLoading}
          path={diff.file.path}
          contentScope={contentScope}
          editorFontSize={editorFontSize}
          mouseWheelEditorZoom={mouseWheelEditorZoom}
          colorTheme={colorTheme}
          getInitialLine={getInitialLine}
          onEditorLineChange={onEditorLineChange}
        />
      ) : hasFallback ? (
        <EmptyState
          label={
            diff.file.isBinary
              ? "Binary file. Text diff is unavailable."
              : "Large file. Content preview is skipped."
          }
        />
      ) : renameOnly ? (
        <RenameOnlyState oldPath={diff.file.oldPath ?? diff.file.path} newPath={diff.file.path} />
      ) : (
        <DiffEditor
          key={editorInstanceKey("diff", contentScope, diff.file.oldPath ?? "", diff.file.path, diffLayout)}
          className="monaco-host"
          original={diff.oldContent ?? ""}
          modified={diff.newContent ?? ""}
          originalModelPath={diffModelPath(contentScope, diff.file.oldPath ?? diff.file.path, "original")}
          modifiedModelPath={diffModelPath(contentScope, diff.file.path, "modified")}
          language={languageForPath(diff.file.path)}
          theme={monacoThemeName(colorTheme)}
          beforeMount={defineMonacoThemes}
          onMount={handleDiffMount({
            path: diff.file.path,
            originalText: diff.oldContent ?? "",
            modifiedText: diff.newContent ?? "",
            getInitialLine,
            onEditorLineChange,
          })}
          options={{
            automaticLayout: true,
            contextmenu: true,
            diffWordWrap: "off",
            fontFamily: "Menlo, Monaco, Consolas, monospace",
            fontSize: editorFontSize,
            ...normalizedDiffEditorChromeOptions,
            ignoreTrimWhitespace: false,
            minimap: { enabled: false },
            originalEditable: false,
            overviewRulerLanes: 0,
            padding: { top: 0, bottom: 0 },
            readOnly: true,
            renderSideBySide: diffLayout === "sideBySide",
            mouseWheelZoom: mouseWheelEditorZoom,
            scrollbar: {
              horizontalScrollbarSize: 8,
              verticalScrollbarSize: 8,
            },
            scrollBeyondLastLine: false,
          }}
        />
      )}
    </section>
  );
}

function ContentInspector({
  preview,
  contentScope,
  isLoading,
  editorFontSize,
  mouseWheelEditorZoom,
  colorTheme,
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview;
  contentScope: string;
  isLoading: boolean;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
  colorTheme: ResolvedTheme;
  getInitialLine: (path: string) => number | undefined;
  onEditorLineChange: (path: string, line: number) => void;
}) {
  return (
    <section className="editor-shell">
      <header className="editor-header">
        <div className="editor-title no-checkbox">
          <div>
            <h1>{preview.path}</h1>
            <p>Read-only source content</p>
          </div>
        </div>
        <div className="editor-meta">
          <span className="token-chip">{preview.tokenLabel} tok</span>
        </div>
      </header>
      <ResultEditor
        preview={preview}
        isLoading={isLoading}
        path={preview.path}
        contentScope={contentScope}
        editorFontSize={editorFontSize}
        mouseWheelEditorZoom={mouseWheelEditorZoom}
        colorTheme={colorTheme}
        getInitialLine={getInitialLine}
        onEditorLineChange={onEditorLineChange}
      />
    </section>
  );
}

function ResultEditor({
  preview,
  isLoading,
  path,
  contentScope,
  editorFontSize,
  mouseWheelEditorZoom,
  colorTheme,
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview | null;
  isLoading: boolean;
  path: string;
  contentScope: string;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
  colorTheme: ResolvedTheme;
  getInitialLine: (path: string) => number | undefined;
  onEditorLineChange: (path: string, line: number) => void;
}) {
  if (isLoading) {
    return <LoadingState label="Loading content" />;
  }
  if (!preview) {
    return <EmptyState label="Open Result to load source content." />;
  }
  if (preview.isTooLarge) {
    return <EmptyState label="Large file. Content preview is skipped." />;
  }
  return (
    <Editor
      key={editorInstanceKey("result", contentScope, path)}
      className="monaco-host result-monaco-host"
      path={editorModelPath(contentScope, path, "result")}
      value={preview.content}
      language={languageForPath(path)}
      theme={monacoThemeName(colorTheme)}
      beforeMount={defineMonacoThemes}
      onMount={handleEditorMount(path, getInitialLine, onEditorLineChange)}
      options={{
        automaticLayout: true,
        contextmenu: true,
        fontFamily: "Menlo, Monaco, Consolas, monospace",
        fontSize: editorFontSize,
        ...normalizedEditorChromeOptions,
        lineNumbers: "on",
        minimap: { enabled: false },
        overviewRulerLanes: 0,
        padding: { top: 0, bottom: 0 },
        readOnly: true,
        mouseWheelZoom: mouseWheelEditorZoom,
        scrollbar: {
          horizontalScrollbarSize: 8,
          verticalScrollbarSize: 8,
        },
        scrollBeyondLastLine: false,
        wordWrap: "off",
      }}
    />
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="empty-detail">
      <FileWarning size={22} />
      <span>{label}</span>
    </div>
  );
}

function RenameOnlyState({
  oldPath,
  newPath,
}: {
  oldPath: string;
  newPath: string;
}) {
  return (
    <div className="empty-detail rename-only-state">
      <span>Renamed without content changes.</span>
      <code>{oldPath}</code>
      <span>-&gt;</span>
      <code>{newPath}</code>
    </div>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="empty-detail">
      <Loader2 className="spin" size={22} />
      <span>{label}</span>
    </div>
  );
}

function statusText(status: string) {
  const first = status.charAt(0);
  switch (first) {
    case "A":
      return "Added";
    case "M":
      return "Modified";
    case "D":
      return "Deleted";
    case "R":
      return "Renamed";
    case "C":
      return "Copied";
    default:
      return status;
  }
}

function statusClass(status: string) {
  return `status-${status.charAt(0).toLowerCase() || "unknown"}`;
}

function isRenameOnlyDiff(diff: FileDiff, additions: number, deletions: number) {
  return Boolean(
    diff.file.oldPath &&
      additions === 0 &&
      deletions === 0 &&
      (diff.oldContent ?? "") === (diff.newContent ?? ""),
  );
}

function renameTitle(oldPath: string | undefined, newPath: string) {
  return oldPath ? `${oldPath} -> ${newPath}` : newPath;
}
