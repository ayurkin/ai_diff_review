import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import { type CommitInfo, type DiffMode, type DiffSummary, type FileId, type FileDiff, type FilePreview, type RefInfo, type RepoSnapshot } from "@/api";
import type { InspectorViewMode } from "@/components/FileInspector";
import { PromptComposerSheet } from "@/components/PromptComposerSheet";
import { SettingsSheet } from "@/components/SettingsSheet";
import { CompareBar } from "@/features/compare/CompareBar";
import { FileSidebar } from "@/features/files/FileSidebar";
import { InspectorPane } from "@/features/inspector/InspectorPane";
import { PromptBar } from "@/features/prompt/PromptBar";
import { RepositoryBar } from "@/features/repo/RepositoryBar";
import { type TabKey, type ToastState } from "@/lib/appState";
import { formatTokens, type TreeFile, type TreeRow } from "@/lib/fileTree";
import type { DesktopSettings, DiffLayout } from "@/lib/settings";
import type { ResolvedTheme } from "@/lib/useResolvedTheme";

type AppShellProps = {
  activeTab: TabKey;
  appShellStyle: CSSProperties;
  baseBranch: string;
  baseCommit: string;
  baseCommitNextSkip: number | undefined;
  baseCommits: CommitInfo[];
  branchRefs: RefInfo[];
  compareBranch: string;
  compareCommit: string;
  compareCommitNextSkip: number | undefined;
  compareCommits: CommitInfo[];
  currentDiffKey: string;
  diffFiles: TreeFile[];
  fileDiff: FileDiff | null;
  filePreview: FilePreview | null;
  handleSplitDoubleClick: () => void;
  handleSplitPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  inspectorMode: InspectorViewMode;
  isBusy: boolean;
  isFileLoading: boolean;
  isProjectLoading: boolean;
  loadingMoreCommits: "base" | "compare" | null;
  mode: DiffMode;
  openedPath: string;
  projectLoadedForKey: string;
  projectTreeFiles: TreeFile[];
  promptComposerOpen: boolean;
  promptDraft: string;
  promptPreview: string;
  renameDetection: boolean;
  repo: RepoSnapshot | null;
  resolvedTheme: ResolvedTheme;
  search: string;
  selectedSet: Set<string>;
  selectedTokenTotal: number;
  selectionCount: number;
  settings: DesktopSettings;
  settingsOpen: boolean;
  summary: DiffSummary | null;
  toast: ToastState;
  treeRows: TreeRow[];
  treeRowHeight: number;
  visibleFiles: TreeFile[];
  workspaceRef: RefObject<HTMLElement | null>;
  getInitialLine: (path: string) => number | undefined;
  onActiveTabChange: (value: string) => void;
  onBranchChange: (side: "base" | "compare", value: string) => void;
  onChooseRepository: () => void;
  onCollapseAll: () => void;
  onCommitChange: (side: "base" | "compare", value: string) => void;
  onCopyTreePaths: (paths: string[], absolute: boolean) => void;
  onCopyPrompt: (promptDraft: string) => void;
  onEditorLineChange: (path: string, line: number) => void;
  onDiffLayoutChange: (layout: DiffLayout) => void;
  onExpandAll: () => void;
  onInspectorModeChange: (mode: InspectorViewMode) => void;
  onLoadMoreCommits: (side: "base" | "compare") => void;
  onModeChange: (value: string) => void;
  onOpenFile: (file: TreeFile) => void;
  onOpenPrompt: () => void;
  onOpenRecent: (path: string) => void;
  onOpenSettings: () => void;
  onPromptDraftChange: (value: string) => void;
  onPromptError: (message: string) => void;
  onPromptPreview: (settings: DesktopSettings, promptDraft: string) => void;
  onRefresh: () => void;
  onRenameDetectionChange: (enabled: boolean) => void;
  onSavePromptSettings: (settings: DesktopSettings) => void;
  onSaveSettings: (settings: DesktopSettings) => void;
  onSearchChange: (value: string) => void;
  onSetPromptComposerOpen: (open: boolean) => void;
  onSetSettingsOpen: (open: boolean) => void;
  onSetVisibleSelection: (selected: boolean) => void;
  onSetFilesSelection: (ids: FileId[], selected: boolean) => void;
  onToggleExpanded: (path: string) => void;
  onToggleFile: (id: FileId) => void;
  onToggleFolder: (ids: FileId[], selected: boolean) => void;
};

