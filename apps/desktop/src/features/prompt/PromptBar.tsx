import { Clipboard, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";

type PromptBarProps = {
  selectedCount: number;
  selectedTokenLabel: string;
  disabled: boolean;
  isBusy: boolean;
  onOpenPrompt: () => void;
  onCopyPrompt: () => void;
};

export function PromptBar({
  selectedCount,
  selectedTokenLabel,
  disabled,
  isBusy,
  onOpenPrompt,
  onCopyPrompt,
}: PromptBarProps) {
  const promptActionDisabled = disabled || selectedCount === 0 || isBusy;

  return (
    <footer className="prompt-bar">
      <div className="prompt-bar-summary">
        <span>
          {selectedCount.toLocaleString()} files selected · ~{selectedTokenLabel} source tokens
        </span>
      </div>
      <div className="prompt-bar-actions">
        <Button type="button" variant="outline" onClick={onOpenPrompt}>
          <PencilLine size={14} />
          Prompt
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
