import { WandSparkles } from "lucide-react";
import { useState, type RefObject } from "react";
import type { PromptSnippet } from "@/lib/settings";
import { MAX_INSTRUCTION_CHARS } from "@/lib/settings";
import { defaultSnippetName } from "@/components/prompt/usePromptComposerDraft";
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
import { Textarea } from "@/components/ui/textarea";

type PromptEditorProps = {
  promptSnippets: PromptSnippet[];
  draftPrompt: string;
  selectedCount: number;
  selectedTokenLabel: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onInsertSnippet: (snippet: PromptSnippet) => void;
  onSaveAsSnippet: (name: string) => void;
  onPromptChange: (value: string) => void;
  onError: (message: string) => void;
};

export function PromptEditor({
  promptSnippets,
  draftPrompt,
  selectedCount,
  selectedTokenLabel,
  textareaRef,
  onInsertSnippet,
  onSaveAsSnippet,
  onPromptChange,
  onError,
}: PromptEditorProps) {
  const [savingSnippet, setSavingSnippet] = useState(false);
  const [snippetName, setSnippetName] = useState("");

  function startSaveAsSnippet() {
    setSnippetName(defaultSnippetName());
    setSavingSnippet(true);
  }

  function confirmSaveAsSnippet() {
    onSaveAsSnippet(snippetName);
    setSavingSnippet(false);
  }

  return (
    <section className="prompt-editor-section">
      <div className="prompt-editor-toolbar">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <WandSparkles size={14} />
              Insert snippet
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="snippet-menu"
            data-prompt-surface="true"
          >
            <DropdownMenuLabel>Snippets</DropdownMenuLabel>
            <DropdownMenuGroup>
              {promptSnippets.map((snippet) => (
                <DropdownMenuItem key={snippet.id} onSelect={() => onInsertSnippet(snippet)}>
                  {snippet.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {savingSnippet ? (
          <div className="save-snippet-inline">
            <Input
              className="save-snippet-name"
              value={snippetName}
              aria-label="Snippet name"
              onChange={(event) => setSnippetName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  confirmSaveAsSnippet();
                } else if (event.key === "Escape") {
                  setSavingSnippet(false);
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={confirmSaveAsSnippet}>
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSavingSnippet(false)}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={startSaveAsSnippet}>
            Save as snippet
          </Button>
        )}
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
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => onPromptChange(event.target.value)}
      />
    </section>
  );
}
