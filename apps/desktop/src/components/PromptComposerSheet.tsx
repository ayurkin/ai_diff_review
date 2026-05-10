import { Clipboard, CopyPlus, Eye, RotateCcw, Trash2, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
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
  onError,
}: PromptComposerSheetProps) {
  const [draftSettings, setDraftSettings] = useState(settings);
  const [draftPrompt, setDraftPrompt] = useState(promptDraft);
  const [snippetManagerOpen, setSnippetManagerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraftSettings(settings);
      setDraftPrompt(promptDraft);
      setSnippetManagerOpen(false);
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
    setSnippetManagerOpen(true);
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
            Write the review instruction. Selected files are appended when you copy.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="prompt-composer-scroll">
          <div className="prompt-composer-content">
            <section className="prompt-editor-section">
              <PromptEditor
                promptSnippets={draftSettings.promptSnippets}
                draftPrompt={draftPrompt}
                selectedCount={selectedCount}
                selectedTokenLabel={selectedTokenLabel}
                textareaRef={textareaRef}
                onInsertSnippet={insertSnippet}
                onPromptChange={updatePrompt}
                onOpenSnippetManager={() => setSnippetManagerOpen(true)}
                onError={onError}
              />
            </section>

            {preview ? (
              <PromptPreview preview={preview} />
            ) : null}
          </div>
        </ScrollArea>

        {snippetManagerOpen ? (
          <SnippetManagerDialog
            draftSettings={draftSettings}
            selectedSnippet={selectedSnippet}
            canEditSelected={Boolean(canEditSelected)}
            onClose={() => setSnippetManagerOpen(false)}
            onSelectSnippet={(selectedSnippetId) =>
              setDraftSettings({ ...draftSettings, selectedSnippetId })
            }
            onAddSnippetCopy={addSnippetCopy}
            onResetBuiltIns={resetBuiltIns}
            onUpdateSelectedSnippet={updateSelectedSnippet}
            onDeleteSnippet={deleteSnippet}
            onSaveSnippetSettings={() => saveSnippetSettings()}
          />
        ) : null}

        <PromptComposerFooter
          draftSettings={draftSettings}
          draftPrompt={draftPrompt}
          selectedCount={selectedCount}
          isBusy={isBusy}
          onClose={closeComposer}
          onSaveSnippetSettings={saveSnippetSettings}
          onPreview={onPreview}
          onCopyPrompt={onCopyPrompt}
        />
      </SheetContent>
    </Sheet>
  );
}

type PromptEditorProps = {
  promptSnippets: PromptSnippet[];
  draftPrompt: string;
  selectedCount: number;
  selectedTokenLabel: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onInsertSnippet: (snippet: PromptSnippet) => void;
  onPromptChange: (value: string) => void;
  onOpenSnippetManager: () => void;
  onError: (message: string) => void;
};

