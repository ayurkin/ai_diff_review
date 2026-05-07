export type DiffLineKind = "context" | "add" | "delete" | "meta";

export type DiffRow =
  | {
      kind: "hunk";
      key: string;
      header: string;
      index: number;
    }
  | {
      kind: "line";
      key: string;
      change: DiffLineKind;
      oldLine?: number;
      newLine?: number;
      content: string;
    };

export function parseUnifiedDiff(patch: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldLine = 0;
  let newLine = 0;
  let hunkIndex = 0;

  patch.split("\n").forEach((line, index) => {
    if (line.startsWith("@@")) {
      const parsed = parseHunkHeader(line);
      oldLine = parsed.oldStart;
      newLine = parsed.newStart;
      rows.push({
        kind: "hunk",
        key: `hunk:${hunkIndex}:${index}`,
        header: line,
        index: hunkIndex,
      });
      hunkIndex += 1;
      return;
    }

    if (
      line.startsWith("diff --git") ||
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ")
    ) {
      return;
    }

    if (line.startsWith("+")) {
      rows.push({
        kind: "line",
        key: `line:${index}`,
        change: "add",
        newLine,
        content: line.slice(1),
      });
      newLine += 1;
      return;
    }

    if (line.startsWith("-")) {
      rows.push({
        kind: "line",
        key: `line:${index}`,
        change: "delete",
        oldLine,
        content: line.slice(1),
      });
      oldLine += 1;
      return;
    }

    if (line.startsWith(" ")) {
      rows.push({
        kind: "line",
        key: `line:${index}`,
        change: "context",
        oldLine,
        newLine,
        content: line.slice(1),
      });
      oldLine += 1;
      newLine += 1;
      return;
    }

    if (line.trim()) {
      rows.push({
        kind: "line",
        key: `line:${index}`,
        change: "meta",
        content: line,
      });
    }
  });

  return rows;
}

function parseHunkHeader(header: string) {
  const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(header);
  return {
    oldStart: match ? Number(match[1]) : 0,
    newStart: match ? Number(match[2]) : 0,
  };
}
