import type { MouseEvent } from "react";
import { useEffect } from "react";
import type { DesktopSettings } from "@/lib/settings";
import { PromptComposerFooter } from "@/components/prompt/PromptComposerFooter";
import { PromptEditor } from "@/components/prompt/PromptEditor";
import { SnippetManager } from "@/components/prompt/SnippetManager";
import {
  usePromptComposerDraft,
  type ComposerTab,
} from "@/components/prompt/usePromptComposerDraft";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type PromptComposerSheetProps = {
  open: boolean;
  settings: DesktopSettings;
  promptDraft: string;
  selectedCount: number;
  selectedTokenLabel: string;
  isBusy: boolean;
  onOpenChange: (open: boolean) => void;
  onPromptDraftChange: (value: string) => void;
  onSaveSettings: (settings: DesktopSettings) => void;
  onCopyPrompt: (promptDraft: string) => void;
  onError: (message: string) => void;
};

export function PromptComposerSheet({
  open,
  settings,
  promptDraft,
  selectedCount,
  selectedTokenLabel,
  isBusy,
  onOpenChange,
  onPromptDraftChange,
  onSaveSettings,
  onCopyPrompt,
  onError,
}: PromptComposerSheetProps) {
  const draft = usePromptComposerDraft({
    open,
    settings,
    promptDraft,
    onPromptDraftChange,
    onSaveSettings,
  });

  function copyPrompt() {
    draft.saveSettings();
    onCopyPrompt(draft.draftPrompt);
  }

  function suppressNativeContextMenu(event: MouseEvent) {
    event.preventDefault();
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    function suppressPromptSurfaceContextMenu(event: globalThis.MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      if (target.closest('[data-prompt-surface="true"]')) {
        event.preventDefault();
      }
    }

    window.addEventListener("contextmenu", suppressPromptSurfaceContextMenu, true);
    return () => {
      window.removeEventListener("contextmenu", suppressPromptSurfaceContextMenu, true);
    };
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="prompt-composer-sheet"
        data-prompt-surface="true"
        onContextMenu={suppressNativeContextMenu}
      >
        <SheetHeader>
          <SheetTitle>Prompt</SheetTitle>
          <SheetDescription>
            Write instructions, manage snippets, then copy the selected context.
          </SheetDescription>
        </SheetHeader>

        <Tabs
          value={draft.activeTab}
          onValueChange={(value) => draft.setActiveTab(value as ComposerTab)}
          className="prompt-composer-tabs"
        >
          <TabsList className="prompt-tabs-list">
            <TabsTrigger value="compose">Compose</TabsTrigger>
            <TabsTrigger value="snippets">Snippets</TabsTrigger>
          </TabsList>
          <ScrollArea className="prompt-composer-scroll">
            <TabsContent value="compose" className="prompt-tab-content">
              <PromptEditor
                promptSnippets={draft.draftSettings.promptSnippets}
                draftPrompt={draft.draftPrompt}
                selectedCount={selectedCount}
                selectedTokenLabel={selectedTokenLabel}
                textareaRef={draft.textareaRef}
                onInsertSnippet={draft.insertSnippet}
                onSaveAsSnippet={draft.savePromptAsSnippet}
                onPromptChange={draft.updatePrompt}
                onError={onError}
              />
            </TabsContent>
            <TabsContent value="snippets" className="prompt-tab-content">
              <SnippetManager
                draftSettings={draft.draftSettings}
                selectedSnippet={draft.selectedSnippet}
                onSelectSnippet={(selectedSnippetId) => draft.updateDraftSettings({ selectedSnippetId })}
                onAddSnippet={draft.addSnippet}
                onUpdateSnippet={draft.updateSnippet}
                onUpdateSelectedSnippet={draft.updateSelectedSnippet}
                onDeleteSnippet={draft.deleteSnippet}
              />
            </TabsContent>
          </ScrollArea>
        </Tabs>

        <PromptComposerFooter
          selectedCount={selectedCount}
          isBusy={isBusy}
          onClose={() => onOpenChange(false)}
          onCopyPrompt={copyPrompt}
        />
      </SheetContent>
    </Sheet>
  );
}
