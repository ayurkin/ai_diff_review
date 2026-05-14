import { WandSparkles } from "lucide-react";
import type { RefObject } from "react";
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
import { Textarea } from "@/components/ui/textarea";

type PromptEditorProps = {
  promptSnippets: PromptSnippet[];
  draftPrompt: string;
  selectedCount: number;
  selectedTokenLabel: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onInsertSnippet: (snippet: PromptSnippet) => void;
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
  onPromptChange,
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
    </section>
  );
}
