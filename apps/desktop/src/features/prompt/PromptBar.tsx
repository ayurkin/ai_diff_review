import { Clipboard, FileDown, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";

type PromptBarProps = {
  changedCount: number | null;
  selectedCount: number;
  selectedTokenLabel: string;
  disabled: boolean;
  isBusy: boolean;
  onOpenPrompt: () => void;
  onSavePrompt: () => void;
  onCopyPrompt: () => void;
};

export function PromptBar({
  changedCount,
  selectedCount,
  selectedTokenLabel,
  disabled,
  isBusy,
  onOpenPrompt,
  onSavePrompt,
  onCopyPrompt,
}: PromptBarProps) {
  const promptActionDisabled = disabled || selectedCount === 0 || isBusy;

  return (
    <footer className="prompt-bar">
      <div className="prompt-bar-summary">
        <span>
          {typeof changedCount === "number"
            ? `${changedCount.toLocaleString()} changed`
            : "No diff loaded"}
        </span>
        <span>{selectedCount.toLocaleString()} selected</span>
        <span>{selectedTokenLabel} tokens</span>
      </div>
      <div className="prompt-bar-actions">
        <Button type="button" variant="outline" onClick={onOpenPrompt}>
          <PencilLine size={14} />
          Prompt
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={promptActionDisabled}
          onClick={onSavePrompt}
        >
          <FileDown size={15} />
          Save Prompt
        </Button>
        <Button
          type="button"
          className="primary-action"
          disabled={promptActionDisabled}
          onClick={onCopyPrompt}
        >
          <Clipboard size={15} />
          Copy Prompt
        </Button>
      </div>
    </footer>
  );
}
