import { CopyPlus, RotateCcw, Trash2 } from "lucide-react";
import type { DesktopSettings, PromptSnippet } from "@/lib/settings";
import { DEFAULT_SNIPPET_ID } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type SnippetManagerProps = {
  draftSettings: DesktopSettings;
  selectedSnippet: PromptSnippet | undefined;
  canEditSelected: boolean;
  onSelectSnippet: (selectedSnippetId: string) => void;
  onAddSnippet: () => void;
  onDuplicateSnippet: () => void;
  onResetBuiltIns: () => void;
  onUpdateSelectedSnippet: (patch: Partial<PromptSnippet>) => void;
  onDeleteSnippet: () => void;
  onSaveSnippetSettings: () => void;
};

export function SnippetManager({
  draftSettings,
  selectedSnippet,
  canEditSelected,
  onSelectSnippet,
  onAddSnippet,
  onDuplicateSnippet,
  onResetBuiltIns,
  onUpdateSelectedSnippet,
  onDeleteSnippet,
  onSaveSnippetSettings,
}: SnippetManagerProps) {
  return (
    <section className="snippet-manager">
      <div className="prompt-section-head">
        <h3>Snippets</h3>
        <div className="prompt-snippet-actions">
          <Button type="button" size="sm" variant="outline" onClick={onAddSnippet}>
            New
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onDuplicateSnippet}>
            <CopyPlus size={14} />
            Duplicate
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
        <SelectTrigger className="snippet-select-trigger">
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
            Delete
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
