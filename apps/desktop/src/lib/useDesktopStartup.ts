import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import {
  clampSidebarWidth,
  DEFAULT_PROMPT_DRAFT,
  defaultSidebarWidth,
} from "@/lib/appState";
import {
  loadDesktopSettings,
  type DesktopSettings,
} from "@/lib/settings";

type DesktopStartupOptions = {
  setSettings: Dispatch<SetStateAction<DesktopSettings>>;
  setPromptDraft: (value: string) => void;
  setSidebarWidth: (value: number) => void;
  setSettingsLoaded: (loaded: boolean) => void;
  onOpenRepository: (
    path: string,
    options: { restoreWorkspace?: boolean; settingsOverride?: DesktopSettings },
  ) => Promise<void>;
};

export function useDesktopStartup({
  setSettings,
  setPromptDraft,
  setSidebarWidth,
  setSettingsLoaded,
  onOpenRepository,
}: DesktopStartupOptions) {
  const openRepositoryRef = useRef(onOpenRepository);
  const didAutoOpen = useRef(false);

  useEffect(() => {
    openRepositoryRef.current = onOpenRepository;
  }, [onOpenRepository]);

  useEffect(() => {
    void loadDesktopSettings().then((nextSettings) => {
      setSettings(nextSettings);
      setPromptDraft(nextSettings.lastInstruction || DEFAULT_PROMPT_DRAFT);
      setSidebarWidth(clampSidebarWidth(nextSettings.sidebarWidthPx ?? defaultSidebarWidth()));
      setSettingsLoaded(true);
      if (!didAutoOpen.current) {
        didAutoOpen.current = true;
        const lastRepo = nextSettings.lastRepo ?? nextSettings.recentRepos[0];
        if (lastRepo) {
          void openRepositoryRef.current(lastRepo, {
            restoreWorkspace: true,
            settingsOverride: nextSettings,
          });
        }
      }
    });
  }, [setPromptDraft, setSettings, setSettingsLoaded, setSidebarWidth]);
}
