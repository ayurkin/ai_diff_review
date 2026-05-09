import { RefreshCw } from "lucide-react";
import type { CommitInfo, DiffMode, DiffSummary, RefInfo } from "@/api";
import { EndpointField, OptionsMenu } from "@/components/CompareControls";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type CompareBarProps = {
  baseBranch: string;
  compareBranch: string;
  baseCommit: string;
  compareCommit: string;
  refs: RefInfo[];
  baseCommits: CommitInfo[];
  compareCommits: CommitInfo[];
  baseCommitNextSkip?: number;
  compareCommitNextSkip?: number;
  loadingMoreCommits: "base" | "compare" | null;
  mode: DiffMode;
  renameDetection: boolean;
  summary: DiffSummary | null;
  disabled: boolean;
  isBusy: boolean;
  onBranchChange: (side: "base" | "compare", value: string) => void;
  onCommitChange: (side: "base" | "compare", value: string) => void;
  onLoadMoreCommits: (side: "base" | "compare") => void;
  onRefresh: () => void;
  onModeChange: (value: string) => void;
  onRenameDetectionChange: (enabled: boolean) => void;
};

export function CompareBar({
  baseBranch,
  compareBranch,
  baseCommit,
  compareCommit,
  refs,
  baseCommits,
  compareCommits,
  baseCommitNextSkip,
  compareCommitNextSkip,
  loadingMoreCommits,
  mode,
  renameDetection,
  summary,
  disabled,
  isBusy,
  onBranchChange,
  onCommitChange,
  onLoadMoreCommits,
  onRefresh,
  onModeChange,
  onRenameDetectionChange,
}: CompareBarProps) {
  return (
    <section className="compare-bar compare-bar-v2">
      <div className="compare-row">
        <EndpointField
          label="Target"
          branch={baseBranch}
          commit={baseCommit}
          refs={refs}
          commits={baseCommits}
          hasMoreCommits={baseCommitNextSkip !== undefined}
          isLoadingMoreCommits={loadingMoreCommits === "base"}
          disabled={disabled}
          onBranchChange={(value) => onBranchChange("base", value)}
          onCommitChange={(value) => onCommitChange("base", value)}
          onLoadMoreCommits={() => onLoadMoreCommits("base")}
        />
        <EndpointField
          label="Source"
          branch={compareBranch}
          commit={compareCommit}
          refs={refs}
          commits={compareCommits}
          hasMoreCommits={compareCommitNextSkip !== undefined}
          isLoadingMoreCommits={loadingMoreCommits === "compare"}
          disabled={disabled}
          onBranchChange={(value) => onBranchChange("compare", value)}
          onCommitChange={(value) => onCommitChange("compare", value)}
          onLoadMoreCommits={() => onLoadMoreCommits("compare")}
        />
        <div className="compare-actions">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={disabled || isBusy}
                onClick={onRefresh}
              >
                <RefreshCw size={15} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Refresh</TooltipContent>
          </Tooltip>
          <OptionsMenu
            mode={mode}
            renameDetection={renameDetection}
            summary={summary}
            disabled={disabled}
            onModeChange={onModeChange}
            onRenameDetectionChange={onRenameDetectionChange}
          />
        </div>
      </div>
    </section>
  );
}
