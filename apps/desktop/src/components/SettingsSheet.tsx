import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { makePattern, normalizeSettings } from "@/lib/settings";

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

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="settings-sheet">
        <SheetHeader>
          <SheetTitle>Filters & Ignore</SheetTitle>
          <SheetDescription className="sr-only">
            Active patterns are applied before files reach the review tree.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="settings-scroll">
          <div className="settings-content">
            <PatternSection
              title="Diff ignores"
              entries={draft.diffIgnorePatterns}
              onChange={(entries) => setDraft({ ...draft, diffIgnorePatterns: entries })}
            />
            <Separator />
            <PatternSection
              title="Project ignores"
              entries={draft.projectIgnorePatterns}
              onChange={(entries) => setDraft({ ...draft, projectIgnorePatterns: entries })}
            />
          </div>
        </ScrollArea>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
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

type PatternSectionProps = {
  title: string;
  entries: PatternEntry[];
  onChange: (entries: PatternEntry[]) => void;
};

function PatternSection({ title, entries, onChange }: PatternSectionProps) {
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
        <h3>{title}</h3>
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
