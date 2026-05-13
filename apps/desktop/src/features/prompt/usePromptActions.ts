import {
  buildReviewContext,
  type BuildContextLimits,
  type RepoSnapshot,
  type SelectionSnapshot,
} from "@/api";
import {
  copyText,
  COPY_PROMPT_LIMIT_BYTES,
  formatBytes,
} from "@/lib/appState";
import {
  CONTEXT_TEMPLATE_BODY,
  type DesktopSettings,
} from "@/lib/settings";

type PromptActionsOptions = {
  repo: RepoSnapshot | null;
  selection: SelectionSnapshot;
  settings: DesktopSettings;
  setError: (error: string) => void;
  setBusy: (busy: boolean) => void;
  showToast: (message: string, kind?: "info" | "error") => void;
};

export function usePromptActions({
  repo,
  selection,
  settings,
  setError,
  setBusy,
  showToast,
}: PromptActionsOptions) {
  async function buildPrompt(
    promptValue: string,
    promptSettings = settings,
    limits: BuildContextLimits = {},
  ) {
    if (!repo || selection.selected.length === 0) {
      return null;
    }
    return buildReviewContext(repo.repoId, promptValue, CONTEXT_TEMPLATE_BODY, {
      ...limits,
      changedFilesContent: promptSettings.changedFilesContent,
    });
  }

  async function copyPrompt(promptDraft: string, promptSettings = settings) {
    setBusy(true);
    setError("");
    try {
      const result = await buildPrompt(promptDraft, promptSettings, {
        maxPromptBytes: COPY_PROMPT_LIMIT_BYTES,
      });
      if (!result) {
        return;
      }
      if (result.truncated) {
        setError("Prompt is too large for clipboard. Select fewer files or reduce context.");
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

  return {
    copyPrompt,
  };
}