function PromptEditor({
  promptSnippets,
  draftPrompt,
  selectedCount,
  selectedTokenLabel,
  textareaRef,
  onInsertSnippet,
  onPromptChange,
  onOpenSnippetManager,
  onError,
}: PromptEditorProps) {
  return (
    <>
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
              {promptSnippets.map((snippet) => (
                <DropdownMenuItem key={snippet.id} onSelect={() => onInsertSnippet(snippet)}>
                  {snippet.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="ghost" size="sm" onClick={onOpenSnippetManager}>
          Manage snippets
        </Button>
        <span className="prompt-editor-meta">
          {draftPrompt.length.toLocaleString()}/{MAX_INSTRUCTION_CHARS.toLocaleString()} chars
          {" · "}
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
        onChange={(event) => onPromptChange(event.target.value)}
      />
    </>
  );
}

type SnippetManagerProps = {
  draftSettings: DesktopSettings;
  selectedSnippet: PromptSnippet | undefined;
  canEditSelected: boolean;
  onSelectSnippet: (selectedSnippetId: string) => void;
  onAddSnippetCopy: () => void;
  onResetBuiltIns: () => void;
  onUpdateSelectedSnippet: (patch: Partial<PromptSnippet>) => void;
  onDeleteSnippet: () => void;
  onSaveSnippetSettings: () => void;
};

function SnippetManagerDialog({
  onClose,
  ...props
}: SnippetManagerProps & {
  onClose: () => void;
}) {
  return (
    <div
      className="snippet-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="snippet-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Manage snippets"
      >
        <header className="snippet-dialog-header">
          <div>
            <h3>Manage snippets</h3>
            <p>Create editable copies, rename snippets, or reset built-ins.</p>
          </div>
          <Button type="button" size="icon-xs" variant="ghost" onClick={onClose}>
            <X size={15} />
          </Button>
        </header>
        <SnippetManager {...props} />
      </section>
    </div>
  );
}

function SnippetManager({
  draftSettings,
  selectedSnippet,
  canEditSelected,
  onSelectSnippet,
  onAddSnippetCopy,
  onResetBuiltIns,
  onUpdateSelectedSnippet,
  onDeleteSnippet,
  onSaveSnippetSettings,
}: SnippetManagerProps) {
  return (
    <section className="snippet-manager">
      <div className="prompt-section-head">
        <h3>Snippets</h3>
        <div className="prompt-template-actions">
          <Button type="button" size="sm" variant="outline" onClick={onAddSnippetCopy}>
            <CopyPlus size={14} />
            Create editable copy
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onResetBuiltIns}>
            <RotateCcw size={14} />
            Reset built-ins
          </Button>
        </div>
      </div>
      <Select
        value={draftSettings.selectedSnippetId ?? DEFAULT_SNIPPET_ID}
        onValueChange={onSelectSnippet}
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
            onClick={onDeleteSnippet}
          >
            <Trash2 size={14} />
            Delete custom
          </Button>
        </div>
        <Input
          value={selectedSnippet?.name ?? ""}
          disabled={!canEditSelected}
          onChange={(event) => onUpdateSelectedSnippet({ name: event.target.value })}
        />
        <Textarea
          className="snippet-body-textarea"
          value={selectedSnippet?.body ?? ""}
          disabled={!canEditSelected}
          onChange={(event) => onUpdateSelectedSnippet({ body: event.target.value })}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        className="snippet-save-button"
        onClick={onSaveSnippetSettings}
      >
        Save snippets
      </Button>
    </section>
  );
}

function PromptPreview({ preview }: { preview: string }) {
  return (
    <section className="prompt-preview-section">
      <div className="prompt-section-head">
        <h3>Final prompt preview</h3>
        <span>First 100 KB</span>
      </div>
      <pre className="prompt-preview-box">{preview}</pre>
    </section>
  );
}

type PromptComposerFooterProps = {
  draftSettings: DesktopSettings;
  draftPrompt: string;
  selectedCount: number;
  isBusy: boolean;
  onClose: () => void;
  onSaveSnippetSettings: (settings?: DesktopSettings) => void;
  onPreview: (settings: DesktopSettings, promptDraft: string) => void;
  onCopyPrompt: (promptDraft: string) => void;
};

function PromptComposerFooter({
  draftSettings,
  draftPrompt,
  selectedCount,
  isBusy,
  onClose,
  onSaveSnippetSettings,
  onPreview,
  onCopyPrompt,
}: PromptComposerFooterProps) {
  const disabled = selectedCount === 0 || isBusy;
  return (
    <SheetFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          onSaveSnippetSettings();
          onPreview(normalizeSettings(draftSettings), draftPrompt);
        }}
      >
        <Eye size={14} />
        Preview final prompt
      </Button>
      <Button
        type="button"
        className="primary-action"
        disabled={disabled}
        onClick={() => {
          onSaveSnippetSettings();
          onCopyPrompt(draftPrompt);
        }}
      >
        <Clipboard size={14} />
        Copy Prompt
      </Button>
    </SheetFooter>
  );
}
