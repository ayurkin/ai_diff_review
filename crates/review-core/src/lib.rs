use std::collections::{BTreeSet, HashMap};
use std::ffi::OsStr;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

mod error;
mod model;
mod prompt;
mod selection;
mod tokens;

pub use error::{Result, ReviewError};
pub use model::*;
use prompt::{
    append_limited, comparison_xml, escape_xml, prompt_limit, render_prompt_template,
    truncate_with_marker, PromptTemplateParts,
};
pub use prompt::{default_prompt_template, DEFAULT_MAX_PROMPT_BYTES, DEFAULT_PREVIEW_PROMPT_BYTES};
pub use selection::{SelectionOp, SelectionSnapshot, SelectionState};
pub use tokens::{estimate_tokens, estimate_tokens_by_bytes, format_tokens};

const MAX_DIFF_CONTENT_BYTES: usize = 500_000;
const MAX_PATCH_BYTES: usize = 2 * 1024 * 1024;
const GIT_CANDIDATES: [&str; 4] = [
    "/usr/bin/git",
    "/opt/homebrew/bin/git",
    "/usr/local/bin/git",
    "git",
];

struct ParsedDiffFile {
    raw_status: String,
    status: FileStatus,
    old_path: Option<String>,
    path: String,
    stats: DiffStats,
}

struct ObjectSizeRequest {
    rev: String,
    path: String,
}

struct LimitedOutput {
    bytes: Vec<u8>,
    truncated: bool,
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
        let ignore_matcher = IgnoreMatcher::new(&settings.diff_ignore_patterns);
        files.retain(|file| !ignore_matcher.is_ignored(&file.path));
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

        let mut parsed_files = Vec::new();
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
            parsed_files.push(ParsedDiffFile {
                raw_status,
                status,
                old_path,
                path,
                stats: file_stats,
            });
        }

        let token_counts = self.estimate_change_tokens_by_size_batch(resolved, &parsed_files);
        let mut files = parsed_files
            .into_iter()
            .enumerate()
            .map(|(index, parsed)| {
                let token_count = token_counts.get(index).copied().unwrap_or_default();
                FileChange {
                    id: FileId {
                        repo_id: self.repo_id.clone(),
                        path: parsed.path.clone(),
                    },
                    path: parsed.path,
                    old_path: parsed.old_path,
                    status: parsed.status,
                    status_label: parsed.raw_status,
                    additions: parsed.stats.additions,
                    deletions: parsed.stats.deletions,
                    is_binary: parsed.stats.is_binary,
                    token_count,
                    token_label: format_tokens(token_count),
                }
            })
            .collect::<Vec<_>>();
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
        let ignore_matcher = IgnoreMatcher::new(&settings.project_ignore_patterns);
        let mut files: Vec<ProjectFile> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .map(|field| String::from_utf8_lossy(field).to_string())
            .filter(|path| !ignore_matcher.is_ignored(path))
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
        let ignore_matcher = IgnoreMatcher::new(&settings.project_ignore_patterns);
        let mut files: Vec<ProjectFile> = output
            .split(|byte| *byte == 0)
            .filter(|field| !field.is_empty())
            .filter_map(|field| parse_ls_tree_record(&String::from_utf8_lossy(field)))
            .filter(|(path, _)| !ignore_matcher.is_ignored(path))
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
        let patch = self.file_patch(resolved, file)?;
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

    fn file_patch(&self, resolved: &ResolvedDiffSpec, file: &FileChange) -> Result<String> {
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
        let output = self.run_limited(args, MAX_PATCH_BYTES)?;
        let mut patch = String::from_utf8_lossy(&output.bytes).to_string();
        if output.truncated {
            patch.push_str(&format!(
                "\n\n[ai-review: patch output truncated at {} bytes]\n",
                MAX_PATCH_BYTES
            ));
        }
        Ok(patch)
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

    fn estimate_change_tokens_by_size_batch(
        &self,
        resolved: &ResolvedDiffSpec,
        files: &[ParsedDiffFile],
    ) -> Vec<u32> {
        let requests = files
            .iter()
            .map(|file| {
                let (rev, object_path) = if file.status == FileStatus::Deleted {
                    (
                        resolved.left_rev.clone(),
                        file.old_path.as_deref().unwrap_or(&file.path).to_string(),
                    )
                } else {
                    (resolved.right_rev.clone(), file.path.clone())
                };
                ObjectSizeRequest {
                    rev,
                    path: object_path,
                }
            })
            .collect::<Vec<_>>();
        self.object_sizes(&requests)
            .unwrap_or_else(|_| vec![None; requests.len()])
            .into_iter()
            .map(|bytes| bytes.map(estimate_tokens_by_bytes).unwrap_or_default())
            .collect()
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

    fn object_sizes(&self, requests: &[ObjectSizeRequest]) -> Result<Vec<Option<u64>>> {
        if requests.is_empty() {
            return Ok(Vec::new());
        }
        let mut child = Self::git_command()
            .arg("-C")
            .arg(&self.root)
            .arg("cat-file")
            .arg("--batch-check=%(objectsize)")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        if let Some(stdin) = child.stdin.as_mut() {
            for request in requests {
                writeln!(stdin, "{}:{}", request.rev, request.path)?;
            }
        }
        let output = child.wait_with_output()?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(ReviewError::Git(stderr));
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut sizes = stdout
            .lines()
            .map(|line| line.trim().parse::<u64>().ok())
            .collect::<Vec<_>>();
        sizes.resize(requests.len(), None);
        Ok(sizes)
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
            let patch = self.file_patch(resolved, file)?;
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
                instructions: instruction.to_string(),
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
                "Prompt was truncated at {} bytes. Select fewer files or reduce context for a full prompt.",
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
        let output = self.run_bytes(["show", &format!("{rev}:{path}")])?;
        Ok(String::from_utf8_lossy(&output).to_string())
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

    fn run_limited<I, S>(&self, args: I, max_bytes: usize) -> Result<LimitedOutput>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        Self::run_at_bytes_limited(&self.root, args, max_bytes)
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
        let output = Self::git_command()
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

    fn run_at_bytes_limited<I, S>(cwd: &Path, args: I, max_bytes: usize) -> Result<LimitedOutput>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let mut child = Self::git_command()
            .arg("-C")
            .arg(cwd)
            .args(args)
            .env("GIT_OPTIONAL_LOCKS", "0")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let mut stdout = child
            .stdout
            .take()
            .ok_or_else(|| std::io::Error::other("failed to capture git stdout"))?;
        let mut bytes = Vec::new();
        let mut truncated = false;
        let mut chunk = [0_u8; 8192];
        loop {
            let read = stdout.read(&mut chunk)?;
            if read == 0 {
                break;
            }
            let remaining = max_bytes.saturating_sub(bytes.len());
            if read > remaining {
                bytes.extend_from_slice(&chunk[..remaining]);
                truncated = true;
                let _ = child.kill();
                break;
            }
            bytes.extend_from_slice(&chunk[..read]);
        }
        drop(stdout);
        let output = child.wait_with_output()?;
        if truncated {
            return Ok(LimitedOutput { bytes, truncated });
        }
        if output.status.success() {
            return Ok(LimitedOutput { bytes, truncated });
        }
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&bytes).trim().to_string();
        Err(ReviewError::Git(if stderr.is_empty() {
            stdout
        } else {
            stderr
        }))
    }

    fn git_command() -> Command {
        Command::new(resolve_git_binary())
    }
}

