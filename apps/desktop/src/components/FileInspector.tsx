import Editor, {
  DiffEditor,
  type DiffOnMount,
  type Monaco,
  type OnMount,
} from "@monaco-editor/react";
import { FileWarning, Loader2 } from "lucide-react";
import type { FileDiff, FileId, FilePreview } from "@/api";
import { setupMonaco } from "@/components/monaco/setupMonaco";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type InspectorViewMode = "diff" | "result" | "content";

type FileInspectorProps = {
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
  onViewModeChange: (mode: InspectorViewMode) => void;
};

let monacoThemeDefined = false;
setupMonaco();

export default function FileInspector({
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
        selected={selected}
        isLoading={isLoading}
        editorFontSize={editorFontSize}
        mouseWheelEditorZoom={mouseWheelEditorZoom}
        getInitialLine={getInitialLine}
        onEditorLineChange={onEditorLineChange}
        onToggleSelected={onToggleSelected}
        onViewModeChange={onViewModeChange}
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
  selected,
  isLoading,
  editorFontSize,
  mouseWheelEditorZoom,
  getInitialLine,
  onEditorLineChange,
  onToggleSelected,
  onViewModeChange,
}: FileInspectorProps & { diff: FileDiff; viewMode: "diff" | "result" }) {
  const additions = diff.file.additions ?? 0;
  const deletions = diff.file.deletions ?? 0;
  const hasFallback = diff.file.isBinary || diff.isTooLarge;

  return (
    <section className="editor-shell">
      <header className="editor-header">
        <div className="editor-title">
          <Checkbox
            checked={selected}
            aria-label={`Select ${diff.file.path}`}
            onCheckedChange={() => onToggleSelected(diff.file.id)}
          />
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
          <ToggleGroup
            type="single"
            value={viewMode}
            onValueChange={(value) => {
              if (value === "diff" || value === "result") {
                onViewModeChange(value);
              }
            }}
          >
            <ToggleGroupItem value="diff">Diff</ToggleGroupItem>
            <ToggleGroupItem value="result">Result</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </header>

      {viewMode === "result" ? (
        <ResultEditor
          preview={preview}
          isLoading={isLoading}
          path={diff.file.path}
          editorFontSize={editorFontSize}
          mouseWheelEditorZoom={mouseWheelEditorZoom}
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
          language={languageForPath(diff.file.path)}
          theme="ai-review-dark"
          beforeMount={defineMonacoTheme}
          onMount={handleDiffMount(diff.file.path, getInitialLine, onEditorLineChange)}
          options={{
            automaticLayout: true,
            contextmenu: true,
            diffWordWrap: "off",
            folding: false,
            fontFamily: "Menlo, Monaco, Consolas, monospace",
            fontSize: editorFontSize,
            glyphMargin: false,
            ignoreTrimWhitespace: false,
            lineDecorationsWidth: 0,
            lineNumbersMinChars: 2,
            minimap: { enabled: false },
            originalEditable: false,
            overviewRulerLanes: 0,
            padding: { top: 0, bottom: 0 },
            readOnly: true,
            renderIndicators: false,
            renderMarginRevertIcon: false,
            renderSideBySide: true,
            mouseWheelZoom: mouseWheelEditorZoom,
            scrollbar: {
              horizontalScrollbarSize: 8,
              verticalScrollbarSize: 8,
            },
            scrollBeyondLastLine: false,
            useInlineViewWhenSpaceIsLimited: true,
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
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview;
  isLoading: boolean;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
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
  getInitialLine,
  onEditorLineChange,
}: {
  preview: FilePreview | null;
  isLoading: boolean;
  path: string;
  editorFontSize: number;
  mouseWheelEditorZoom: boolean;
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
      className="monaco-host"
      value={preview.content}
      language={languageForPath(path)}
      theme="ai-review-dark"
      beforeMount={defineMonacoTheme}
      onMount={handleEditorMount(path, getInitialLine, onEditorLineChange)}
      options={{
        automaticLayout: true,
        contextmenu: true,
        folding: false,
        fontFamily: "Menlo, Monaco, Consolas, monospace",
        fontSize: editorFontSize,
        glyphMargin: false,
        lineDecorationsWidth: 0,
        lineNumbers: "on",
        lineNumbersMinChars: 2,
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
    revealLine(modified, getInitialLine(path));
    const disposable = modified.onDidChangeCursorPosition((event) => {
      onEditorLineChange(path, event.position.lineNumber);
    });
    editor.onDidDispose(() => disposable.dispose());
  };
}

function handleEditorMount(
  path: string,
  getInitialLine: (path: string) => number | undefined,
  onEditorLineChange: (path: string, line: number) => void,
): OnMount {
  return (editor) => {
    revealLine(editor, getInitialLine(path));
    const disposable = editor.onDidChangeCursorPosition((event) => {
      onEditorLineChange(path, event.position.lineNumber);
    });
    editor.onDidDispose(() => disposable.dispose());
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

function defineMonacoTheme(monaco: Monaco) {
  if (monacoThemeDefined) {
    return;
  }
  monaco.editor.defineTheme("ai-review-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "", foreground: "abb2bf", background: "282c34" },
      { token: "comment", foreground: "6f7785" },
      { token: "keyword", foreground: "c678dd" },
      { token: "string", foreground: "98c379" },
      { token: "number", foreground: "d19a66" },
    ],
    colors: {
      "editor.background": "#282c34",
      "editor.foreground": "#abb2bf",
      "editor.lineHighlightBackground": "#2c313a",
      "editorLineNumber.foreground": "#5c6370",
      "editorLineNumber.activeForeground": "#abb2bf",
      "diffEditor.insertedTextBackground": "#2f4a36aa",
      "diffEditor.removedTextBackground": "#593238aa",
      "diffEditor.insertedLineBackground": "#2f4a364f",
      "diffEditor.removedLineBackground": "#5932384f",
    },
  });
  monacoThemeDefined = true;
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
