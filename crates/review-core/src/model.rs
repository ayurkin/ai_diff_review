use serde::{Deserialize, Serialize};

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
    #[serde(default)]
    pub changed_files_content: PromptChangedFilesContent,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptBuildOutput {
    pub prompt: String,
    pub bytes: usize,
    pub truncated: bool,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum PromptChangedFilesContent {
    #[default]
    PatchOnly,
    PatchAndResult,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewSettings {
    pub diff_ignore_patterns: Vec<String>,
    pub project_ignore_patterns: Vec<String>,
}
