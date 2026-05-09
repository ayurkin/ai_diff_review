import { Clipboard, CopyPlus, Eye, FileDown, RotateCcw, Trash2, WandSparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesktopSettings, PromptSnippet } from "@/lib/settings";
import {
  builtInPromptSnippets,
  DEFAULT_SNIPPET_ID,
  MAX_INSTRUCTION_CHARS,
  normalizeSettings,
} from "@/lib/settings";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

type PromptComposerSheetProps = {
  open: boolean;
  settings: DesktopSettings;
  promptDraft: string;
  preview: string;
  selectedCount: number;
  selectedTokenLabel: string;
  isBusy: boolean;
  onOpenChange: (open: boolean) => void;
  onPromptDraftChange: (value: string) => void;
  onSaveSettings: (settings: DesktopSettings) => void;
  onPreview: (settings: DesktopSettings, promptDraft: string) => void;
  onCopyPrompt: (promptDraft: string) => void;
  onSavePrompt: (promptDraft: string) => void;
  onError: (message: string) => void;
};

export function PromptComposerSheet({
  open,
  settings,
  promptDraft,
  preview,
  selectedCount,
  selectedTokenLabel,
  isBusy,
  onOpenChange,
  onPromptDraftChange,
  onSaveSettings,
  onPreview,
  onCopyPrompt,
  onSavePrompt,
  onError,
}: PromptComposerSheetProps) {
  const [draftSettings, setDraftSettings] = useState(settings);
  const [draftPrompt, setDraftPrompt] = useState(promptDraft);
  const [showSnippetManager, setShowSnippetManager] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraftSettings(settings);
      setDraftPrompt(promptDraft);
      setShowSnippetManager(false);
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
  const canEditSelected = selectedSnippet && !selectedSnippet.isBuiltIn;

  function saveSnippetSettings(nextSettings = draftSettings) {
    const normalized = normalizeSettings(nextSettings);
    setDraftSettings(normalized);
    onSaveSettings(normalized);
  }

  function updatePrompt(value: string) {
    const nextValue = value.slice(0, MAX_INSTRUCTION_CHARS);
    setDraftPrompt(nextValue);
    onPromptDraftChange(nextValue);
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
    saveSnippetSettings({ ...draftSettings, selectedSnippetId: snippet.id });
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  function addSnippetCopy() {
    const source = selectedSnippet ?? builtInPromptSnippets()[0];
    const id = `snippet:${Date.now().toString(36)}`;
    const nextSnippet: PromptSnippet = {
      id,
      name: `${source.name} Copy`,
      body: source.body,
      isBuiltIn: false,
    };
    setDraftSettings({
      ...draftSettings,
      selectedSnippetId: id,
      promptSnippets: [...draftSettings.promptSnippets, nextSnippet],
    });
    setShowSnippetManager(true);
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

  function closeComposer() {
    onOpenChange(false);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="prompt-composer-sheet">
        <SheetHeader>
          <SheetTitle>Prompt</SheetTitle>
          <SheetDescription>
            Write the review instruction. Selected files are appended when you copy or save.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="prompt-composer-scroll">
          <div className="prompt-composer-content">
            <section className="prompt-editor-section">
              <div className="prompt-editor-toolbar">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                      <WandSparkles size={14} />
                      Insert snippet
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="snippet-menu">
                    <DropdownMenuLabel>Built-in snippets</DropdownMenuLabel>
                    <DropdownMenuGroup>
                      {draftSettings.promptSnippets.map((snippet) => (
                        <DropdownMenuItem
                          key={snippet.id}
                          onSelect={() => insertSnippet(snippet)}
                        >
                          {snippet.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowSnippetManager((current) => !current)}
                >
                  Manage snippets
                </Button>
                <span className="prompt-editor-meta">
                  {draftPrompt.length.toLocaleString()}/{MAX_INSTRUCTION_CHARS.toLocaleString()} chars ·{" "}
                  {selectedCount.toLocaleString()} selected · {selectedTokenLabel} tokens
                </span>
              </div>
              <Textarea
                ref={textareaRef}
                className="prompt-editor-textarea"
                value={draftPrompt}
                maxLength={MAX_INSTRUCTION_CHARS}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (text.length > MAX_INSTRUCTION_CHARS) {
                    event.preventDefault();
                    onError("Prompt draft is limited to 20,000 characters.");
                  }
                }}
                onChange={(event) => updatePrompt(event.target.value)}
              />
            </section>

            {showSnippetManager ? (
              <section className="snippet-manager">
                <div className="prompt-section-head">
                  <h3>Snippets</h3>
                  <div className="prompt-template-actions">
                    <Button type="button" size="sm" variant="outline" onClick={addSnippetCopy}>
                      <CopyPlus size={14} />
                      Create editable copy
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={resetBuiltIns}>
                      <RotateCcw size={14} />
                      Reset built-ins
                    </Button>
                  </div>
                </div>
                <Select
                  value={draftSettings.selectedSnippetId ?? DEFAULT_SNIPPET_ID}
                  onValueChange={(selectedSnippetId) =>
                    setDraftSettings({ ...draftSettings, selectedSnippetId })
                  }
                >
                  <SelectTrigger className="template-select-trigger">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectGroup>
                      {draftSettings.promptSnippets.map((snippet) => (
                        <SelectItem key={snippet.id} value={snippet.id}>
                          {snippet.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <div className="snippet-editor">
                  <div className="prompt-section-head">
                    <h3>{canEditSelected ? "Edit custom snippet" : "Built-in snippet"}</h3>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!canEditSelected}
                      onClick={deleteSnippet}
                    >
                      <Trash2 size={14} />
                      Delete custom
                    </Button>
                  </div>
                  <Input
                    value={selectedSnippet?.name ?? ""}
                    disabled={!canEditSelected}
                    onChange={(event) => updateSelectedSnippet({ name: event.target.value })}
                  />
                  <Textarea
                    className="snippet-body-textarea"
                    value={selectedSnippet?.body ?? ""}
                    disabled={!canEditSelected}
                    onChange={(event) => updateSelectedSnippet({ body: event.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="snippet-save-button"
                  onClick={() => saveSnippetSettings()}
                >
                  Save snippets
                </Button>
              </section>
            ) : null}

            {preview ? (
              <section className="prompt-preview-section">
                <div className="prompt-section-head">
                  <h3>Final prompt preview</h3>
                  <span>First 100 KB</span>
                </div>
                <pre className="prompt-preview-box">{preview}</pre>
              </section>
            ) : null}
          </div>
        </ScrollArea>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={closeComposer}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={selectedCount === 0 || isBusy}
            onClick={() => {
              saveSnippetSettings();
              onPreview(normalizeSettings(draftSettings), draftPrompt);
            }}
          >
            <Eye size={14} />
            Preview final prompt
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={selectedCount === 0 || isBusy}
            onClick={() => {
              saveSnippetSettings();
              onSavePrompt(draftPrompt);
            }}
          >
            <FileDown size={14} />
            Save Prompt
          </Button>
          <Button
            type="button"
            className="primary-action"
            disabled={selectedCount === 0 || isBusy}
            onClick={() => {
              saveSnippetSettings();
              onCopyPrompt(draftPrompt);
            }}
          >
            <Clipboard size={14} />
            Copy Prompt
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
