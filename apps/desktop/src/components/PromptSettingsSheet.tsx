import { CopyPlus, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { DesktopSettings, PromptTemplate } from "@/lib/settings";
import {
  builtInPromptTemplates,
  DEFAULT_TEMPLATE_ID,
  MAX_INSTRUCTION_CHARS,
  normalizeInstruction,
  normalizeSettings,
} from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

type PromptSettingsSheetProps = {
  open: boolean;
  settings: DesktopSettings;
  instruction: string;
  preview: string;
  onOpenChange: (open: boolean) => void;
  onSave: (settings: DesktopSettings, instruction: string) => void;
  onPreview: (settings: DesktopSettings, instruction: string) => void;
  onError: (message: string) => void;
};

export function PromptSettingsSheet({
  open,
  settings,
  instruction,
  preview,
  onOpenChange,
  onSave,
  onPreview,
  onError,
}: PromptSettingsSheetProps) {
  const [draft, setDraft] = useState(settings);
  const [draftInstruction, setDraftInstruction] = useState(instruction);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setDraftInstruction(instruction);
      setShowTemplateEditor(false);
    }
  }, [instruction, open, settings]);

  const selectedTemplate = useMemo(
    () =>
      draft.promptTemplates.find((template) => template.id === draft.selectedTemplateId) ??
      draft.promptTemplates.find((template) => template.id === DEFAULT_TEMPLATE_ID) ??
      draft.promptTemplates[0],
    [draft.promptTemplates, draft.selectedTemplateId],
  );
  const canEditSelected = selectedTemplate && !selectedTemplate.isBuiltIn;

  function updateSelectedTemplate(patch: Partial<PromptTemplate>) {
    if (!selectedTemplate || selectedTemplate.isBuiltIn) {
      return;
    }
    setDraft({
      ...draft,
      promptTemplates: draft.promptTemplates.map((template) =>
        template.id === selectedTemplate.id ? { ...template, ...patch } : template,
      ),
    });
  }

  function addTemplate() {
    const source = selectedTemplate ?? builtInPromptTemplates()[0];
    const id = `template:${Date.now().toString(36)}`;
    const nextTemplate: PromptTemplate = {
      id,
      name: `${source.name} Copy`,
      body: source.body,
      isBuiltIn: false,
    };
    setDraft({
      ...draft,
      selectedTemplateId: id,
      promptTemplates: [...draft.promptTemplates, nextTemplate],
    });
  }

  function deleteTemplate() {
    if (!selectedTemplate || selectedTemplate.isBuiltIn) {
      return;
    }
    setDraft({
      ...draft,
      selectedTemplateId: DEFAULT_TEMPLATE_ID,
      promptTemplates: draft.promptTemplates.filter(
        (template) => template.id !== selectedTemplate.id,
      ),
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="prompt-settings-sheet">
        <SheetHeader>
          <SheetTitle>Prompt settings</SheetTitle>
          <SheetDescription>
            Choose a template and add short review instructions.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="prompt-settings-scroll">
          <div className="prompt-settings-content">
            <section className="prompt-section">
              <div className="prompt-section-head">
                <h3>Template</h3>
                <div className="prompt-template-actions">
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    addTemplate();
                    setShowTemplateEditor(true);
                  }}>
                    <CopyPlus size={14} />
                    Copy template
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!selectedTemplate}
                    onClick={() => setShowTemplateEditor((current) => !current)}
                  >
                    Edit template
                  </Button>
                </div>
              </div>
              <Select
                value={draft.selectedTemplateId ?? DEFAULT_TEMPLATE_ID}
                onValueChange={(selectedTemplateId) =>
                  setDraft({ ...draft, selectedTemplateId })
                }
              >
                <SelectTrigger className="template-select-trigger">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectGroup>
                    {draft.promptTemplates.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        {template.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              {showTemplateEditor ? (
                <div className="template-editor">
                  <div className="prompt-section-head">
                    <h3>Template editor</h3>
                    <div className="prompt-template-actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!canEditSelected}
                        onClick={deleteTemplate}
                      >
                        <Trash2 size={14} />
                        Delete custom
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            selectedTemplateId: DEFAULT_TEMPLATE_ID,
                            promptTemplates: [
                              ...builtInPromptTemplates(),
                              ...draft.promptTemplates.filter((template) => !template.isBuiltIn),
                            ],
                          })
                        }
                      >
                        <RotateCcw size={14} />
                        Reset built-ins
                      </Button>
                    </div>
                  </div>
                  <Input
                    value={selectedTemplate?.name ?? ""}
                    disabled={!canEditSelected}
                    onChange={(event) => updateSelectedTemplate({ name: event.target.value })}
                  />
                  <Textarea
                    className="template-body-textarea"
                    value={selectedTemplate?.body ?? ""}
                    disabled={!canEditSelected}
                    onChange={(event) => updateSelectedTemplate({ body: event.target.value })}
                  />
                </div>
              ) : null}
            </section>

            <section className="prompt-section">
              <div className="prompt-section-head">
                <h3>Additional instructions</h3>
                <span>
                  {draftInstruction.length.toLocaleString()}/
                  {MAX_INSTRUCTION_CHARS.toLocaleString()}
                </span>
              </div>
              <Textarea
                className="instruction-textarea"
                value={draftInstruction}
                maxLength={MAX_INSTRUCTION_CHARS}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (text.length > MAX_INSTRUCTION_CHARS) {
                    event.preventDefault();
                    onError("This field is for short review instructions, not generated prompts.");
                  }
                }}
                onChange={(event) =>
                  setDraftInstruction(normalizeInstruction(event.target.value))
                }
              />
            </section>

            {preview ? (
              <section className="prompt-section">
                <div className="prompt-section-head">
                  <h3>Preview</h3>
                  <span>First 100 KB</span>
                </div>
                <pre className="prompt-preview-box">{preview}</pre>
              </section>
            ) : null}
          </div>
        </ScrollArea>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onPreview(normalizeSettings(draft), draftInstruction)}
          >
            <Eye size={14} />
            Preview prompt
          </Button>
          <Button
            type="button"
            className="primary-action"
            onClick={() => {
              onSave(normalizeSettings(draft), draftInstruction);
              onOpenChange(false);
            }}
          >
            <Plus size={14} />
            Save
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
