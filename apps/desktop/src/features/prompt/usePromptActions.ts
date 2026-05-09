import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  buildReviewContext,
  saveReviewContextToFile,
  type BuildContextLimits,
  type RepoSnapshot,
  type SelectionSnapshot,
} from "@/api";
import {
  copyText,
  COPY_PROMPT_LIMIT_BYTES,
  formatBytes,
  SAVE_PROMPT_LIMIT_BYTES,
} from "@/lib/appState";
import {
  CONTEXT_TEMPLATE_BODY,
  PROMPT_PREVIEW_CHARS,
  type DesktopSettings,
} from "@/lib/settings";

type PromptActionsOptions = {
  repo: RepoSnapshot | null;
  selection: SelectionSnapshot;
  setPreview: (preview: string) => void;
  setError: (error: string) => void;
  setBusy: (busy: boolean) => void;
  showToast: (message: string, kind?: "info" | "error") => void;
};

export function usePromptActions({
  repo,
  selection,
  setPreview,
  setError,
  setBusy,
  showToast,
}: PromptActionsOptions) {
  async function buildPrompt(promptValue: string, limits: BuildContextLimits = {}) {
    if (!repo || selection.selected.length === 0) {
      return null;
    }
    return buildReviewContext(repo.repoId, promptValue, CONTEXT_TEMPLATE_BODY, limits);
  }

  async function copyPrompt(promptDraft: string) {
    setBusy(true);
    setError("");
    try {
      const result = await buildPrompt(promptDraft, {
        maxPromptBytes: COPY_PROMPT_LIMIT_BYTES,
      });
      if (!result) {
        return;
      }
      if (result.truncated) {
        setError("Prompt is too large for clipboard. Use Save Prompt or select fewer files.");
        return;
      }
      await copyText(result.prompt);
      showToast(
        `Copied prompt: ${result.diffFileCount} diff files, ${result.contextFileCount} context files, ${formatBytes(result.bytes)}`,
      );
    } catch (caught) {
      setError(String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function savePrompt(promptDraft: string) {
    setBusy(true);
    setError("");
    try {
      if (!repo || selection.selected.length === 0) {
        return;
      }
      const path = await saveDialog({
        title: "Save Prompt",
        defaultPath: "ai-review-prompt.txt",
        filters: [{ name: "Text", extensions: ["txt", "md"] }],
      });
      if (!path) {
        return;
      }
      const result = await saveReviewContextToFile(
        repo.repoId,
        path,
        promptDraft,
        CONTEXT_TEMPLATE_BODY,
        { maxPromptBytes: SAVE_PROMPT_LIMIT_BYTES },
      );
      showToast(`Saved prompt to ${path}${result.truncated ? " (truncated by safety limit)" : ""}`);
    } catch (caught) {
      setError(String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function previewPrompt(_nextSettings: DesktopSettings, promptDraft: string) {
    setError("");
    try {
      const result = await buildPrompt(promptDraft, {
        previewLimitBytes: PROMPT_PREVIEW_CHARS,
      });
      setPreview(result?.prompt ?? "");
      if (result?.truncated) {
        showToast("Prompt preview truncated to the first 100 KB.");
      }
    } catch (caught) {
      setError(String(caught));
    }
  }

  return {
    copyPrompt,
    savePrompt,
    previewPrompt,
  };
}
