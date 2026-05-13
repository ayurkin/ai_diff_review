import { WandSparkles } from "lucide-react";
import type { RefObject } from "react";
import type { ChangedFilesContentMode } from "@/api";
import type { PromptSnippet } from "@/lib/settings";
import { MAX_INSTRUCTION_CHARS } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type PromptEditorProps = {
  changedFilesContent: ChangedFilesContentMode;
  promptSnippets: PromptSnippet[];
  draftPrompt: string;
  selectedCount: number;
  selectedTokenLabel: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChangedFilesContentChange: (value: ChangedFilesContentMode) => void;
  onInsertSnippet: (snippet: PromptSnippet) => void;
  onPromptChange: (value: string) => void;
  onManageSnippets: () => void;
  onError: (message: string) => void;
};

export function PromptEditor({
  changedFilesContent,
  promptSnippets,
  draftPrompt,
  selectedCount,
  selectedTokenLabel,
  textareaRef,
  onChangedFilesContentChange,
  onInsertSnippet,
  onPromptChange,
  onManageSnippets,
  onError,
}: PromptEditorProps) {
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
          <DropdownMenuContent align="start" className="snippet-menu">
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
        <Button type="button" variant="ghost" size="sm" onClick={onManageSnippets}>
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
      <label className="prompt-option-row">
        <span>Changed files content</span>
        <Select
          value={changedFilesContent}
          onValueChange={(value) => onChangedFilesContentChange(value as ChangedFilesContentMode)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="patchOnly">Patch only</SelectItem>
            <SelectItem value="patchAndResult">Patch + resulting file content</SelectItem>
          </SelectContent>
        </Select>
      </label>
    </section>
  );
}
