import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  normalizeInstruction,
  saveDesktopSettings,
  type DesktopSettings,
} from "@/lib/settings";

type PromptDraftPersistenceOptions = {
  settingsLoaded: boolean;
  repoRoot?: string;
  diffKey: string;
  promptDraft: string;
  setSettings: Dispatch<SetStateAction<DesktopSettings>>;
};

export function usePromptDraftPersistence({
  settingsLoaded,
  repoRoot,
  diffKey,
  promptDraft,
  setSettings,
}: PromptDraftPersistenceOptions) {
  useEffect(() => {
    if (!settingsLoaded) {
      return;
    }
    const timeout = window.setTimeout(() => {
      setSettings((current) => {
        const normalized = normalizeInstruction(promptDraft);
        let nextWorkspaces = current.workspacesByRepo;
        let workspaceChanged = false;
        if (repoRoot && diffKey) {
          const existing = current.workspacesByRepo[repoRoot] ?? { repoPath: repoRoot };
          if (existing.promptDraftByDiffKey?.[diffKey] !== normalized) {
            nextWorkspaces = { ...current.workspacesByRepo };
            workspaceChanged = true;
            nextWorkspaces[repoRoot] = {
              ...existing,
              repoPath: repoRoot,
              promptDraftByDiffKey: {
                ...(existing.promptDraftByDiffKey ?? {}),
                [diffKey]: normalized,
              },
            };
          }
        }
        if (current.lastInstruction === normalized && !workspaceChanged) {
          return current;
        }
        const nextSettings = {
          ...current,
          lastInstruction: normalized,
          workspacesByRepo: nextWorkspaces,
        };
        void saveDesktopSettings(nextSettings);
        return nextSettings;
      });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [diffKey, promptDraft, repoRoot, settingsLoaded, setSettings]);
}