fn resolve_git_binary() -> &'static str {
    GIT_CANDIDATES
        .iter()
        .copied()
        .find(|candidate| *candidate == "git" || Path::new(candidate).exists())
        .unwrap_or("git")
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

struct IgnoreMatcher {
    globset: Option<globset::GlobSet>,
    plain_segments: Vec<String>,
}

impl IgnoreMatcher {
    fn new(patterns: &[String]) -> Self {
        let mut builder = globset::GlobSetBuilder::new();
        let mut has_globs = false;
        let mut plain_segments = Vec::new();
        for raw_pattern in patterns {
            let pattern = raw_pattern.trim().replace('\\', "/");
            if pattern.is_empty() {
                continue;
            }
            has_globs |= add_glob_pattern(&mut builder, &pattern);
            if !pattern.contains('/') {
                has_globs |= add_glob_pattern(&mut builder, &format!("**/{pattern}"));
            }
            if !contains_glob(&pattern) {
                plain_segments.push(pattern);
            }
        }
        let globset = has_globs.then(|| builder.build().ok()).flatten();
        Self {
            globset,
            plain_segments,
        }
    }

    fn is_ignored(&self, path: &str) -> bool {
        let normalized_path = path.replace('\\', "/");
        if self
            .globset
            .as_ref()
            .is_some_and(|globset| globset.is_match(&normalized_path))
        {
            return true;
        }
        let segments: Vec<&str> = normalized_path.split('/').collect();
        self.plain_segments.iter().any(|pattern| {
            segments.iter().any(|segment| *segment == pattern)
                || normalized_path == *pattern
                || normalized_path.starts_with(&format!("{pattern}/"))
                || normalized_path.ends_with(&format!("/{pattern}"))
        })
    }
}

fn add_glob_pattern(builder: &mut globset::GlobSetBuilder, pattern: &str) -> bool {
    globset::GlobBuilder::new(pattern)
        .literal_separator(true)
        .backslash_escape(false)
        .build()
        .map(|glob| {
            builder.add(glob);
            true
        })
        .unwrap_or(false)
}

fn contains_glob(pattern: &str) -> bool {
    pattern
        .chars()
        .any(|ch| matches!(ch, '*' | '?' | '[' | ']' | '{' | '}'))
}

fn non_empty(value: &str) -> Option<String> {
    (!value.is_empty()).then(|| value.to_string())
}

fn parse_ls_tree_record(record: &str) -> Option<(String, u64)> {
    let (metadata, path) = record.split_once('\t')?;
    let size = metadata.split_whitespace().nth(3)?.parse().unwrap_or(0);
    Some((path.to_string(), size))
}

#[cfg(test)]
mod tests;
