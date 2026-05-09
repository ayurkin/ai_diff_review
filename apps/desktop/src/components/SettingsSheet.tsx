import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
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
import { Separator } from "@/components/ui/separator";
import type { DesktopSettings, PatternEntry } from "@/lib/settings";
import {
  makePattern,
  MAX_EDITOR_FONT_SIZE,
  MAX_UI_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  MIN_UI_FONT_SIZE,
  normalizeSettings,
  resetIgnoreDefaults,
} from "@/lib/settings";

type SettingsSheetProps = {
  open: boolean;
  settings: DesktopSettings;
  onOpenChange: (open: boolean) => void;
  onSave: (settings: DesktopSettings) => void;
};

export function SettingsSheet({
  open,
  settings,
  onOpenChange,
  onSave,
}: SettingsSheetProps) {
  const [draft, setDraft] = useState(settings);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(settings);
    }
    wasOpenRef.current = open;
  }, [open, settings]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="settings-sheet">
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription className="sr-only">
            Active patterns are applied before files reach the review tree.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="settings-scroll">
          <div className="settings-content">
            <section className="settings-group">
              <div className="pattern-section-head">
                <div>
                  <h3>Editor appearance</h3>
                  <p>Applied immediately and saved with desktop settings.</p>
                </div>
              </div>
              <label className="settings-field settings-field-full">
                <span>Theme</span>
                <Select
                  value={draft.theme}
                  onValueChange={(theme) =>
                    setDraft({
                      ...draft,
                      theme: theme === "light" || theme === "system" ? theme : "dark",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="light">Light</SelectItem>
                    <SelectItem value="system">System</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <div className="settings-grid">
                <label className="settings-field">
                  <span>UI font size</span>
                  <Input
                    type="number"
                    min={MIN_UI_FONT_SIZE}
                    max={MAX_UI_FONT_SIZE}
                    value={draft.uiFontSize}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        uiFontSize: numericSetting(
                          event.target.value,
                          draft.uiFontSize,
                          MIN_UI_FONT_SIZE,
                          MAX_UI_FONT_SIZE,
                        ),
                      })
                    }
                  />
                </label>
                <label className="settings-field">
                  <span>Editor font size</span>
                  <Input
                    type="number"
                    min={MIN_EDITOR_FONT_SIZE}
                    max={MAX_EDITOR_FONT_SIZE}
                    value={draft.editorFontSize}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        editorFontSize: numericSetting(
                          event.target.value,
                          draft.editorFontSize,
                          MIN_EDITOR_FONT_SIZE,
                          MAX_EDITOR_FONT_SIZE,
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <label className="settings-check-row">
                <Checkbox
                  checked={draft.mouseWheelEditorZoom}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, mouseWheelEditorZoom: checked === true })
                  }
                />
                <span>Zoom editor with Ctrl/Cmd + mouse wheel</span>
              </label>
            </section>
            <Separator />
            <PatternSection
              title="Changed files ignore"
              description="Patterns excluded from the changed files tree."
              entries={draft.diffIgnorePatterns}
              onChange={(entries) => setDraft({ ...draft, diffIgnorePatterns: entries })}
            />
            <Separator />
            <PatternSection
              title="Project tree ignore"
              description="Patterns hidden from the project context tree."
              entries={draft.projectIgnorePatterns}
              onChange={(entries) => setDraft({ ...draft, projectIgnorePatterns: entries })}
            />
          </div>
        </ScrollArea>

        <SheetFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDraft(resetIgnoreDefaults(draft))}
          >
            <RotateCcw size={14} />
            Reset defaults
          </Button>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            className="primary-action"
            onClick={() => {
              onSave(normalizeSettings(draft));
              onOpenChange(false);
            }}
          >
            Save
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function numericSetting(value: string, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(Math.round(parsed), min), max);
}

type PatternSectionProps = {
  title: string;
  description: string;
  entries: PatternEntry[];
  onChange: (entries: PatternEntry[]) => void;
};

function PatternSection({ title, description, entries, onChange }: PatternSectionProps) {
  const [newPattern, setNewPattern] = useState("");

  function addPattern() {
    const pattern = newPattern.trim();
    if (!pattern) {
      return;
    }
    onChange([...entries, makePattern(pattern)]);
    setNewPattern("");
  }

  return (
    <section className="pattern-section">
      <div className="pattern-section-head">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <span>
          {entries.filter((entry) => entry.enabled).length}/{entries.length} active
        </span>
      </div>
      <div className="pattern-list">
        {entries.map((entry) => (
          <div className="pattern-row" key={entry.id}>
            <Checkbox
              checked={entry.enabled}
              aria-label={`Enable ${entry.pattern}`}
              onCheckedChange={(checked) =>
                onChange(
                  entries.map((candidate) =>
                    candidate.id === entry.id
                      ? { ...candidate, enabled: checked === true }
                      : candidate,
                  ),
                )
              }
            />
            <Input
              className="pattern-input"
              value={entry.pattern}
              onChange={(event) =>
                onChange(
                  entries.map((candidate) =>
                    candidate.id === entry.id
                      ? { ...candidate, pattern: event.target.value }
                      : candidate,
                  ),
                )
              }
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => onChange(entries.filter((candidate) => candidate.id !== entry.id))}
            >
              <Trash2 size={14} />
            </Button>
          </div>
        ))}
      </div>
      <div className="add-pattern">
        <Input
          className="pattern-input"
          value={newPattern}
          placeholder="Add pattern"
          onChange={(event) => setNewPattern(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              addPattern();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={addPattern}>
          <Plus size={14} />
          Add
        </Button>
      </div>
    </section>
  );
}
