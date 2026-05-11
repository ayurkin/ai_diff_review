import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { DiffEditorEditors } from "monaco-editor/esm/vs/editor/browser/widget/diffEditor/components/diffEditorEditors.js";
import CssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import HtmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import TsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

let configured = false;

type MonacoEnvironmentHost = typeof globalThis & {
  MonacoEnvironment?: {
    getWorker(workerId: string, label: string): Worker;
  };
};

type MonacoEditorOptions = Record<string, unknown> & {
  glyphMargin?: boolean;
};

type DiffEditorEditorsPrototype = {
  _adjustOptionsForLeftHandSide(
    reader: unknown,
    changedOptions: MonacoEditorOptions,
  ): MonacoEditorOptions;
  __aiReviewOriginalGutterPatch?: boolean;
};

export function setupMonaco() {
  if (configured) {
    return;
  }

  patchDiffOriginalGutter();

  const host = self as MonacoEnvironmentHost;
  host.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === "json") {
        return new JsonWorker();
      }
      if (label === "css" || label === "scss" || label === "less") {
        return new CssWorker();
      }
      if (label === "html" || label === "handlebars" || label === "razor") {
        return new HtmlWorker();
      }
      if (label === "typescript" || label === "javascript") {
        return new TsWorker();
      }
      return new EditorWorker();
    },
  };

  loader.config({ monaco });
  configured = true;
}

function patchDiffOriginalGutter() {
  const prototype = DiffEditorEditors.prototype as unknown as DiffEditorEditorsPrototype;
  if (prototype.__aiReviewOriginalGutterPatch) {
    return;
  }

  const adjustOptionsForLeftHandSide = Reflect.get(
    prototype,
    "_adjustOptionsForLeftHandSide",
  );
  prototype._adjustOptionsForLeftHandSide = function adjustedOptionsForLeftHandSide(
    reader,
    changedOptions,
  ) {
    const options = adjustOptionsForLeftHandSide.call(this, reader, changedOptions);
    options.glyphMargin = false;
    return options;
  };
  prototype.__aiReviewOriginalGutterPatch = true;
}
