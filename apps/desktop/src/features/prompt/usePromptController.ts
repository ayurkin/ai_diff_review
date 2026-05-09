import { useState, type Dispatch, type SetStateAction } from "react";
import type { RepoSnapshot, SelectionSnapshot } from "@/api";
import {
  DEFAULT_PROMPT_DRAFT,
  type ToastState,
} from "@/lib/appState";
import {
  type DesktopSettings,
  normalizeInstruction,
  saveDesktopSettings,
} from "@/lib/settings";
import { usePromptDraftPersistence } from "@/lib/usePromptDraftPersistence";
import { usePromptActions } from "@/features/prompt/usePromptActions";

type PromptControllerOptions = {
  settingsLoaded: boolean;
  repo: RepoSnapshot | null;
  currentDiffKey: string;
  selection: SelectionSnapshot;
  setSettings: Dispatch<SetStateAction<DesktopSettings>>;
  setError: Dispatch<SetStateAction<string>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setToast: Dispatch<SetStateAction<ToastState>>;
};

export function usePromptController({
  settingsLoaded,
  repo,
  currentDiffKey,
  selection,
  setSettings,
  setError,
  setBusy,
  setToast,
}: PromptControllerOptions) {
  const [promptComposerOpen, setPromptComposerOpen] = useState(false);
  const [promptPreview, setPromptPreview] = useState("");
  const [promptDraft, setPromptDraft] = useState(DEFAULT_PROMPT_DRAFT);

  usePromptDraftPersistence({
    settingsLoaded,
    repoRoot: repo?.root,
    diffKey: currentDiffKey,
    promptDraft,
    setSettings,
  });

  const promptActions = usePromptActions({
    repo,
    selection,
    setPreview: setPromptPreview,
    setError,
    setBusy,
    showToast: (message, kind = "info") => {
      if (message) {
        setToast({ message, kind });
      }
    },
  });

  async function savePromptComposerSettings(nextSettings: DesktopSettings) {
    const updatedSettings = {
      ...nextSettings,
      lastInstruction: normalizeInstruction(promptDraft),
    };
    setSettings(updatedSettings);
    await saveDesktopSettings(updatedSettings);
    setToast({ message: "Prompt saved", kind: "info" });
  }

  function handlePromptDraftChange(value: string) {
    setPromptDraft(value);
    setPromptPreview("");
  }

  return {
    ...promptActions,
    handlePromptDraftChange,
    promptComposerOpen,
    promptDraft,
    promptPreview,
    savePromptComposerSettings,
    setPromptComposerOpen,
    setPromptDraft,
  };
}
