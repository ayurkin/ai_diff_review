import Editor, {
  DiffEditor,
  type DiffOnMount,
  type OnMount,
} from "@monaco-editor/react";
import { FileWarning, Loader2 } from "lucide-react";
import type { FileDiff, FilePreview } from "@/api";
import {
  createAnimationFrameScheduler,
  createDiffEditorChromeScheduler,
  diffModelPath,
  layoutEditor,
  normalizeDiffEditorChrome,
  normalizeEditorChrome,
  normalizedDiffEditorChromeOptions,
  normalizedEditorChromeOptions,
  observeEditorResize,
} from "@/components/monaco/editorChrome";
import { setupMonaco } from "@/components/monaco/setupMonaco";
import { defineMonacoThemes, monacoThemeName } from "@/components/monaco/themes";
import { Button } from "@/components/ui/button";
import type { DiffLayout } from "@/lib/settings";
import type { ResolvedTheme } from "@/lib/useResolvedTheme";

export type InspectorViewMode = "diff" | "result" | "content";

type FileInspectorProps = {
  diff: FileDiff | null;
  preview: FilePreview | null;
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

  return (
    <section className="editor-shell">
      <header className="editor-header">
        <div className="editor-title no-checkbox">
          <div>
            <h1>{diff.file.path}</h1>
            {diff.file.oldPath ? <p>{diff.file.oldPath}</p> : null}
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
      ) : (
        <DiffEditor
          className="monaco-host"
          original={diff.oldContent ?? ""}
          modified={diff.newContent ?? ""}
          originalModelPath={diffModelPath(diff.file.path, "original")}
          modifiedModelPath={diffModelPath(diff.file.path, "modified")}
          keepCurrentOriginalModel
          keepCurrentModifiedModel
          language={languageForPath(diff.file.path)}
          theme={monacoThemeName(colorTheme)}
          beforeMount={defineMonacoThemes}
          onMount={handleDiffMount(diff.file.path, getInitialLine, onEditorLineChange)}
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
  isLoading,
  editorFontSize,
  mouseWheelEditorZoom,
  colorTheme,
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview;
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
  editorFontSize,
  mouseWheelEditorZoom,
  colorTheme,
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview | null;
  isLoading: boolean;
  path: string;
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
      className="monaco-host result-monaco-host"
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

function handleDiffMount(
  path: string,
  getInitialLine: (path: string) => number | undefined,
  onEditorLineChange: (path: string, line: number) => void,
): DiffOnMount {
  return (editor) => {
    const modified = editor.getModifiedEditor();
    const diffModel = editor.getModel();
    const originalModel = diffModel?.original;
    const modifiedModel = diffModel?.modified;
    normalizeDiffEditorChrome(editor, { force: true });
    const scheduleLayout = createAnimationFrameScheduler(() => {
      layoutEditor(editor);
    });
    const scheduleChrome = createDiffEditorChromeScheduler(editor);
    const cleanupResize = observeEditorResize(editor, () => {
      scheduleChrome();
    });
    revealLine(modified, getInitialLine(path));
    const disposable = modified.onDidChangeCursorPosition((event) => {
      onEditorLineChange(path, event.position.lineNumber);
    });
    const scheduleEditorUpdate = () => {
      scheduleLayout();
      scheduleChrome();
    };
    const diffDisposable = editor.onDidUpdateDiff(scheduleEditorUpdate);
    const modelDisposable = editor.onDidChangeModel(scheduleEditorUpdate);
    scheduleLayout();
    scheduleChrome();
    editor.onDidDispose(() => {
      disposable.dispose();
      diffDisposable.dispose();
      modelDisposable.dispose();
      cleanupResize();
      scheduleLayout.dispose();
      scheduleChrome.dispose();
      originalModel?.dispose();
      modifiedModel?.dispose();
    });
  };
}

function handleEditorMount(
  path: string,
  getInitialLine: (path: string) => number | undefined,
  onEditorLineChange: (path: string, line: number) => void,
): OnMount {
  return (editor) => {
    normalizeEditorChrome(editor, { force: true });
    const cleanupResize = observeEditorResize(editor, () => {
      normalizeEditorChrome(editor);
    });
    revealLine(editor, getInitialLine(path));
    const disposable = editor.onDidChangeCursorPosition((event) => {
      onEditorLineChange(path, event.position.lineNumber);
    });
    editor.onDidDispose(() => {
      disposable.dispose();
      cleanupResize();
    });
  };
}

function revealLine(
  editor: Parameters<OnMount>[0],
  line: number | undefined,
) {
  if (!line) {
    return;
  }
  const model = editor.getModel();
  const maxLine = model?.getLineCount() ?? line;
  const lineNumber = Math.min(Math.max(line, 1), maxLine);
  editor.setPosition({ lineNumber, column: 1 });
  editor.revealLineInCenterIfOutsideViewport(lineNumber);
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="empty-detail">
      <FileWarning size={22} />
      <span>{label}</span>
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

function languageForPath(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "ts":
    case "tsx":
      return "typescript";
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return "javascript";
    case "json":
    case "jsonc":
      return "json";
    case "md":
    case "markdown":
      return "markdown";
    case "rs":
      return "rust";
    case "css":
      return "css";
    case "html":
      return "html";
    case "toml":
      return "toml";
    case "yaml":
    case "yml":
      return "yaml";
    default:
      return "plaintext";
  }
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
