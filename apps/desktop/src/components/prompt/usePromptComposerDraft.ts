import { useEffect, useMemo, useRef, useState } from "react";
import type { DesktopSettings, PromptSnippet } from "@/lib/settings";
import {
  builtInPromptSnippets,
  DEFAULT_SNIPPET_ID,
  MAX_INSTRUCTION_CHARS,
  normalizeSettings,
} from "@/lib/settings";

export type ComposerTab = "compose" | "snippets";

type UsePromptComposerDraftArgs = {
  open: boolean;
  settings: DesktopSettings;
  promptDraft: string;
  onPromptDraftChange: (value: string) => void;
  onSaveSettings: (settings: DesktopSettings) => void;
};

export function usePromptComposerDraft({
  open,
  settings,
  promptDraft,
  onPromptDraftChange,
  onSaveSettings,
}: UsePromptComposerDraftArgs) {
  const [draftSettings, setDraftSettings] = useState(settings);
  const [draftPrompt, setDraftPrompt] = useState(promptDraft);
  const [activeTab, setActiveTab] = useState<ComposerTab>("compose");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraftSettings(settings);
      setDraftPrompt(promptDraft);
      setActiveTab("compose");
    }
    wasOpenRef.current = open;
  }, [open, promptDraft, settings]);

  const selectedSnippet = useMemo(
    () =>
      draftSettings.promptSnippets.find(
        (snippet) => snippet.id === draftSettings.selectedSnippetId,
      ) ??
      draftSettings.promptSnippets.find((snippet) => snippet.id === DEFAULT_SNIPPET_ID) ??
      draftSettings.promptSnippets[0],
    [draftSettings.promptSnippets, draftSettings.selectedSnippetId],
  );
  const canEditSelected = Boolean(selectedSnippet && !selectedSnippet.isBuiltIn);

  function saveSettings(nextSettings = draftSettings) {
    const normalized = normalizeSettings(nextSettings);
    setDraftSettings(normalized);
    onSaveSettings(normalized);
    return normalized;
  }

  function updatePrompt(value: string) {
    const nextValue = value.slice(0, MAX_INSTRUCTION_CHARS);
    setDraftPrompt(nextValue);
    onPromptDraftChange(nextValue);
  }

  function updateDraftSettings(patch: Partial<DesktopSettings>) {
    setDraftSettings((current) => ({ ...current, ...patch }));
  }

  function insertSnippet(snippet: PromptSnippet) {
    const textarea = textareaRef.current;
    if (!textarea) {
      updatePrompt(`${draftPrompt}${draftPrompt ? "\n\n" : ""}${snippet.body}`);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const separatorBefore = start > 0 && !draftPrompt.slice(0, start).endsWith("\n") ? "\n\n" : "";
    const separatorAfter = end < draftPrompt.length && !draftPrompt.slice(end).startsWith("\n") ? "\n\n" : "";
    const next =
      draftPrompt.slice(0, start) +
      separatorBefore +
      snippet.body +
      separatorAfter +
      draftPrompt.slice(end);
    const cursor = start + separatorBefore.length + snippet.body.length;

    updatePrompt(next);
    saveSettings({ ...draftSettings, selectedSnippetId: snippet.id });
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  function addSnippet() {
    const id = `snippet:${Date.now().toString(36)}`;
    setDraftSettings({
      ...draftSettings,
      selectedSnippetId: id,
      promptSnippets: [
        ...draftSettings.promptSnippets,
        {
          id,
          name: "New snippet",
          body: "Review these changes.",
          isBuiltIn: false,
        },
      ],
    });
    setActiveTab("snippets");
  }

  function duplicateSnippet() {
    const source = selectedSnippet ?? builtInPromptSnippets()[0];
    const id = `snippet:${Date.now().toString(36)}`;
    setDraftSettings({
      ...draftSettings,
      selectedSnippetId: id,
      promptSnippets: [
        ...draftSettings.promptSnippets,
        {
          id,
          name: `${source.name} Copy`,
          body: source.body,
          isBuiltIn: false,
        },
      ],
    });
    setActiveTab("snippets");
  }

  function updateSelectedSnippet(patch: Partial<PromptSnippet>) {
    if (!selectedSnippet || selectedSnippet.isBuiltIn) {
      return;
    }
    setDraftSettings({
      ...draftSettings,
      promptSnippets: draftSettings.promptSnippets.map((snippet) =>
        snippet.id === selectedSnippet.id ? { ...snippet, ...patch } : snippet,
      ),
    });
  }

  function deleteSnippet() {
    if (!selectedSnippet || selectedSnippet.isBuiltIn) {
      return;
    }
    setDraftSettings({
      ...draftSettings,
      selectedSnippetId: DEFAULT_SNIPPET_ID,
      promptSnippets: draftSettings.promptSnippets.filter(
        (snippet) => snippet.id !== selectedSnippet.id,
      ),
    });
  }

  function resetBuiltIns() {
    setDraftSettings({
      ...draftSettings,
      selectedSnippetId: DEFAULT_SNIPPET_ID,
      promptSnippets: [
        ...builtInPromptSnippets(),
        ...draftSettings.promptSnippets.filter((snippet) => !snippet.isBuiltIn),
      ],
    });
  }

  return {
    activeTab,
    canEditSelected,
    draftPrompt,
    draftSettings,
    selectedSnippet,
    textareaRef,
    addSnippet,
    deleteSnippet,
    duplicateSnippet,
    insertSnippet,
    resetBuiltIns,
    saveSettings,
    setActiveTab,
    setDraftSettings,
    updateDraftSettings,
    updatePrompt,
    updateSelectedSnippet,
  };
}
