use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, thiserror::Error)]
pub enum ReviewError {
    #[error("git failed: {0}")]
    Git(String),
    #[error("io failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("path is not valid UTF-8: {0}")]
    InvalidPath(PathBuf),
    #[error("template failed: {0}")]
    Template(String),
}

pub type Result<T> = std::result::Result<T, ReviewError>;

const MAX_DIFF_CONTENT_BYTES: usize = 500_000;
pub const DEFAULT_MAX_PROMPT_BYTES: usize = 5 * 1024 * 1024;
pub const DEFAULT_PREVIEW_PROMPT_BYTES: usize = 100 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq, Hash, Ord, PartialOrd)]
#[serde(rename_all = "camelCase")]
pub struct FileId {
    pub repo_id: String,
    pub path: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoSnapshot {
    pub repo_id: String,
    pub root: String,
    pub current_branch: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RefKind {
    Local,
    Remote,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefInfo {
    pub name: String,
    pub full_name: String,
    pub target: String,
    pub upstream: Option<String>,
    pub last_commit_date: Option<String>,
    pub last_commit_timestamp: Option<i64>,
    pub author: Option<String>,
    pub subject: Option<String>,
    pub kind: RefKind,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub sha: String,
    pub short_sha: String,
    pub timestamp: i64,
    pub author: String,
    pub subject: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitPage {
    pub commits: Vec<CommitInfo>,
    pub next_skip: Option<usize>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Endpoint {
    pub branch: String,
    pub commit: Option<String>,
}

impl Endpoint {
    pub fn rev(&self) -> &str {
        self.commit.as_deref().unwrap_or(&self.branch)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiffMode {
    MergeBase,
    Exact,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffSpec {
    pub base: Endpoint,
    pub compare: Endpoint,
    pub mode: DiffMode,
    pub rename_detection: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedDiffSpec {
    pub spec: DiffSpec,
    pub left_rev: String,
    pub right_rev: String,
    pub base_sha: String,
    pub compare_sha: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum FileStatus {
    Added,
    Modified,
    Deleted,
    Renamed,
    Copied,
    Unmerged,
    Unknown,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub id: FileId,
    pub path: String,
    pub old_path: Option<String>,
    pub status: FileStatus,
    pub status_label: String,
    pub additions: Option<u32>,
    pub deletions: Option<u32>,
    pub is_binary: bool,
    pub token_count: u32,
    pub token_label: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffSummary {
    pub resolved: ResolvedDiffSpec,
    pub files: Vec<FileChange>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFile {
    pub id: FileId,
    pub path: String,
    pub is_diff_file: bool,
    pub token_count: u32,
    pub token_label: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub file: FileChange,
    pub patch: String,
    pub old_content: Option<String>,
    pub new_content: Option<String>,
    pub is_too_large: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilePreview {
    pub path: String,
    pub content: String,
    pub token_count: u32,
    pub token_label: String,
    pub is_too_large: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptBuildOptions {
    pub max_prompt_bytes: Option<usize>,
    pub preview_limit_bytes: Option<usize>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptBuildOutput {
    pub prompt: String,
    pub bytes: usize,
    pub truncated: bool,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewSettings {
    pub diff_ignore_patterns: Vec<String>,
    pub project_ignore_patterns: Vec<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionSnapshot {
    pub selected: Vec<FileId>,
    pub stale_selected: Vec<FileId>,
    pub revision: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum SelectionOp {
    Toggle {
        #[serde(alias = "fileId")]
        file_id: FileId,
    },
    Set {
        #[serde(alias = "fileId")]
        file_id: FileId,
        selected: bool,
    },
    SetMany {
        #[serde(alias = "fileIds")]
        file_ids: Vec<FileId>,
        selected: bool,
    },
    Clear,
}

#[derive(Clone, Debug, Default)]
pub struct SelectionState {
    selected: BTreeSet<FileId>,
    stale_selected: BTreeSet<FileId>,
    revision: u64,
}

impl SelectionState {
    pub fn apply(&mut self, op: SelectionOp) -> SelectionSnapshot {
        match op {
            SelectionOp::Toggle { file_id } => {
                if !self.selected.remove(&file_id) {
                    self.selected.insert(file_id);
                }
            }
            SelectionOp::Set { file_id, selected } => {
                if selected {
                    self.selected.insert(file_id);
                } else {
                    self.selected.remove(&file_id);
                    self.stale_selected.remove(&file_id);
                }
            }
            SelectionOp::SetMany { file_ids, selected } => {
                for file_id in file_ids {
                    if selected {
                        self.selected.insert(file_id);
                    } else {
                        self.selected.remove(&file_id);
                        self.stale_selected.remove(&file_id);
                    }
                }
            }
            SelectionOp::Clear => {
                self.selected.clear();
                self.stale_selected.clear();
            }
        }
        self.revision += 1;
        self.snapshot()
    }

    pub fn reconcile<I>(&mut self, visible_files: I) -> SelectionSnapshot
    where
        I: IntoIterator<Item = FileId>,
    {
        let visible: BTreeSet<FileId> = visible_files.into_iter().collect();
        let mut stale = BTreeSet::new();
        for file_id in &self.selected {
            if !visible.contains(file_id) {
                stale.insert(file_id.clone());
            }
        }
        self.stale_selected = stale;
        self.revision += 1;
        self.snapshot()
    }

    pub fn replace_selected<I>(&mut self, file_ids: I) -> SelectionSnapshot
    where
        I: IntoIterator<Item = FileId>,
    {
        self.selected = file_ids.into_iter().collect();
        self.stale_selected.clear();
        self.revision += 1;
        self.snapshot()
    }

    pub fn selected_paths(&self) -> Vec<String> {
        self.selected.iter().map(|id| id.path.clone()).collect()
    }

    pub fn snapshot(&self) -> SelectionSnapshot {
        SelectionSnapshot {
            selected: self.selected.iter().cloned().collect(),
            stale_selected: self.stale_selected.iter().cloned().collect(),
            revision: self.revision,
        }
    }
}

#[derive(Clone, Debug)]
pub struct GitClient {
    root: PathBuf,
    repo_id: String,
}

impl GitClient {
    pub fn open(path: impl AsRef<Path>) -> Result<(Self, RepoSnapshot)> {
        let root = Self::run_at(path.as_ref(), ["rev-parse", "--show-toplevel"])?;
        let root_path = PathBuf::from(root.trim());
        let repo_id = root_path
            .to_str()
            .ok_or_else(|| ReviewError::InvalidPath(root_path.clone()))?
            .to_string();
        let client = Self {
            root: root_path,
            repo_id,
        };
        let current_branch = client
            .run(["rev-parse", "--abbrev-ref", "HEAD"])
            .ok()
            .map(|branch| branch.trim().to_string())
            .filter(|branch| !branch.is_empty() && branch != "HEAD");
        let snapshot = RepoSnapshot {
            repo_id: client.repo_id.clone(),
            root: client.root_string()?,
            current_branch,
        };
        Ok((client, snapshot))
    }

    pub fn repo_id(&self) -> &str {
        &self.repo_id
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn root_string(&self) -> Result<String> {
        self.root
            .to_str()
            .map(ToString::to_string)
            .ok_or_else(|| ReviewError::InvalidPath(self.root.clone()))
    }

    pub fn list_refs(&self) -> Result<Vec<RefInfo>> {
        let output = self.run([
            "for-each-ref",
            "--format=%(refname)%00%(refname:short)%00%(objectname)%00%(upstream:short)%00%(committerdate:iso-strict)%00%(committerdate:unix)%00%(authorname)%00%(subject)",
            "refs/heads",
            "refs/remotes",
        ])?;

        let mut refs = Vec::new();
        for line in output.lines() {
            let parts: Vec<&str> = line.split('\0').collect();
            if parts.len() < 8 {
                continue;
            }
            let full_name = parts[0].to_string();
            if full_name.ends_with("/HEAD") {
                continue;
            }
            let kind = if full_name.starts_with("refs/remotes/") {
                RefKind::Remote
            } else {
                RefKind::Local
            };
            refs.push(RefInfo {
                name: parts[1].to_string(),
                full_name,
                target: parts[2].to_string(),
                upstream: non_empty(parts[3]),
                last_commit_date: non_empty(parts[4]),
                last_commit_timestamp: parts[5].parse().ok(),
                author: non_empty(parts[6]),
                subject: non_empty(parts[7]),
                kind,
            });
        }
        refs.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(refs)
    }

    pub fn list_commits(&self, rev: &str, skip: usize, limit: usize) -> Result<CommitPage> {
        let output = self.run([
            "log",
            rev,
            "--format=%H%x00%h%x00%ct%x00%an%x00%s",
            "--max-count",
            &limit.to_string(),
            "--skip",
            &skip.to_string(),
        ])?;
        let commits: Vec<CommitInfo> = output
            .lines()
            .filter_map(|line| {
                let parts: Vec<&str> = line.split('\0').collect();
                if parts.len() < 5 {
                    return None;
                }
                Some(CommitInfo {
                    sha: parts[0].to_string(),
                    short_sha: parts[1].to_string(),
                    timestamp: parts[2].parse().unwrap_or_default(),
                    author: parts[3].to_string(),
                    subject: parts[4].to_string(),
                })
            })
            .collect();
        let next_skip = (commits.len() == limit).then_some(skip + limit);
        Ok(CommitPage { commits, next_skip })
    }

    pub fn resolve_diff_spec(&self, spec: DiffSpec) -> Result<ResolvedDiffSpec> {
        let base_sha = self.verify_commit(spec.base.rev())?;
        let compare_sha = self.verify_commit(spec.compare.rev())?;
        let left_rev = match spec.mode {
            DiffMode::MergeBase => self
                .run(["merge-base", &base_sha, &compare_sha])?
                .trim()
                .to_string(),
            DiffMode::Exact => base_sha.clone(),
        };
        Ok(ResolvedDiffSpec {
            spec,
            left_rev,
            right_rev: compare_sha.clone(),
            base_sha,
            compare_sha,
        })
    }

    pub fn diff_summary(&self, spec: DiffSpec) -> Result<DiffSummary> {
        self.diff_summary_with_settings(spec, &ReviewSettings::default())
    }

    pub fn diff_summary_with_settings(
        &self,
        spec: DiffSpec,
        settings: &ReviewSettings,
    ) -> Result<DiffSummary> {
        let resolved = self.resolve_diff_spec(spec)?;
        let mut files = self.diff_files(&resolved)?;
        files.retain(|file| !is_ignored(&file.path, &settings.diff_ignore_patterns));
        Ok(DiffSummary { resolved, files })
    }

    pub fn diff_files(&self, resolved: &ResolvedDiffSpec) -> Result<Vec<FileChange>> {
        let stats = self.diff_numstats(resolved)?;
        let mut args = vec!["diff", "--name-status", "-z"];
        if resolved.spec.rename_detection {
            args.push("--find-renames");
        }
        args.push(&resolved.left_rev);
        args.push(&resolved.right_rev);
        args.push("--");
        let output = self.run_bytes(args)?;
        let fields: Vec<String> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .map(|field| String::from_utf8_lossy(field).to_string())
            .collect();

        let mut files = Vec::new();
        let mut i = 0;
        while i < fields.len() {
            let raw_status = fields[i].clone();
            i += 1;
            let status_code = raw_status.chars().next().unwrap_or('?');
            let status = status_from_code(status_code);
            let (old_path, path) = if matches!(status, FileStatus::Renamed | FileStatus::Copied) {
                if i + 1 >= fields.len() {
                    break;
                }
                let old_path = fields[i].clone();
                let path = fields[i + 1].clone();
                i += 2;
                (Some(old_path), path)
            } else {
                if i >= fields.len() {
                    break;
                }
                let path = fields[i].clone();
                i += 1;
                (None, path)
            };

            let file_stats = stats.get(&path).cloned().unwrap_or_default();
            let token_count =
                self.estimate_change_tokens_by_size(resolved, &path, old_path.as_deref(), &status);
            files.push(FileChange {
                id: FileId {
                    repo_id: self.repo_id.clone(),
                    path: path.clone(),
                },
                path,
                old_path,
                status,
                status_label: raw_status,
                additions: file_stats.additions,
                deletions: file_stats.deletions,
                is_binary: file_stats.is_binary,
                token_count,
                token_label: format_tokens(token_count),
            });
        }
        files.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(files)
    }

    pub fn project_files(&self, diff_paths: &BTreeSet<String>) -> Result<Vec<ProjectFile>> {
        self.project_files_with_settings(diff_paths, &ReviewSettings::default())
    }

    pub fn project_files_with_settings(
        &self,
        diff_paths: &BTreeSet<String>,
        settings: &ReviewSettings,
    ) -> Result<Vec<ProjectFile>> {
        let output = self.run_bytes([
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
        ])?;
        let mut files: Vec<ProjectFile> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .map(|field| String::from_utf8_lossy(field).to_string())
            .filter(|path| !is_ignored(path, &settings.project_ignore_patterns))
            .map(|path| {
                let token_count = self.estimate_project_tokens_by_size(&path);
                ProjectFile {
                    id: FileId {
                        repo_id: self.repo_id.clone(),
                        path: path.clone(),
                    },
                    is_diff_file: diff_paths.contains(&path),
                    token_count,
                    token_label: format_tokens(token_count),
                    path,
                }
            })
            .collect();
        files.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(files)
    }

    pub fn project_files_for_rev_with_settings(
        &self,
        diff_paths: &BTreeSet<String>,
        rev: &str,
        settings: &ReviewSettings,
    ) -> Result<Vec<ProjectFile>> {
        let output = self.run_bytes(["ls-tree", "-r", "-z", "-l", rev])?;
        let mut files: Vec<ProjectFile> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .filter_map(|field| parse_ls_tree_record(&String::from_utf8_lossy(field)))
            .filter(|(path, _)| !is_ignored(path, &settings.project_ignore_patterns))
            .map(|(path, bytes)| {
                let token_count = estimate_tokens_by_bytes(bytes);
                ProjectFile {
                    id: FileId {
                        repo_id: self.repo_id.clone(),
                        path: path.clone(),
                    },
                    is_diff_file: diff_paths.contains(&path),
                    token_count,
                    token_label: format_tokens(token_count),
                    path,
                }
            })
            .collect();
        files.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(files)
    }

    pub fn file_diff(&self, resolved: &ResolvedDiffSpec, file: &FileChange) -> Result<FileDiff> {
        let path_for_diff = file.old_path.as_deref().unwrap_or(&file.path);
        let mut args = vec!["diff", "--no-ext-diff"];
        if resolved.spec.rename_detection {
            args.push("--find-renames");
        }
        args.push(&resolved.left_rev);
        args.push(&resolved.right_rev);
        args.push("--");
        args.push(path_for_diff);
        if file.old_path.is_some() {
            args.push(&file.path);
        }
        let patch = self.run(args)?;
        let (old_content, old_too_large) = if file.status == FileStatus::Added || file.is_binary {
            (None, false)
        } else {
            self.show_file_limited(
                &resolved.left_rev,
                file.old_path.as_deref().unwrap_or(&file.path),
            )
        };
        let (new_content, new_too_large) = if file.status == FileStatus::Deleted || file.is_binary {
            (None, false)
        } else {
            self.show_file_limited(&resolved.right_rev, &file.path)
        };
        let is_too_large = old_too_large || new_too_large;
        Ok(FileDiff {
            file: file.clone(),
            patch,
            old_content,
            new_content,
            is_too_large,
        })
    }

    pub fn file_preview(
        &self,
        resolved: Option<&ResolvedDiffSpec>,
        file: Option<&FileChange>,
        file_id: &FileId,
    ) -> Result<FilePreview> {
        let (content, is_too_large) = if let (Some(resolved), Some(file)) = (resolved, file) {
            let rev = if file.status == FileStatus::Deleted {
                &resolved.left_rev
            } else {
                &resolved.right_rev
            };
            let preview_path = if file.status == FileStatus::Deleted {
                file.old_path.as_deref().unwrap_or(&file_id.path)
            } else {
                &file_id.path
            };
            self.show_file_limited(rev, preview_path)
        } else if let Some(resolved) = resolved {
            self.show_file_limited(&resolved.right_rev, &file_id.path)
        } else {
            self.read_worktree_file_limited(&file_id.path)
                .map_err(|_| {
                    ReviewError::Git(format!(
                        "file is not available in worktree: {}",
                        file_id.path
                    ))
                })?
        };
        let content = content.unwrap_or_default();
        let token_count = estimate_tokens(&content);
        Ok(FilePreview {
            path: file_id.path.clone(),
            content,
            token_count,
            token_label: format_tokens(token_count),
            is_too_large,
        })
    }

    fn diff_numstats(&self, resolved: &ResolvedDiffSpec) -> Result<HashMap<String, DiffStats>> {
        let mut args = vec!["diff", "--numstat", "-z"];
        if resolved.spec.rename_detection {
            args.push("--find-renames");
        }
        args.push(&resolved.left_rev);
        args.push(&resolved.right_rev);
        args.push("--");
        let output = self.run_bytes(args)?;
        let fields: Vec<String> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .map(|field| String::from_utf8_lossy(field).to_string())
            .collect();

        let mut stats = HashMap::new();
        let mut i = 0;
        while i < fields.len() {
            let header = &fields[i];
            i += 1;
            let parts: Vec<&str> = header.split('\t').collect();
            if parts.len() < 3 {
                continue;
            }
            let path = if parts[2].is_empty() {
                if i + 1 >= fields.len() {
                    break;
                }
                let path = fields[i + 1].clone();
                i += 2;
                path
            } else {
                parts[2].to_string()
            };
            stats.insert(path, DiffStats::from_numstat(parts[0], parts[1]));
        }
        Ok(stats)
    }

    fn estimate_change_tokens_by_size(
        &self,
        resolved: &ResolvedDiffSpec,
        path: &str,
        old_path: Option<&str>,
        status: &FileStatus,
    ) -> u32 {
        let (rev, object_path) = if *status == FileStatus::Deleted {
            (&resolved.left_rev, old_path.unwrap_or(path))
        } else {
            (&resolved.right_rev, path)
        };
        self.object_size(rev, object_path)
            .map(estimate_tokens_by_bytes)
            .unwrap_or_default()
    }

    fn estimate_project_tokens_by_size(&self, path: &str) -> u32 {
        std::fs::metadata(self.root.join(path))
            .map(|metadata| estimate_tokens_by_bytes(metadata.len()))
            .unwrap_or_default()
    }

    fn show_file_limited(&self, rev: &str, path: &str) -> (Option<String>, bool) {
        if self
            .object_size(rev, path)
            .is_some_and(|bytes| bytes > MAX_DIFF_CONTENT_BYTES as u64)
        {
            return (None, true);
        }
        match self.show_file(rev, path) {
            Ok(content) if content.len() <= MAX_DIFF_CONTENT_BYTES => (Some(content), false),
            Ok(_) => (None, true),
            Err(_) => (None, false),
        }
    }

    fn object_size(&self, rev: &str, path: &str) -> Option<u64> {
        self.run(["cat-file", "-s", &format!("{rev}:{path}")])
            .ok()
            .and_then(|output| output.trim().parse().ok())
    }

    fn read_worktree_file_limited(&self, relative_path: &str) -> Result<(Option<String>, bool)> {
        let path = self.root.join(relative_path);
        if std::fs::metadata(&path)?.len() > MAX_DIFF_CONTENT_BYTES as u64 {
            return Ok((None, true));
        }
        Ok((
            Some(String::from_utf8_lossy(&std::fs::read(path)?).to_string()),
            false,
        ))
    }

    pub fn build_review_prompt(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
    ) -> Result<String> {
        self.build_review_prompt_with_template(
            resolved,
            instruction,
            default_prompt_template(),
            diff_files,
            context_paths,
        )
    }

    pub fn build_review_prompt_with_template(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        template_body: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
    ) -> Result<String> {
        Ok(self
            .build_review_prompt_with_template_and_options(
                resolved,
                instruction,
                template_body,
                diff_files,
                context_paths,
                PromptBuildOptions::default(),
            )?
            .prompt)
    }

    pub fn build_review_prompt_with_template_and_options(
        &self,
        resolved: &ResolvedDiffSpec,
        instruction: &str,
        template_body: &str,
        diff_files: &[FileChange],
        context_paths: &[String],
        options: PromptBuildOptions,
    ) -> Result<PromptBuildOutput> {
        let limit = prompt_limit(&options);
        let mut warnings = Vec::new();
        let mut files_xml = String::new();
        for file in diff_files {
            if files_xml.len() >= limit {
                warnings.push(
                    "Changed files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
            let patch = self.file_diff(resolved, file)?.patch;
            let content_compare = if file.status == FileStatus::Deleted {
                None
            } else {
                let (content, too_large) = self.show_file_limited(&resolved.right_rev, &file.path);
                if too_large {
                    warnings.push(format!(
                        "{} content was omitted because it is larger than {} bytes.",
                        file.path, MAX_DIFF_CONTENT_BYTES
                    ));
                }
                content
            };
            if append_limited(
                &mut files_xml,
                &format!(
                    "\n<file path=\"{}\" status=\"{}\">\n<diff>\n{}\n</diff>\n{}\n</file>\n",
                    escape_xml(&file.path),
                    escape_xml(&file.status_label),
                    escape_xml(&patch),
                    content_compare
                        .map(|content| format!(
                            "<content_compare>\n{}\n</content_compare>",
                            escape_xml(&content)
                        ))
                        .unwrap_or_default(),
                ),
                limit,
                "\n<!-- changed files truncated -->\n",
            ) {
                warnings.push(
                    "Changed files were truncated because the prompt reached its size limit."
                        .to_string(),
                );
                break;
            }
        }

        let mut context_xml = String::new();
        if !context_paths.is_empty() {
            context_xml.push_str("<supplementary_files>\n");
            for path in context_paths {
                if files_xml.len() + context_xml.len() >= limit {
                    warnings.push(
                        "Supplementary files were truncated because the prompt reached its size limit."
                            .to_string(),
                    );
                    break;
                }
                let (content, too_large) = self.show_file_limited(&resolved.right_rev, path);
                if too_large {
                    warnings.push(format!(
                        "{path} content was omitted because it is larger than {MAX_DIFF_CONTENT_BYTES} bytes."
                    ));
                }
                if append_limited(
                    &mut context_xml,
                    &format!(
                        "<file path=\"{}\">\n<content>\n{}\n</content>\n</file>\n",
                        escape_xml(path),
                        escape_xml(&content.unwrap_or_default())
                    ),
                    limit.saturating_sub(files_xml.len()),
                    "\n<!-- supplementary files truncated -->\n",
                ) {
                    warnings.push(
                        "Supplementary files were truncated because the prompt reached its size limit."
                            .to_string(),
                    );
                    break;
                }
            }
            context_xml.push_str("</supplementary_files>");
        }

        let mut all_paths: Vec<String> = diff_files
            .iter()
            .map(|file| file.path.clone())
            .chain(context_paths.iter().cloned())
            .collect();
        all_paths.sort();
        all_paths.dedup();
        let directory_structure = all_paths
            .iter()
            .map(|path| format!("    {path}"))
            .collect::<Vec<_>>()
            .join("\n");

        let mut prompt = render_prompt_template(
            template_body,
            &PromptTemplateParts {
                instructions: escape_xml(instruction),
                comparison: comparison_xml(resolved),
                directory_structure,
                supplementary_files: context_xml,
                changed_files: files_xml,
            },
        )?;
        let mut truncated = prompt.len() > limit;
        if truncated {
            truncate_with_marker(&mut prompt, limit, "\n\n<!-- prompt truncated -->");
        }
        if truncated {
            warnings.push(format!(
                "Prompt was truncated at {} bytes. Use Save Prompt or select fewer files for a full prompt.",
                limit
            ));
        }
        truncated = truncated || warnings.iter().any(|warning| warning.contains("truncated"));
        Ok(PromptBuildOutput {
            bytes: prompt.len(),
            prompt,
            truncated,
            warnings,
        })
    }

    fn verify_commit(&self, rev: &str) -> Result<String> {
        self.run(["rev-parse", "--verify", &format!("{rev}^{{commit}}")])
            .map(|output| output.trim().to_string())
    }

    fn show_file(&self, rev: &str, path: &str) -> Result<String> {
        self.run(["show", &format!("{rev}:{path}")])
    }

    fn run<I, S>(&self, args: I) -> Result<String>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let output = self.run_bytes(args)?;
        Ok(String::from_utf8_lossy(&output).trim_end().to_string())
    }

    fn run_bytes<I, S>(&self, args: I) -> Result<Vec<u8>>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        Self::run_at_bytes(&self.root, args)
    }

    fn run_at<I, S>(cwd: &Path, args: I) -> Result<String>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let output = Self::run_at_bytes(cwd, args)?;
        Ok(String::from_utf8_lossy(&output).trim_end().to_string())
    }

    fn run_at_bytes<I, S>(cwd: &Path, args: I) -> Result<Vec<u8>>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let output = Command::new("git")
            .arg("-C")
            .arg(cwd)
            .args(args)
            .env("GIT_OPTIONAL_LOCKS", "0")
            .output()?;
        if output.status.success() {
            return Ok(output.stdout);
        }
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(ReviewError::Git(if stderr.is_empty() {
            stdout
        } else {
            stderr
        }))
    }
}

#[derive(Clone, Debug, Default)]
pub struct DiffStore {
    summary: Option<DiffSummary>,
}

impl DiffStore {
    pub fn set_summary(&mut self, summary: DiffSummary) {
        self.summary = Some(summary);
    }

    pub fn summary(&self) -> Option<&DiffSummary> {
        self.summary.as_ref()
    }

    pub fn diff_paths(&self) -> BTreeSet<String> {
        self.summary
            .as_ref()
            .map(|summary| summary.files.iter().map(|file| file.path.clone()).collect())
            .unwrap_or_default()
    }

    pub fn selected_diff_files(&self, selected_paths: &[String]) -> Vec<FileChange> {
        let selected: BTreeSet<&str> = selected_paths.iter().map(String::as_str).collect();
        self.summary
            .as_ref()
            .map(|summary| {
                summary
                    .files
                    .iter()
                    .filter(|file| selected.contains(file.path.as_str()))
                    .cloned()
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn file_by_path(&self, path: &str) -> Option<FileChange> {
        self.summary
            .as_ref()?
            .files
            .iter()
            .find(|file| file.path == path)
            .cloned()
    }
}

pub fn split_selected_paths(
    selected_paths: Vec<String>,
    diff_paths: &BTreeSet<String>,
) -> (Vec<String>, Vec<String>) {
    let mut diff = Vec::new();
    let mut context = Vec::new();
    for path in selected_paths {
        if diff_paths.contains(&path) {
            diff.push(path);
        } else {
            context.push(path);
        }
    }
    (diff, context)
}

pub fn index_by_path(files: &[FileChange]) -> HashMap<String, FileChange> {
    files
        .iter()
        .map(|file| (file.path.clone(), file.clone()))
        .collect()
}

#[derive(Clone, Debug, Default)]
struct DiffStats {
    additions: Option<u32>,
    deletions: Option<u32>,
    is_binary: bool,
}

impl DiffStats {
    fn from_numstat(additions: &str, deletions: &str) -> Self {
        let is_binary = additions == "-" || deletions == "-";
        Self {
            additions: (!is_binary).then(|| additions.parse().unwrap_or_default()),
            deletions: (!is_binary).then(|| deletions.parse().unwrap_or_default()),
            is_binary,
        }
    }
}

fn status_from_code(code: char) -> FileStatus {
    match code {
        'A' => FileStatus::Added,
        'M' => FileStatus::Modified,
        'D' => FileStatus::Deleted,
        'R' => FileStatus::Renamed,
        'C' => FileStatus::Copied,
        'U' => FileStatus::Unmerged,
        _ => FileStatus::Unknown,
    }
}

fn is_ignored(path: &str, patterns: &[String]) -> bool {
    let normalized_path = path.replace('\\', "/");
    patterns
        .iter()
        .any(|pattern| pattern_matches(&normalized_path, pattern))
}

fn pattern_matches(path: &str, raw_pattern: &str) -> bool {
    let pattern = raw_pattern.trim().replace('\\', "/");
    if pattern.is_empty() {
        return false;
    }

    if glob_matches(path, &pattern) {
        return true;
    }

    if !pattern.contains('/') && glob_matches(path, &format!("**/{pattern}")) {
        return true;
    }

    if !contains_glob(&pattern) {
        let segments: Vec<&str> = path.split('/').collect();
        return segments.iter().any(|segment| *segment == pattern)
            || path == pattern
            || path.starts_with(&format!("{pattern}/"))
            || path.ends_with(&format!("/{pattern}"));
    }

    false
}

fn glob_matches(path: &str, pattern: &str) -> bool {
    globset::GlobBuilder::new(pattern)
        .literal_separator(true)
        .backslash_escape(false)
        .build()
        .map(|glob| glob.compile_matcher().is_match(path))
        .unwrap_or(false)
}

fn contains_glob(pattern: &str) -> bool {
    pattern
        .chars()
        .any(|ch| matches!(ch, '*' | '?' | '[' | ']' | '{' | '}'))
}

pub fn estimate_tokens(text: &str) -> u32 {
    if text.is_empty() {
        0
    } else {
        let tokens = text.len().div_ceil(4);
        u32::try_from(tokens).unwrap_or(u32::MAX).max(1)
    }
}

pub fn estimate_tokens_by_bytes(bytes: u64) -> u32 {
    if bytes == 0 {
        0
    } else {
        let tokens = bytes.div_ceil(4);
        u32::try_from(tokens).unwrap_or(u32::MAX).max(1)
    }
}

pub fn format_tokens(count: u32) -> String {
    if count >= 1_000 {
        let shortened = (count as f64) / 1_000.0;
        let rounded = (shortened * 10.0).round() / 10.0;
        if (rounded.fract()).abs() < f64::EPSILON {
            format!("{rounded:.0}K")
        } else {
            format!("{rounded:.1}K")
        }
    } else {
        count.to_string()
    }
}

fn non_empty(value: &str) -> Option<String> {
    (!value.is_empty()).then(|| value.to_string())
}

fn parse_ls_tree_record(record: &str) -> Option<(String, u64)> {
    let (metadata, path) = record.split_once('\t')?;
    let size = metadata.split_whitespace().nth(3)?.parse().unwrap_or(0);
    Some((path.to_string(), size))
}

fn prompt_limit(options: &PromptBuildOptions) -> usize {
    options
        .preview_limit_bytes
        .or(options.max_prompt_bytes)
        .unwrap_or(DEFAULT_MAX_PROMPT_BYTES)
        .max(1024)
}

fn append_limited(target: &mut String, value: &str, limit: usize, marker: &str) -> bool {
    if target.len() >= limit {
        return true;
    }
    if target.len() + value.len() <= limit {
        target.push_str(value);
        return false;
    }
    let remaining = limit.saturating_sub(target.len());
    let marker_len = marker.len().min(remaining);
    let content_limit = remaining.saturating_sub(marker_len);
    let mut fragment = value.to_string();
    truncate_with_marker(&mut fragment, content_limit + marker_len, marker);
    target.push_str(&fragment);
    true
}

fn truncate_with_marker(value: &mut String, limit: usize, marker: &str) {
    if value.len() <= limit {
        return;
    }
    let marker_len = marker.len().min(limit);
    let mut end = limit.saturating_sub(marker_len);
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    value.truncate(end);
    if marker_len > 0 {
        let mut suffix = marker.to_string();
        truncate_to_boundary(&mut suffix, marker_len);
        value.push_str(&suffix);
    }
}

fn truncate_to_boundary(value: &mut String, limit: usize) {
    if value.len() <= limit {
        return;
    }
    let mut end = limit;
    while end > 0 && !value.is_char_boundary(end) {
        end -= 1;
    }
    value.truncate(end);
}

struct PromptTemplateParts {
    instructions: String,
    comparison: String,
    directory_structure: String,
    supplementary_files: String,
    changed_files: String,
}

pub fn default_prompt_template() -> &'static str {
    r#"<instructions>
{{instructions}}
</instructions>

<context>
{{comparison}}
    <directory_structure>
{{directory_structure}}
    </directory_structure>
    {{supplementary_files}}
</context>

<files>
{{changed_files}}
</files>"#
}

fn render_prompt_template(template_body: &str, parts: &PromptTemplateParts) -> Result<String> {
    if !template_body.contains("{{changed_files}}") {
        return Err(ReviewError::Template(
            "template must include {{changed_files}}".to_string(),
        ));
    }

    Ok(template_body
        .replace("{{instructions}}", &parts.instructions)
        .replace("{{comparison}}", &parts.comparison)
        .replace("{{directory_structure}}", &parts.directory_structure)
        .replace("{{supplementary_files}}", &parts.supplementary_files)
        .replace("{{changed_files}}", &parts.changed_files))
}

fn comparison_xml(resolved: &ResolvedDiffSpec) -> String {
    format!(
        r#"    <diff>
        <mode>{mode:?}</mode>
        <base branch="{base_branch}" rev="{base_sha}" />
        <compare branch="{compare_branch}" rev="{compare_sha}" />
        <left_rev>{left_rev}</left_rev>
        <right_rev>{right_rev}</right_rev>
    </diff>"#,
        mode = resolved.spec.mode,
        base_branch = escape_xml(&resolved.spec.base.branch),
        base_sha = escape_xml(&resolved.base_sha),
        compare_branch = escape_xml(&resolved.spec.compare.branch),
        compare_sha = escape_xml(&resolved.compare_sha),
        left_rev = escape_xml(&resolved.left_rev),
        right_rev = escape_xml(&resolved.right_rev),
    )
}

fn escape_xml(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    struct RepoFixture {
        dir: TempDir,
    }

    impl RepoFixture {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            run(dir.path(), ["init"]);
            run(dir.path(), ["config", "user.email", "test@example.com"]);
            run(dir.path(), ["config", "user.name", "Test User"]);
            fs::write(dir.path().join("README.md"), "# Test\n").unwrap();
            run(dir.path(), ["add", "."]);
            run(dir.path(), ["commit", "-m", "initial"]);
            Self { dir }
        }

        fn path(&self) -> &Path {
            self.dir.path()
        }

        fn client(&self) -> GitClient {
            GitClient::open(self.path()).unwrap().0
        }
    }

    #[test]
    fn merge_base_diff_detects_branch_changes() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("feature.txt"), "hello\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "feature"]);

        let summary = repo
            .client()
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();

        assert_eq!(summary.files.len(), 1);
        assert_eq!(summary.files[0].path, "feature.txt");
        assert_eq!(summary.files[0].status, FileStatus::Added);
    }

    #[test]
    fn exact_diff_supports_two_commits_on_one_branch() {
        let repo = RepoFixture::new();
        let first = run(repo.path(), ["rev-parse", "HEAD"]);
        fs::write(repo.path().join("README.md"), "# Changed\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "change readme"]);
        let second = run(repo.path(), ["rev-parse", "HEAD"]);

        let summary = repo
            .client()
            .diff_summary(DiffSpec {
                base: Endpoint {
                    branch: "master".to_string(),
                    commit: Some(first.trim().to_string()),
                },
                compare: Endpoint {
                    branch: "master".to_string(),
                    commit: Some(second.trim().to_string()),
                },
                mode: DiffMode::Exact,
                rename_detection: true,
            })
            .unwrap();

        assert_eq!(summary.files.len(), 1);
        assert_eq!(summary.files[0].path, "README.md");
        assert_eq!(summary.files[0].status, FileStatus::Modified);
    }

    #[test]
    fn exact_diff_uses_selected_commits_after_branch_tips_move() {
        let repo = RepoFixture::new();
        let base_selected = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("selected.txt"), "selected\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "selected feature"]);
        let compare_selected = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
        fs::write(repo.path().join("later.txt"), "later\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "later feature"]);
        run(repo.path(), ["checkout", "master"]);
        fs::write(repo.path().join("master-later.txt"), "master later\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "later master"]);

        let summary = repo
            .client()
            .diff_summary(DiffSpec {
                base: Endpoint {
                    branch: "master".to_string(),
                    commit: Some(base_selected.clone()),
                },
                compare: Endpoint {
                    branch: "feature".to_string(),
                    commit: Some(compare_selected.clone()),
                },
                mode: DiffMode::Exact,
                rename_detection: true,
            })
            .unwrap();
        let paths: Vec<&str> = summary
            .files
            .iter()
            .map(|file| file.path.as_str())
            .collect();

        assert_eq!(summary.resolved.base_sha, base_selected);
        assert_eq!(summary.resolved.compare_sha, compare_selected);
        assert_eq!(paths, vec!["selected.txt"]);
    }

    #[test]
    fn historical_diff_preview_and_tokens_ignore_worktree_content() {
        let repo = RepoFixture::new();
        let first = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
        fs::write(repo.path().join("README.md"), "selected token\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "selected readme"]);
        let second = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
        fs::write(repo.path().join("README.md"), "dirty ".repeat(100)).unwrap();
        let client = repo.client();

        let summary = client
            .diff_summary(DiffSpec {
                base: Endpoint {
                    branch: "master".to_string(),
                    commit: Some(first),
                },
                compare: Endpoint {
                    branch: "master".to_string(),
                    commit: Some(second),
                },
                mode: DiffMode::Exact,
                rename_detection: true,
            })
            .unwrap();
        let file = summary
            .files
            .iter()
            .find(|file| file.path == "README.md")
            .unwrap();
        let preview = client
            .file_preview(Some(&summary.resolved), Some(file), &file.id)
            .unwrap();

        assert_eq!(file.token_count, estimate_tokens("selected token"));
        assert_eq!(preview.content, "selected token");
        assert_eq!(preview.token_count, estimate_tokens("selected token"));
    }

    #[test]
    fn diff_handles_renames_and_unicode_paths() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::create_dir_all(repo.path().join("src")).unwrap();
        fs::rename(
            repo.path().join("README.md"),
            repo.path().join("src/привет file.md"),
        )
        .unwrap();
        run(repo.path(), ["add", "-A"]);
        run(repo.path(), ["commit", "-m", "rename"]);

        let summary = repo
            .client()
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();

        assert_eq!(summary.files.len(), 1);
        assert_eq!(summary.files[0].path, "src/привет file.md");
        assert_eq!(summary.files[0].old_path.as_deref(), Some("README.md"));
        assert_eq!(summary.files[0].status, FileStatus::Renamed);
    }

    #[test]
    fn project_files_include_untracked_and_exclude_ignored() {
        let repo = RepoFixture::new();
        fs::write(repo.path().join(".gitignore"), "*.log\n").unwrap();
        fs::write(repo.path().join("context.ts"), "export {}\n").unwrap();
        fs::write(repo.path().join("debug.log"), "ignored\n").unwrap();

        let files = repo.client().project_files(&BTreeSet::new()).unwrap();
        let paths: Vec<String> = files.into_iter().map(|file| file.path).collect();

        assert!(paths.contains(&"README.md".to_string()));
        assert!(paths.contains(&"context.ts".to_string()));
        assert!(!paths.contains(&"debug.log".to_string()));
    }

    #[test]
    fn ignore_settings_apply_separately_to_diff_and_project_files() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::create_dir_all(repo.path().join("src")).unwrap();
        fs::write(repo.path().join("src/app.ts"), "export const value = 1;\n").unwrap();
        fs::write(repo.path().join("package-lock.json"), "{}\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "feature"]);
        fs::create_dir_all(repo.path().join("dist")).unwrap();
        fs::write(repo.path().join("dist/generated.js"), "generated\n").unwrap();

        let settings = ReviewSettings {
            diff_ignore_patterns: vec!["package-lock.json".to_string()],
            project_ignore_patterns: vec!["dist".to_string()],
        };
        let client = repo.client();
        let summary = client
            .diff_summary_with_settings(spec("master", "feature", DiffMode::MergeBase), &settings)
            .unwrap();
        let diff_paths: Vec<String> = summary.files.iter().map(|file| file.path.clone()).collect();

        assert_eq!(diff_paths, vec!["src/app.ts".to_string()]);

        let project_paths: Vec<String> = client
            .project_files_with_settings(&BTreeSet::new(), &settings)
            .unwrap()
            .into_iter()
            .map(|file| file.path)
            .collect();

        assert!(project_paths.contains(&"src/app.ts".to_string()));
        assert!(!project_paths.contains(&"dist/generated.js".to_string()));
    }

    #[test]
    fn changed_files_include_stats_and_token_estimates() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("README.md"), "# Changed\nextra\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "change readme"]);

        let summary = repo
            .client()
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();
        let file = &summary.files[0];

        assert_eq!(file.additions, Some(2));
        assert_eq!(file.deletions, Some(1));
        assert!(file.token_count > 0);
        assert_eq!(file.token_label, format_tokens(file.token_count));
    }

    #[test]
    fn changed_file_token_estimate_uses_committed_blob_size() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("README.md"), "source-size\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "source size"]);
        fs::write(repo.path().join("README.md"), "dirty ".repeat(200)).unwrap();

        let summary = repo
            .client()
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();
        let file = &summary.files[0];

        assert_eq!(
            file.token_count,
            estimate_tokens_by_bytes("source-size\n".len() as u64)
        );
    }

    #[test]
    fn file_preview_reads_tracked_and_untracked_project_files() {
        let repo = RepoFixture::new();
        fs::write(
            repo.path().join("context.ts"),
            "export const context = true;\n",
        )
        .unwrap();
        let client = repo.client();

        let tracked = client
            .file_preview(
                None,
                None,
                &FileId {
                    repo_id: client.repo_id().to_string(),
                    path: "README.md".to_string(),
                },
            )
            .unwrap();
        let untracked = client
            .file_preview(
                None,
                None,
                &FileId {
                    repo_id: client.repo_id().to_string(),
                    path: "context.ts".to_string(),
                },
            )
            .unwrap();

        assert!(tracked.content.contains("# Test"));
        assert!(untracked.content.contains("context = true"));
        assert!(!tracked.is_too_large);
        assert!(!untracked.is_too_large);
    }

    #[test]
    fn file_preview_returns_large_file_fallback() {
        let repo = RepoFixture::new();
        fs::write(
            repo.path().join("large.txt"),
            "x".repeat(MAX_DIFF_CONTENT_BYTES + 1),
        )
        .unwrap();
        let client = repo.client();

        let preview = client
            .file_preview(
                None,
                None,
                &FileId {
                    repo_id: client.repo_id().to_string(),
                    path: "large.txt".to_string(),
                },
            )
            .unwrap();

        assert!(preview.is_too_large);
        assert_eq!(preview.content, "");
        assert_eq!(preview.token_count, 0);
    }

    #[test]
    fn historical_file_diff_skips_large_blob_content() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(
            repo.path().join("large.txt"),
            "x".repeat(MAX_DIFF_CONTENT_BYTES + 1),
        )
        .unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "large file"]);
        let client = repo.client();
        let summary = client
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();
        let file = summary
            .files
            .iter()
            .find(|file| file.path == "large.txt")
            .unwrap();

        let diff = client.file_diff(&summary.resolved, file).unwrap();

        assert!(diff.is_too_large);
        assert!(diff.new_content.is_none());
    }

    #[test]
    fn project_files_for_rev_use_source_tree_not_worktree() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("source.txt"), "source\n").unwrap();
        fs::write(repo.path().join("sized.txt"), "12345678").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "source tree"]);
        let source_rev = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
        fs::write(repo.path().join("worktree-only.txt"), "dirty\n").unwrap();
        fs::write(repo.path().join("sized.txt"), "x".repeat(400)).unwrap();
        let client = repo.client();

        let files = client
            .project_files_for_rev_with_settings(
                &BTreeSet::new(),
                &source_rev,
                &ReviewSettings::default(),
            )
            .unwrap();
        let paths: Vec<&str> = files.iter().map(|file| file.path.as_str()).collect();
        let sized = files.iter().find(|file| file.path == "sized.txt").unwrap();

        assert!(paths.contains(&"source.txt"));
        assert!(!paths.contains(&"worktree-only.txt"));
        assert_eq!(sized.token_count, estimate_tokens_by_bytes(8));
    }

    #[test]
    fn prompt_context_uses_source_revision_not_dirty_worktree() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("context.txt"), "source context\n").unwrap();
        fs::write(repo.path().join("change.txt"), "source change\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "source context"]);
        fs::write(repo.path().join("context.txt"), "dirty context\n").unwrap();
        let client = repo.client();
        let summary = client
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();
        let diff_files = summary.files.clone();

        let prompt = client
            .build_review_prompt(
                &summary.resolved,
                "Review.",
                &diff_files,
                &["context.txt".to_string()],
            )
            .unwrap();

        assert!(prompt.contains("source context"));
        assert!(!prompt.contains("dirty context"));
    }

    #[test]
    fn prompt_template_replaces_placeholders_and_requires_changed_files() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("change.txt"), "source change\n").unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "source change"]);
        let client = repo.client();
        let summary = client
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();
        let diff_files = summary.files.clone();

        let prompt = client
            .build_review_prompt_with_template(
                &summary.resolved,
                "Extra instruction.",
                "I={{instructions}}\nF={{changed_files}}",
                &diff_files,
                &[],
            )
            .unwrap();
        let invalid = client.build_review_prompt_with_template(
            &summary.resolved,
            "Extra instruction.",
            "{{instructions}}",
            &diff_files,
            &[],
        );

        assert!(prompt.contains("Extra instruction."));
        assert!(prompt.contains("change.txt"));
        assert!(invalid.is_err());
    }

    #[test]
    fn prompt_build_respects_preview_limit_and_reports_truncation() {
        let repo = RepoFixture::new();
        run(repo.path(), ["checkout", "-b", "feature"]);
        fs::write(repo.path().join("big.txt"), "0123456789\n".repeat(200)).unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", "big prompt"]);
        let client = repo.client();
        let summary = client
            .diff_summary(spec("master", "feature", DiffMode::MergeBase))
            .unwrap();

        let built = client
            .build_review_prompt_with_template_and_options(
                &summary.resolved,
                "Review.",
                "{{instructions}}\n{{changed_files}}",
                &summary.files,
                &[],
                PromptBuildOptions {
                    preview_limit_bytes: Some(1200),
                    max_prompt_bytes: None,
                },
            )
            .unwrap();

        assert!(built.bytes <= 1200);
        assert!(built.truncated);
        assert!(!built.warnings.is_empty());
    }

    #[test]
    fn selection_op_accepts_frontend_camel_case_payload() {
        let payload = serde_json::json!({
            "type": "toggle",
            "fileId": {
                "repoId": "repo",
                "path": "src/app.ts"
            }
        });
        let op: SelectionOp = serde_json::from_value(payload).unwrap();

        match op {
            SelectionOp::Toggle { file_id } => {
                assert_eq!(file_id.repo_id, "repo");
                assert_eq!(file_id.path, "src/app.ts");
            }
            _ => panic!("expected toggle op"),
        }
    }

    #[test]
    fn selection_reconcile_marks_stale_without_unchecking() {
        let repo_id = "repo".to_string();
        let keep = FileId {
            repo_id: repo_id.clone(),
            path: "keep.ts".to_string(),
        };
        let removed = FileId {
            repo_id,
            path: "removed.ts".to_string(),
        };
        let mut selection = SelectionState::default();
        selection.apply(SelectionOp::SetMany {
            file_ids: vec![keep.clone(), removed.clone()],
            selected: true,
        });

        let snapshot = selection.reconcile(vec![keep.clone()]);

        assert!(snapshot.selected.contains(&keep));
        assert!(snapshot.selected.contains(&removed));
        assert!(snapshot.stale_selected.contains(&removed));
    }

    #[test]
    fn selection_replace_selected_clears_old_and_stale_entries() {
        let repo_id = "repo".to_string();
        let old = FileId {
            repo_id: repo_id.clone(),
            path: "old.ts".to_string(),
        };
        let new = FileId {
            repo_id,
            path: "new.ts".to_string(),
        };
        let mut selection = SelectionState::default();
        selection.apply(SelectionOp::Set {
            file_id: old.clone(),
            selected: true,
        });
        selection.reconcile(Vec::<FileId>::new());

        let snapshot = selection.replace_selected(vec![new.clone()]);

        assert_eq!(snapshot.selected, vec![new]);
        assert!(snapshot.stale_selected.is_empty());
        assert!(!snapshot.selected.contains(&old));
    }

    fn spec(base: &str, compare: &str, mode: DiffMode) -> DiffSpec {
        DiffSpec {
            base: Endpoint {
                branch: base.to_string(),
                commit: None,
            },
            compare: Endpoint {
                branch: compare.to_string(),
                commit: None,
            },
            mode,
            rename_detection: true,
        }
    }

    fn run<I, S>(cwd: &Path, args: I) -> String
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let output = Command::new("git")
            .arg("-C")
            .arg(cwd)
            .args(args)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8_lossy(&output.stdout).to_string()
    }
}
