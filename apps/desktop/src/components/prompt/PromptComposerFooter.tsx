import { Clipboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetFooter } from "@/components/ui/sheet";

type PromptComposerFooterProps = {
  selectedCount: number;
  isBusy: boolean;
  onClose: () => void;
  onCopyPrompt: () => void;
};

export function PromptComposerFooter({
  selectedCount,
  isBusy,
  onClose,
  onCopyPrompt,
}: PromptComposerFooterProps) {
  const disabled = selectedCount === 0 || isBusy;
  return (
    <SheetFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        Close
      </Button>
      <Button type="button" className="primary-action" disabled={disabled} onClick={onCopyPrompt}>
        <Clipboard size={14} />
        Copy Prompt
      </Button>
    </SheetFooter>
  );
}