export function AppShell(props: AppShellProps) {
  const {
    activeTab,
    appShellStyle,
    baseBranch, baseCommit, baseCommitNextSkip, baseCommits,
    branchRefs,
    compareBranch, compareCommit, compareCommitNextSkip, compareCommits,
    currentDiffKey,
    diffFiles,
    fileDiff,
    filePreview,
    handleSplitDoubleClick,
    handleSplitPointerDown,
    inspectorMode,
    isBusy,
    isFileLoading,
    isProjectLoading,
    loadingMoreCommits,
    mode,
    openedPath,
    projectLoadedForKey,
    projectTreeFiles,
    promptComposerOpen,
    promptDraft,
    promptPreview,
    renameDetection,
    repo,
    resolvedTheme,
    search,
    selectedSet,
    selectedTokenTotal,
    selectionCount,
    settings,
    settingsOpen,
    summary,
    toast,
    treeRows,
    treeRowHeight,
    visibleFiles,
    workspaceRef,
  } = props;

  return (
    <main
      className={`${resolvedTheme === "dark" ? "dark " : ""}app-shell`}
      style={appShellStyle}
    >
      <RepositoryBar
        repo={repo}
        recentRepos={settings.recentRepos}
        isBusy={isBusy}
        onChooseRepository={props.onChooseRepository}
        onOpenRecent={props.onOpenRecent}
        onOpenSettings={props.onOpenSettings}
      />

      <CompareBar
        baseBranch={baseBranch}
        compareBranch={compareBranch}
        baseCommit={baseCommit}
        compareCommit={compareCommit}
        refs={branchRefs}
        baseCommits={baseCommits}
        compareCommits={compareCommits}
        baseCommitNextSkip={baseCommitNextSkip}
        compareCommitNextSkip={compareCommitNextSkip}
        loadingMoreCommits={loadingMoreCommits}
        mode={mode}
        renameDetection={renameDetection}
        summary={summary}
        disabled={!repo}
        isBusy={isBusy}
        onBranchChange={props.onBranchChange}
        onCommitChange={props.onCommitChange}
        onLoadMoreCommits={props.onLoadMoreCommits}
        onRefresh={props.onRefresh}
        onModeChange={props.onModeChange}
        onRenameDetectionChange={props.onRenameDetectionChange}
      />

      <section className="workspace" ref={workspaceRef}>
        <FileSidebar
          rows={treeRows}
          selected={selectedSet}
          activePath={openedPath}
          activeTab={activeTab}
          search={search}
          rowHeight={treeRowHeight}
          visibleFiles={visibleFiles}
          diffCount={diffFiles.length}
          projectCount={projectTreeFiles.length}
          selectedCount={selectionCount}
          projectLoadedForCurrentDiff={projectLoadedForKey === currentDiffKey}
          isProjectLoading={isProjectLoading}
          disabled={!repo}
          onSearchChange={props.onSearchChange}
          onActiveTabChange={props.onActiveTabChange}
          onSetVisibleSelection={props.onSetVisibleSelection}
          onExpandAll={props.onExpandAll}
          onCollapseAll={props.onCollapseAll}
          onToggleFile={props.onToggleFile}
          onToggleFolder={props.onToggleFolder}
          onSetFiles={props.onSetFilesSelection}
          onCopyPaths={props.onCopyTreePaths}
          onToggleExpanded={props.onToggleExpanded}
          onOpen={props.onOpenFile}
        />

        <button
          type="button"
          className="split-handle"
          aria-label="Resize file tree"
          onPointerDown={handleSplitPointerDown}
          onDoubleClick={handleSplitDoubleClick}
        />

        <InspectorPane
          diff={fileDiff}
          preview={filePreview}
          viewMode={inspectorMode}
          isLoading={isFileLoading}
          editorFontSize={settings.editorFontSize}
          mouseWheelEditorZoom={settings.mouseWheelEditorZoom}
          diffLayout={settings.diffLayout}
          colorTheme={resolvedTheme}
          getInitialLine={props.getInitialLine}
          onEditorLineChange={props.onEditorLineChange}
          onViewModeChange={props.onInspectorModeChange}
          onDiffLayoutChange={props.onDiffLayoutChange}
        />
      </section>

      <PromptBar
        selectedCount={selectionCount}
        selectedTokenLabel={formatTokens(selectedTokenTotal)}
        disabled={!repo}
        isBusy={isBusy}
        onOpenPrompt={props.onOpenPrompt}
        onCopyPrompt={() => props.onCopyPrompt(promptDraft)}
      />

      {toast ? <div className={`app-toast toast-${toast.kind}`}>{toast.message}</div> : null}

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onOpenChange={props.onSetSettingsOpen}
        onSave={props.onSaveSettings}
      />
      <PromptComposerSheet
        open={promptComposerOpen}
        settings={settings}
        promptDraft={promptDraft}
        preview={promptPreview}
        selectedCount={selectionCount}
        selectedTokenLabel={formatTokens(selectedTokenTotal)}
        isBusy={isBusy}
        onOpenChange={props.onSetPromptComposerOpen}
        onPromptDraftChange={props.onPromptDraftChange}
        onSaveSettings={props.onSavePromptSettings}
        onError={props.onPromptError}
        onPreview={props.onPromptPreview}
        onCopyPrompt={props.onCopyPrompt}
      />
    </main>
  );
}
