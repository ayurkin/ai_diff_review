import { ChevronDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { CommitInfo, RefInfo } from "@/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

type EndpointFieldProps = {
  label: string;
  branch: string;
  commit: string;
  refs: RefInfo[];
  commits: CommitInfo[];
  hasMoreCommits: boolean;
  isLoadingMoreCommits: boolean;
  disabled: boolean;
  onBranchChange: (value: string) => void;
  onCommitChange: (value: string) => void;
  onLoadMoreCommits: () => void;
};

export function EndpointField({
  label,
  branch,
  commit,
  refs,
  commits,
  hasMoreCommits,
  isLoadingMoreCommits,
  disabled,
  onBranchChange,
  onCommitChange,
  onLoadMoreCommits,
}: EndpointFieldProps) {
  return (
    <div className="endpoint-field">
      <span className="endpoint-label">{label}</span>
      <BranchField value={branch} refs={refs} disabled={disabled} onChange={onBranchChange} />
      <CommitField
        value={commit}
        commits={commits}
        disabled={disabled || !branch}
        hasMore={hasMoreCommits}
        isLoadingMore={isLoadingMoreCommits}
        onChange={onCommitChange}
        onLoadMore={onLoadMoreCommits}
      />
    </div>
  );
}

function BranchField({
  value,
  refs,
  disabled,
  onChange,
}: {
  value: string;
  refs: RefInfo[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const sortedRefs = useMemo(() => [...refs].sort(compareRefsByFreshness), [refs]);
  const filteredRefs = useMemo(
    () =>
      sortedRefs.filter((ref) => {
        if (!normalizedQuery) {
          return true;
        }
        return [ref.name, ref.subject, ref.author, ref.target]
          .filter(Boolean)
          .some((field) => field?.toLowerCase().includes(normalizedQuery));
      }),
    [normalizedQuery, sortedRefs],
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="branch-trigger" disabled={disabled}>
          <span className="trigger-main">{value || "Select branch"}</span>
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="branch-select-content">
        <div className="dropdown-search">
          <Search size={13} />
          <Input
            value={query}
            placeholder="Search branches"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
        <BranchGroup label="Branches" refs={filteredRefs} value={value} onChange={onChange} />
        {filteredRefs.length === 0 ? (
          <div className="dropdown-empty">No branches found</div>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BranchGroup({
  label,
  refs,
  value,
  onChange,
}: {
  label: string;
  refs: RefInfo[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (refs.length === 0) {
    return null;
  }
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {refs.map((ref) => (
        <DropdownMenuItem
          className="branch-select-item"
          key={ref.fullName}
          onSelect={() => onChange(ref.name)}
        >
          <span className="branch-item">
            <span className="branch-main">
              {ref.name}
              {ref.name === value ? <span className="selected-marker">selected</span> : null}
            </span>
            <span className="branch-meta">
              {shortSha(ref.target)} · {ref.author ?? "Unknown"} ·{" "}
              {formatCommitDate(ref.lastCommitTimestamp)} · {ref.subject ?? "No subject"}
            </span>
          </span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}

function CommitField({
  value,
  commits,
  disabled,
  hasMore,
  isLoadingMore,
  onChange,
  onLoadMore,
}: {
  value: string;
  commits: CommitInfo[];
  disabled: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onChange: (value: string) => void;
  onLoadMore: () => void;
}) {
  const [query, setQuery] = useState("");
  const selectedCommit = commits.find((commit) => commit.sha === value);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredCommits = useMemo(
    () =>
      commits.filter((commit) => {
        if (!normalizedQuery) {
          return true;
        }
        return [commit.sha, commit.shortSha, commit.subject, commit.author].some((field) =>
          field.toLowerCase().includes(normalizedQuery),
        );
      }),
    [commits, normalizedQuery],
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="commit-trigger" disabled={disabled}>
          <span className="trigger-main">
            {selectedCommit
              ? `${selectedCommit.shortSha} ${selectedCommit.subject}`
              : value
                ? shortSha(value)
                : "Latest commit"}
          </span>
          <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="commit-select-content">
        <div className="dropdown-search">
          <Search size={13} />
          <Input
            value={query}
            placeholder="Search SHA, subject, author"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
        </div>
        <DropdownMenuGroup>
          <DropdownMenuItem className="commit-select-item" onSelect={() => onChange("tip")}>
            <span className="commit-item">
              <span className="commit-main">
                Latest
                {!value ? <span className="selected-marker">selected</span> : null}
              </span>
              <span className="commit-meta">Use current tip of selected branch</span>
            </span>
          </DropdownMenuItem>
          {filteredCommits.map((commit) => (
            <DropdownMenuItem
              className="commit-select-item"
              key={commit.sha}
              onSelect={() => onChange(commit.sha)}
            >
              <span className="commit-item">
                <span className="commit-main">
                  <span className="commit-sha">{commit.shortSha}</span>
                  <span className="commit-subject">{commit.subject}</span>
                  {commit.sha === value ? <span className="selected-marker">selected</span> : null}
                </span>
                <span className="commit-meta">
                  {commit.author} · {formatCommitDate(commit.timestamp)}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
          {filteredCommits.length === 0 ? (
            <div className="dropdown-empty">No commits found in loaded history</div>
          ) : null}
          {hasMore ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="load-more-commits"
                disabled={isLoadingMore}
                onSelect={(event) => {
                  event.preventDefault();
                  onLoadMore();
                }}
              >
                {isLoadingMore ? "Loading..." : "Load more commits"}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function shortSha(value: string | undefined) {
  return (value || "").slice(0, 10);
}

function compareRefsByFreshness(left: RefInfo, right: RefInfo) {
  const leftTimestamp = left.lastCommitTimestamp ?? Number.NEGATIVE_INFINITY;
  const rightTimestamp = right.lastCommitTimestamp ?? Number.NEGATIVE_INFINITY;
  if (leftTimestamp !== rightTimestamp) {
    return rightTimestamp - leftTimestamp;
  }
  if (left.kind !== right.kind) {
    return left.kind === "local" ? -1 : 1;
  }
  return left.name.localeCompare(right.name);
}

function formatCommitDate(value: number | undefined) {
  if (!value) {
    return "unknown date";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value * 1000));
}
