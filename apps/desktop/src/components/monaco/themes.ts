import type { Monaco } from "@monaco-editor/react";
import type { ResolvedTheme } from "@/lib/useResolvedTheme";

let monacoThemeDefined = false;

export function defineMonacoThemes(monaco: Monaco) {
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
  monaco.editor.defineTheme("ai-review-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "", foreground: "24292f", background: "ffffff" },
      { token: "comment", foreground: "6e7781" },
      { token: "keyword", foreground: "8250df" },
      { token: "string", foreground: "116329" },
      { token: "number", foreground: "953800" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "editor.foreground": "#24292f",
      "editor.lineHighlightBackground": "#f6f8fa",
      "editorLineNumber.foreground": "#8c959f",
      "editorLineNumber.activeForeground": "#24292f",
      "diffEditor.insertedTextBackground": "#aceebb55",
      "diffEditor.removedTextBackground": "#ffcecb66",
      "diffEditor.insertedLineBackground": "#dafbe14f",
      "diffEditor.removedLineBackground": "#ffebe94f",
    },
  });
  monacoThemeDefined = true;
}

export function monacoThemeName(colorTheme: ResolvedTheme) {
  return colorTheme === "light" ? "ai-review-light" : "ai-review-dark";
}
