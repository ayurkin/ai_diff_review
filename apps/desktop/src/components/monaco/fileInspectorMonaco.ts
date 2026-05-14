import type { DiffOnMount, OnMount } from "@monaco-editor/react";
import {
  createAnimationFrameScheduler,
  createDiffEditorChromeScheduler,
  layoutEditor,
  normalizeDiffEditorChrome,
  normalizeEditorChrome,
  observeEditorResize,
} from "@/components/monaco/editorChrome";

export function handleDiffMount({
  path,
  originalText,
  modifiedText,
  getInitialLine,
  onEditorLineChange,
}: {
  path: string;
  originalText: string;
  modifiedText: string;
  getInitialLine: (path: string) => number | undefined;
  onEditorLineChange: (path: string, line: number) => void;
}): DiffOnMount {
  return (editor) => {
    const modified = editor.getModifiedEditor();
    syncDiffEditorContent(editor, originalText, modifiedText);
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
      syncDiffEditorContent(editor, originalText, modifiedText);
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
    });
  };
}

export function handleEditorMount(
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

export function languageForPath(path: string) {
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

export function editorInstanceKey(...parts: string[]) {
  return parts.map(encodeURIComponent).join(":");
}

function syncDiffEditorContent(
  editor: Parameters<DiffOnMount>[0],
  originalText: string,
  modifiedText: string,
) {
  syncEditorContent(editor.getOriginalEditor(), originalText);
  syncEditorContent(editor.getModifiedEditor(), modifiedText);
}

function syncEditorContent(editor: Parameters<OnMount>[0], expected: string) {
  const model = editor.getModel();
  if (model && model.getValue() !== expected) {
    model.setValue(expected);
  }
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
