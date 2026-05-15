import { Check, ChevronDown, PencilLine, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DesktopSettings, PromptSnippet } from "@/lib/settings";
import { DEFAULT_SNIPPET_ID } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";

type SnippetManagerProps = {
  draftSettings: DesktopSettings;
  selectedSnippet: PromptSnippet | undefined;
  onSelectSnippet: (selectedSnippetId: string) => void;
  onAddSnippet: () => void;
  onUpdateSnippet: (snippetId: string, patch: Partial<PromptSnippet>) => void;
  onUpdateSelectedSnippet: (patch: Partial<PromptSnippet>) => void;
  onDeleteSnippet: () => void;
};

type SnippetPickerProps = {
  snippets: PromptSnippet[];
  selectedSnippet: PromptSnippet | undefined;
  selectedSnippetId: string;
  onSelectSnippet: (selectedSnippetId: string) => void;
  onUpdateSnippet: (snippetId: string, patch: Partial<PromptSnippet>) => void;
  onBeforeChange: () => void;
};

type DeleteConfirmProps = {
  snippet: PromptSnippet | undefined;
  onCancel: () => void;
  onConfirm: () => void;
};

export function SnippetManager({
  draftSettings,
  selectedSnippet,
  onSelectSnippet,
  onAddSnippet,
  onUpdateSnippet,
  onUpdateSelectedSnippet,
  onDeleteSnippet,
}: SnippetManagerProps) {
  const canDelete = draftSettings.promptSnippets.length > 1;
  const selectedSnippetId = draftSettings.selectedSnippetId ?? DEFAULT_SNIPPET_ID;
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [bodyDraft, setBodyDraft] = useState(selectedSnippet?.body ?? "");
  const updateSnippetRef = useRef(onUpdateSnippet);
  const bodyStateRef = useRef({
    id: selectedSnippet?.id ?? "",
    draft: selectedSnippet?.body ?? "",
    saved: selectedSnippet?.body ?? "",
  });

  useEffect(() => {
    updateSnippetRef.current = onUpdateSnippet;
  }, [onUpdateSnippet]);

  useEffect(() => {
    setConfirmingDelete(false);
    setBodyDraft(selectedSnippet?.body ?? "");
  }, [selectedSnippet?.id, selectedSnippet?.body]);

  useEffect(() => {
    bodyStateRef.current = {
      id: selectedSnippet?.id ?? "",
      draft: bodyDraft,
      saved: selectedSnippet?.body ?? "",
    };
  }, [bodyDraft, selectedSnippet?.body, selectedSnippet?.id]);

  useEffect(() => {
    if (!selectedSnippet || bodyDraft === selectedSnippet.body) {
      return;
    }
    const timeout = window.setTimeout(() => {
      onUpdateSelectedSnippet({ body: bodyDraft });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [bodyDraft, onUpdateSelectedSnippet, selectedSnippet]);

  useEffect(
    () => () => {
      const state = bodyStateRef.current;
      if (state.id && state.draft !== state.saved) {
        updateSnippetRef.current(state.id, { body: state.draft });
      }
    },
    [],
  );

  function flushBodyDraft() {
    if (selectedSnippet && bodyDraft !== selectedSnippet.body) {
      onUpdateSelectedSnippet({ body: bodyDraft });
    }
  }

  function confirmDelete() {
    if (!canDelete) {
      return;
    }
    flushBodyDraft();
    onDeleteSnippet();
    setConfirmingDelete(false);
  }

  return (
    <section className="snippet-manager">
      <div className="prompt-section-head">
        <h3>Snippets</h3>
        <div className="prompt-snippet-actions">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              flushBodyDraft();
              onAddSnippet();
            }}
          >
            New
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!canDelete}
            onClick={() => setConfirmingDelete(true)}
            title={canDelete ? "Delete selected snippet" : "Keep at least one snippet"}
          >
            <Trash2 size={14} />
            Delete
          </Button>
        </div>
      </div>

      <SnippetPicker
        snippets={draftSettings.promptSnippets}
        selectedSnippet={selectedSnippet}
        selectedSnippetId={selectedSnippetId}
        onSelectSnippet={onSelectSnippet}
        onUpdateSnippet={onUpdateSnippet}
        onBeforeChange={flushBodyDraft}
      />

      {confirmingDelete ? (
        <DeleteConfirm
          snippet={selectedSnippet}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={confirmDelete}
        />
      ) : null}

      <div className="snippet-editor">
        <Textarea
          className="snippet-body-textarea"
          value={bodyDraft}
          onBlur={flushBodyDraft}
          onKeyDown={(event) => event.stopPropagation()}
          onChange={(event) => setBodyDraft(event.target.value)}
        />
      </div>
    </section>
  );
}

