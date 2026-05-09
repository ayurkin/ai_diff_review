import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  DEFAULT_SETTINGS,
  type DesktopSettings,
  MAX_EDITOR_FONT_SIZE,
  MAX_UI_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  MIN_UI_FONT_SIZE,
  normalizeSettings,
  saveDesktopSettings,
} from "@/lib/settings";

export function useFontShortcuts(
  setSettings: Dispatch<SetStateAction<DesktopSettings>>,
) {
  useEffect(() => {
    function handleFontShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }
      const key = event.key;
      const delta = key === "+" || key === "=" ? 1 : key === "-" ? -1 : 0;
      const shouldReset = key === "0";
      if (!delta && !shouldReset) {
        return;
      }
      event.preventDefault();
      setSettings((current) => {
        const next = normalizeSettings({
          ...current,
          uiFontSize: shouldReset
            ? DEFAULT_SETTINGS.uiFontSize
            : clampNumber(current.uiFontSize + delta, MIN_UI_FONT_SIZE, MAX_UI_FONT_SIZE),
          editorFontSize: shouldReset
            ? DEFAULT_SETTINGS.editorFontSize
            : clampNumber(
                current.editorFontSize + delta,
                MIN_EDITOR_FONT_SIZE,
                MAX_EDITOR_FONT_SIZE,
              ),
        });
        void saveDesktopSettings(next);
        return next;
      });
    }
    window.addEventListener("keydown", handleFontShortcut);
    return () => window.removeEventListener("keydown", handleFontShortcut);
  }, [setSettings]);
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
