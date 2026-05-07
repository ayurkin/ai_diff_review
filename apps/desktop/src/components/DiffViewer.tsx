import { ChevronDown, Columns2, FileWarning, Rows3 } from "lucide-react";
import { useMemo, useRef, useState, type MutableRefObject } from "react";
import type { FileDiff, FileId } from "@/api";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseUnifiedDiff, type DiffRow } from "@/lib/diffParser";

type DiffViewerProps = {
  diff: FileDiff | null;
  selected: boolean;
  onToggleSelected: (id: FileId) => void;
};

export function DiffViewer({ diff, selected, onToggleSelected }: DiffViewerProps) {
  const [viewMode, setViewMode] = useState<"unified" | "split">("unified");
  const rows = useMemo(() => parseUnifiedDiff(diff?.patch ?? ""), [diff?.patch]);
  const hunkRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hunkRows = rows.filter((row) => row.kind === "hunk");

  if (!diff) {
    return (
      <div className="empty-detail">
        <FileWarning size={22} />
        <span>Open a changed file to inspect the review diff.</span>
      </div>
    );
  }

  const additions = diff.file.additions ?? 0;
  const deletions = diff.file.deletions ?? 0;
  const hasFallback = diff.file.isBinary || diff.isTooLarge || rows.length === 0;

  return (
    <section className="diff-shell">
      <header className="diff-header">
        <div className="diff-title">
          <Checkbox
            checked={selected}
            aria-label={`Select ${diff.file.path}`}
            onCheckedChange={() => onToggleSelected(diff.file.id)}
          />
          <div>
            <h1>{diff.file.path}</h1>
            {diff.file.oldPath ? <p>{diff.file.oldPath}</p> : null}
          </div>
        </div>
        <div className="diff-meta">
          <Badge variant="outline">{diff.file.statusLabel}</Badge>
          <Badge className="diff-add" variant="secondary">
            +{additions}
          </Badge>
          <Badge className="diff-del" variant="secondary">
            -{deletions}
          </Badge>
          <Badge variant="outline">{diff.file.tokenLabel} tok</Badge>
          <ToggleGroup
            type="single"
            value={viewMode}
            onValueChange={(value) => {
              if (value) {
                setViewMode(value as "unified" | "split");
              }
            }}
          >
            <ToggleGroupItem value="unified" aria-label="Unified diff">
              <Rows3 size={14} />
            </ToggleGroupItem>
            <ToggleGroupItem value="split" aria-label="Side-by-side diff">
              <Columns2 size={14} />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </header>

      <div className="hunk-toolbar">
        <span>{hunkRows.length.toLocaleString()} hunks</span>
        <div>
          {hunkRows.slice(0, 8).map((row) => (
            <Button
              key={row.key}
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => hunkRefs.current[row.index]?.scrollIntoView({ block: "start" })}
            >
              <ChevronDown size={12} />
              {row.index + 1}
            </Button>
          ))}
        </div>
      </div>

      {hasFallback ? (
        <div className="diff-fallback">
          <FileWarning size={22} />
          <span>
            {diff.file.isBinary
              ? "Binary file. Text diff is unavailable."
              : diff.isTooLarge
                ? "Large file. Content preview is skipped."
                : "No textual changes in this file."}
          </span>
        </div>
      ) : viewMode === "split" ? (
        <SplitDiff rows={rows} hunkRefs={hunkRefs} />
      ) : (
        <UnifiedDiff rows={rows} hunkRefs={hunkRefs} />
      )}
    </section>
  );
}

type DiffTableProps = {
  rows: DiffRow[];
  hunkRefs: MutableRefObject<Array<HTMLDivElement | null>>;
};

function UnifiedDiff({ rows, hunkRefs }: DiffTableProps) {
  return (
    <div className="diff-table unified-diff">
      {rows.map((row) => {
        if (row.kind === "hunk") {
          return (
            <div
              className="diff-hunk"
              key={row.key}
              ref={(node) => {
                hunkRefs.current[row.index] = node;
              }}
            >
              {row.header}
            </div>
          );
        }
        return (
          <div className={`diff-line ${row.change}`} key={row.key}>
            <span className="line-number">{row.oldLine ?? ""}</span>
            <span className="line-number">{row.newLine ?? ""}</span>
            <span className="line-prefix">{prefixFor(row.change)}</span>
            <code>{row.content}</code>
          </div>
        );
      })}
    </div>
  );
}

function SplitDiff({ rows, hunkRefs }: DiffTableProps) {
  return (
    <div className="diff-table split-diff">
      {rows.map((row) => {
        if (row.kind === "hunk") {
          return (
            <div
              className="diff-hunk split"
              key={row.key}
              ref={(node) => {
                hunkRefs.current[row.index] = node;
              }}
            >
              {row.header}
            </div>
          );
        }
        return (
          <div className={`split-line ${row.change}`} key={row.key}>
            <span className="line-number">{row.oldLine ?? ""}</span>
            <code className={row.change === "delete" || row.change === "context" ? "" : "empty"}>
              {row.change === "add" ? "" : row.content}
            </code>
            <span className="line-number">{row.newLine ?? ""}</span>
            <code className={row.change === "add" || row.change === "context" ? "" : "empty"}>
              {row.change === "delete" ? "" : row.content}
            </code>
          </div>
        );
      })}
    </div>
  );
}

function prefixFor(change: string) {
  if (change === "add") {
    return "+";
  }
  if (change === "delete") {
    return "-";
  }
  return "";
}
