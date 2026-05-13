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
  onCopyPrompt: (promptDraft: string, settings?: DesktopSettings) => void;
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
    onCopyPrompt(draft.draftPrompt, draft.saveSettings());
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="prompt-composer-sheet">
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
          <TabsList variant="line" className="prompt-tabs-list">
            <TabsTrigger value="compose">Compose</TabsTrigger>
            <TabsTrigger value="snippets">Snippets</TabsTrigger>
          </TabsList>
          <ScrollArea className="prompt-composer-scroll">
            <TabsContent value="compose" className="prompt-tab-content">
              <PromptEditor
                changedFilesContent={draft.draftSettings.changedFilesContent}
                promptSnippets={draft.draftSettings.promptSnippets}
                draftPrompt={draft.draftPrompt}
                selectedCount={selectedCount}
                selectedTokenLabel={selectedTokenLabel}
                textareaRef={draft.textareaRef}
                onChangedFilesContentChange={(changedFilesContent) =>
                  draft.updateDraftSettings({ changedFilesContent })
                }
                onInsertSnippet={draft.insertSnippet}
                onPromptChange={draft.updatePrompt}
                onManageSnippets={() => draft.setActiveTab("snippets")}
                onError={onError}
              />
            </TabsContent>
            <TabsContent value="snippets" className="prompt-tab-content">
              <SnippetManager
                draftSettings={draft.draftSettings}
                selectedSnippet={draft.selectedSnippet}
                canEditSelected={draft.canEditSelected}
                onSelectSnippet={(selectedSnippetId) =>
                  draft.setDraftSettings({ ...draft.draftSettings, selectedSnippetId })
                }
                onAddSnippet={draft.addSnippet}
                onDuplicateSnippet={draft.duplicateSnippet}
                onResetBuiltIns={draft.resetBuiltIns}
                onUpdateSelectedSnippet={draft.updateSelectedSnippet}
                onDeleteSnippet={draft.deleteSnippet}
                onSaveSnippetSettings={() => draft.saveSettings()}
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
