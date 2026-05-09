import { ChevronDown, FolderOpen, Settings } from "lucide-react";
import type { RepoSnapshot } from "@/api";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type RepositoryBarProps = {
  repo: RepoSnapshot | null;
  recentRepos: string[];
  isBusy: boolean;
  onChooseRepository: () => void;
  onOpenRecent: (path: string) => void;
  onOpenSettings: () => void;
};

export function RepositoryBar({
  repo,
  recentRepos,
  isBusy,
  onChooseRepository,
  onOpenRecent,
  onOpenSettings,
}: RepositoryBarProps) {
  return (
    <header className="repo-bar">
      <div className="repo-actions">
        <Button type="button" onClick={onChooseRepository} disabled={isBusy}>
          <FolderOpen size={15} />
          Choose Repository...
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" disabled={recentRepos.length === 0}>
              Recent
              <ChevronDown size={14} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="recent-menu">
            {recentRepos.map((recent) => (
              <DropdownMenuItem
                key={recent}
                className="recent-menu-item"
                title={recent}
                onSelect={() => onOpenRecent(recent)}
              >
                <span className="recent-name">{repoName(recent)}</span>
                <span className="recent-path">{repoParentPath(recent)}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="repo-chip">{repo?.root ?? "No repository"}</span>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Filters & Ignore"
            onClick={onOpenSettings}
          >
            <Settings size={16} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Filters & Ignore</TooltipContent>
      </Tooltip>
    </header>
  );
}

function repoName(path: string) {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

function repoParentPath(path: string) {
  const parts = path.split("/").filter(Boolean);
  if (parts.length <= 1) {
    return path;
  }
  const parent = parts.slice(0, -1).join("/");
  return path.startsWith("/") ? `/${parent}` : parent;
}
