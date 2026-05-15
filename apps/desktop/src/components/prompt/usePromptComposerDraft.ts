import { useEffect, useMemo, useRef, useState } from "react";
import type { DesktopSettings, PromptSnippet } from "@/lib/settings";
import {
  DEFAULT_SNIPPET_ID,
  DEFAULT_PROMPT_TEXT,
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
      draftSettings.promptSnippets[0],
    [draftSettings.promptSnippets, draftSettings.selectedSnippetId],
  );

  function saveSettings(nextSettings = draftSettings) {
    const normalized = normalizeSettings({
      ...nextSettings,
      lastInstruction: draftPrompt,
    });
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
    saveSettings({ ...draftSettings, ...patch });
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
    const createdAt = Date.now();
    const id = snippetId(createdAt);
    saveSettings({
      ...draftSettings,
      selectedSnippetId: id,
      promptSnippets: [
        {
          id,
          name: "New snippet",
          body: "",
          createdAt,
          isBuiltIn: false,
        },
        ...draftSettings.promptSnippets,
      ],
    });
    setActiveTab("snippets");
  }

  function savePromptAsSnippet(name: string) {
    const createdAt = Date.now();
    const id = snippetId(createdAt);
    saveSettings({
      ...draftSettings,
      selectedSnippetId: id,
      promptSnippets: [
        {
          id,
          name: name.trim() || defaultSnippetName(new Date(createdAt)),
          body: draftPrompt,
          createdAt,
          isBuiltIn: false,
        },
        ...draftSettings.promptSnippets,
      ],
    });
  }

  function updateSelectedSnippet(patch: Partial<PromptSnippet>) {
    if (!selectedSnippet) {
      return;
    }
    updateSnippet(selectedSnippet.id, patch);
  }

  function updateSnippet(snippetId: string, patch: Partial<PromptSnippet>) {
    saveSettings({
      ...draftSettings,
      promptSnippets: draftSettings.promptSnippets.map((snippet) =>
        snippet.id === snippetId ? { ...snippet, ...patch } : snippet,
      ),
    });
  }

  function deleteSnippet() {
    if (!selectedSnippet) {
      return;
    }
    const remaining = draftSettings.promptSnippets.filter(
      (snippet) => snippet.id !== selectedSnippet.id,
    );
    const nextSnippets =
      remaining.length > 0 ? remaining : makeDefaultSnippetReplacement();
    saveSettings({
      ...draftSettings,
      selectedSnippetId: nextSnippets[0]?.id ?? DEFAULT_SNIPPET_ID,
      promptSnippets: nextSnippets,
    });
  }

  return {
    activeTab,
    draftPrompt,
    draftSettings,
    selectedSnippet,
    textareaRef,
    addSnippet,
    deleteSnippet,
    insertSnippet,
    savePromptAsSnippet,
    saveSettings,
    setActiveTab,
    setDraftSettings,
    updateDraftSettings,
    updatePrompt,
    updateSnippet,
    updateSelectedSnippet,
  };
}

export function defaultSnippetName(date = new Date()) {
  const pad = (value: number) => value.toString().padStart(2, "0");
  return [
    "snippet",
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("_");
}

function snippetId(createdAt: number) {
  return `snippet:${createdAt.toString(36)}`;
}

function makeDefaultSnippetReplacement(): PromptSnippet[] {
  return [
    {
      id: DEFAULT_SNIPPET_ID,
      name: "Review",
      body: DEFAULT_PROMPT_TEXT,
      createdAt: Date.now(),
      isBuiltIn: false,
    },
  ];
}
