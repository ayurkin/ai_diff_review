import type { editor } from "monaco-editor";

type LayoutEditor = Pick<editor.ICodeEditor, "getContainerDomNode" | "layout">;

const LINE_DECORATIONS_WIDTH = 6;
const LIGHTBULB_OFF = "off" as NonNullable<
  NonNullable<editor.IEditorOptions["lightbulb"]>["enabled"]
>;

export const normalizedEditorChromeOptions = {
  folding: false,
  glyphMargin: true,
  lineDecorationsWidth: LINE_DECORATIONS_WIDTH,
  lineNumbersMinChars: 2,
  lightbulb: { enabled: LIGHTBULB_OFF },
} as const;

export const normalizedDiffEditorChromeOptions = {
  ...normalizedEditorChromeOptions,
  renderIndicators: false,
  renderGutterMenu: false,
  renderMarginRevertIcon: false,
  renderSideBySide: true,
  renderSideBySideInlineBreakpoint: 0,
  useInlineViewWhenSpaceIsLimited: false,
} as const;

type NormalizeOptions = {
  force?: boolean;
};

export function normalizeDiffEditorChrome(
  diffEditor: editor.IDiffEditor,
  options: NormalizeOptions = {},
) {
  if (options.force) {
    diffEditor.updateOptions({
      ...normalizedDiffEditorChromeOptions,
    });
  }
  normalizeEditorChrome(diffEditor.getOriginalEditor(), options);
  normalizeEditorChrome(diffEditor.getModifiedEditor(), options);
}

export function normalizeEditorChrome(
  codeEditor: editor.ICodeEditor,
  options: NormalizeOptions = {},
) {
  if (options.force) {
    codeEditor.updateOptions(normalizedEditorChromeOptions);
    return;
  }

  const layout = codeEditor.getLayoutInfo();
  const needsNormalization =
    layout.glyphMarginWidth <= 0 ||
    layout.decorationsWidth !== LINE_DECORATIONS_WIDTH;

  if (needsNormalization) {
    codeEditor.updateOptions(normalizedEditorChromeOptions);
  }
}

export function observeEditorResize(
  editor: LayoutEditor,
  afterLayout?: () => void,
) {
  let frame: number | null = null;
  const layout = () => {
    frame = null;
    layoutEditor(editor);
    afterLayout?.();
  };
  const schedule = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
    }
    frame = requestAnimationFrame(layout);
  };
  schedule();
  if (typeof ResizeObserver === "undefined") {
    return () => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(editor.getContainerDomNode());
  return () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
    }
    observer.disconnect();
  };
}

export function createAnimationFrameScheduler(callback: () => void) {
  let frame: number | null = null;
  const schedule = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
    }
    frame = requestAnimationFrame(() => {
      frame = null;
      callback();
    });
  };
  schedule.dispose = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  };
  return schedule;
}

export function layoutEditor(editor: LayoutEditor) {
  const container = editor.getContainerDomNode();
  const rect = container.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    editor.layout({
      width: Math.floor(rect.width),
      height: Math.floor(rect.height),
    });
    return;
  }
  editor.layout();
}

export function diffModelPath(path: string, side: "original" | "modified") {
  return `ai-review://diff/${encodeURIComponent(path)}/${side}`;
}
