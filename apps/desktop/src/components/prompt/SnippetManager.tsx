import { Trash2 } from "lucide-react";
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
  onSelectSnippet: (selectedSnippetId: string) => void;
  onAddSnippet: () => void;
  onUpdateSelectedSnippet: (patch: Partial<PromptSnippet>) => void;
  onDeleteSnippet: () => void;
};

export function SnippetManager({
  draftSettings,
  selectedSnippet,
  onSelectSnippet,
  onAddSnippet,
  onUpdateSelectedSnippet,
  onDeleteSnippet,
}: SnippetManagerProps) {
  const canDelete = draftSettings.promptSnippets.length > 1;

  return (
    <section className="snippet-manager">
      <div className="prompt-section-head">
        <h3>Snippets</h3>
        <div className="prompt-snippet-actions">
          <Button type="button" size="sm" variant="outline" onClick={onAddSnippet}>
            New
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!canDelete}
            onClick={onDeleteSnippet}
            title={canDelete ? "Delete selected snippet" : "Keep at least one snippet"}
          >
            <Trash2 size={14} />
            Delete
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
                {snippet.name || "Untitled"}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <div className="snippet-editor">
        <Input
          className="snippet-name-input"
          value={selectedSnippet?.name ?? ""}
          onChange={(event) => onUpdateSelectedSnippet({ name: event.target.value })}
        />
        <Textarea
          className="snippet-body-textarea"
          value={selectedSnippet?.body ?? ""}
          onChange={(event) => onUpdateSelectedSnippet({ body: event.target.value })}
        />
      </div>
    </section>
  );
}