function SnippetPicker({
  snippets,
  selectedSnippet,
  selectedSnippetId,
  onSelectSnippet,
  onUpdateSnippet,
  onBeforeChange,
}: SnippetPickerProps) {
  const [open, setOpen] = useState(false);
  const [renamingSnippetId, setRenamingSnippetId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  function beginRename(snippet: PromptSnippet) {
    onBeforeChange();
    onSelectSnippet(snippet.id);
    setRenamingSnippetId(snippet.id);
    setRenameValue(displaySnippetName(snippet));
    setOpen(true);
  }

  function commitRename() {
    if (!renamingSnippetId) {
      return;
    }
    onUpdateSnippet(renamingSnippetId, { name: renameValue.trim() || "Untitled" });
    setRenamingSnippetId(null);
    setRenameValue("");
  }

  function cancelRename() {
    setRenamingSnippetId(null);
    setRenameValue("");
  }

  function selectSnippet(snippet: PromptSnippet) {
    onBeforeChange();
    onSelectSnippet(snippet.id);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          cancelRename();
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="snippet-picker-trigger"
          aria-label="Select snippet"
        >
          <span>{displaySnippetName(selectedSnippet)}</span>
          <ChevronDown size={16} />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="snippet-picker-popover"
        data-prompt-surface="true"
      >
        <div className="snippet-picker-list">
          {snippets.map((snippet) => (
            <SnippetPickerItem
              key={snippet.id}
              snippet={snippet}
              selected={selectedSnippetId === snippet.id}
              renaming={renamingSnippetId === snippet.id}
              renameValue={renameValue}
              onRenameValueChange={setRenameValue}
              onSelect={() => selectSnippet(snippet)}
              onBeginRename={() => beginRename(snippet)}
              onCommitRename={commitRename}
              onCancelRename={cancelRename}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SnippetPickerItem({
  snippet,
  selected,
  renaming,
  renameValue,
  onRenameValueChange,
  onSelect,
  onBeginRename,
  onCommitRename,
  onCancelRename,
}: {
  snippet: PromptSnippet;
  selected: boolean;
  renaming: boolean;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  onSelect: () => void;
  onBeginRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
}) {
  if (renaming) {
    return (
      <Input
        autoFocus
        className="snippet-picker-rename"
        value={renameValue}
        aria-label="Rename snippet"
        onBlur={onCommitRename}
        onChange={(event) => onRenameValueChange(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            onCommitRename();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancelRename();
          }
        }}
      />
    );
  }

  return (
    <div className="snippet-picker-row">
      <button
        type="button"
        className="snippet-picker-item"
        data-selected={selected ? "true" : undefined}
        onClick={onSelect}
        onDoubleClick={(event) => {
          event.preventDefault();
          onBeginRename();
        }}
      >
        <span>{displaySnippetName(snippet)}</span>
        {selected ? <Check size={13} /> : null}
      </button>
      <button
        type="button"
        className="snippet-picker-edit"
        aria-label={`Rename ${displaySnippetName(snippet)}`}
        onClick={(event) => {
          event.preventDefault();
          onBeginRename();
        }}
      >
        <PencilLine size={13} />
      </button>
    </div>
  );
}

function DeleteConfirm({ snippet, onCancel, onConfirm }: DeleteConfirmProps) {
  return (
    <div className="snippet-delete-confirm">
      <span>Delete "{displaySnippetName(snippet)}"?</span>
      <Button type="button" size="sm" variant="outline" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="button" size="sm" variant="destructive" onClick={onConfirm}>
        Delete
      </Button>
    </div>
  );
}

function displaySnippetName(snippet: PromptSnippet | undefined) {
  return snippet?.name?.trim() || "Untitled";
}
