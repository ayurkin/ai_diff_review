use super::*;
use std::{ffi::OsStr, fs, path::Path, process::Command};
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
fn get_commit_reads_old_commit_outside_loaded_page() {
    let repo = RepoFixture::new();
    let initial = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    for index in 0..3 {
        fs::write(repo.path().join("README.md"), format!("# Test {index}\n")).unwrap();
        run(repo.path(), ["add", "."]);
        run(repo.path(), ["commit", "-m", &format!("change {index}")]);
    }

    let commit = repo.client().get_commit(&initial).unwrap();

    assert_eq!(commit.sha, initial);
    assert_eq!(commit.subject, "initial");
}

#[test]
fn list_refs_orders_newest_commits_first() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "old-work"]);
    fs::write(repo.path().join("old.txt"), "old\n").unwrap();
    run(repo.path(), ["add", "."]);
    commit_with_time(repo.path(), "old branch", 4_102_444_800);

    run(repo.path(), ["checkout", "master"]);
    run(repo.path(), ["checkout", "-b", "new-work"]);
    fs::write(repo.path().join("new.txt"), "new\n").unwrap();
    run(repo.path(), ["add", "."]);
    commit_with_time(repo.path(), "new branch", 4_102_444_900);

    let refs = repo.client().list_refs().unwrap();
    let names: Vec<&str> = refs
        .iter()
        .map(|reference| reference.name.as_str())
        .collect();

    assert_eq!(names[0], "new-work");
    assert_eq!(names[1], "old-work");
    assert!(refs[0].last_commit_timestamp.unwrap() > refs[1].last_commit_timestamp.unwrap());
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

    assert_eq!(file.token_count, estimate_tokens("selected token\n"));
    assert_eq!(preview.content, "selected token\n");
    assert_eq!(preview.token_count, estimate_tokens("selected token\n"));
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
fn file_patch_truncates_large_git_output() {
    let repo = RepoFixture::new();
    fs::write(
        repo.path().join("large-patch.txt"),
        "left\n".repeat(450_000),
    )
    .unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "large base"]);
    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(
        repo.path().join("large-patch.txt"),
        "right\n".repeat(450_000),
    )
    .unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "large feature"]);
    let client = repo.client();
    let summary = client
        .diff_summary(spec("master", "feature", DiffMode::MergeBase))
        .unwrap();
    let file = file_by_path(&summary, "large-patch.txt");

    let patch = client.file_patch(&summary.resolved, file).unwrap();

    assert!(patch.contains("[ai-review: patch output truncated at "));
    assert!(patch.len() < MAX_PATCH_BYTES + 128);
}

#[test]
fn file_diff_content_status_and_stats_match_git_endpoints() {
    let repo = RepoFixture::new();
    fs::write(repo.path().join("delete.txt"), "delete base\n").unwrap();
    fs::write(repo.path().join("rename-old.txt"), "rename base\n").unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "base files"]);
    let left = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();

    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(repo.path().join("README.md"), "# Test\nmodified\n").unwrap();
    fs::write(repo.path().join("added.txt"), "added right\n").unwrap();
    fs::remove_file(repo.path().join("delete.txt")).unwrap();
    fs::rename(
        repo.path().join("rename-old.txt"),
        repo.path().join("rename-new.txt"),
    )
    .unwrap();
    run(repo.path(), ["add", "-A"]);
    run(repo.path(), ["commit", "-m", "change files"]);
    let right = run(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();

    fs::write(repo.path().join("README.md"), "dirty worktree\n").unwrap();
    let client = repo.client();
    let summary = client
        .diff_summary(DiffSpec {
            base: Endpoint {
                branch: "master".to_string(),
                commit: Some(left.clone()),
            },
            compare: Endpoint {
                branch: "feature".to_string(),
                commit: Some(right.clone()),
            },
            mode: DiffMode::Exact,
            rename_detection: true,
        })
        .unwrap();

    let modified = file_by_path(&summary, "README.md");
    assert_eq!(modified.status, FileStatus::Modified);
    assert_eq!(modified.additions, Some(1));
    assert_eq!(modified.deletions, Some(0));
    assert_eq!(
        run(
            repo.path(),
            ["diff", "--name-status", &left, &right, "--", "README.md"]
        )
        .trim(),
        "M\tREADME.md"
    );
    assert_eq!(
        run(
            repo.path(),
            ["diff", "--numstat", &left, &right, "--", "README.md"]
        )
        .trim(),
        "1\t0\tREADME.md"
    );
    let modified_diff = client.file_diff(&summary.resolved, modified).unwrap();
    assert_eq!(
        modified_diff.old_content.as_deref(),
        Some(git_show(repo.path(), &left, "README.md").as_str())
    );
    assert_eq!(
        modified_diff.new_content.as_deref(),
        Some(git_show(repo.path(), &right, "README.md").as_str())
    );
    assert_ne!(
        modified_diff.new_content.as_deref(),
        Some("dirty worktree\n")
    );

    let added = file_by_path(&summary, "added.txt");
    assert_eq!(added.status, FileStatus::Added);
    let added_diff = client.file_diff(&summary.resolved, added).unwrap();
    assert!(added_diff.old_content.is_none());
    assert_eq!(
        added_diff.new_content.as_deref(),
        Some(git_show(repo.path(), &right, "added.txt").as_str())
    );

    let deleted = file_by_path(&summary, "delete.txt");
    assert_eq!(deleted.status, FileStatus::Deleted);
    let deleted_diff = client.file_diff(&summary.resolved, deleted).unwrap();
    assert_eq!(
        deleted_diff.old_content.as_deref(),
        Some(git_show(repo.path(), &left, "delete.txt").as_str())
    );
    assert!(deleted_diff.new_content.is_none());

    let renamed = file_by_path(&summary, "rename-new.txt");
    assert_eq!(renamed.status, FileStatus::Renamed);
    assert_eq!(renamed.old_path.as_deref(), Some("rename-old.txt"));
    let renamed_diff = client.file_diff(&summary.resolved, renamed).unwrap();
    assert_eq!(
        renamed_diff.old_content.as_deref(),
        Some(git_show(repo.path(), &left, "rename-old.txt").as_str())
    );
    assert_eq!(
        renamed_diff.new_content.as_deref(),
        Some(git_show(repo.path(), &right, "rename-new.txt").as_str())
    );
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
fn prompt_defaults_to_patch_only_for_modified_files() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(
        repo.path().join("README.md"),
        "# Test\nmodified result only\n",
    )
    .unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "modify readme"]);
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
            PromptBuildOptions::default(),
        )
        .unwrap();

    assert!(built.prompt.contains("<diff_patch>"));
    assert!(built.prompt.contains("+modified result only"));
    assert!(!built.prompt.contains("<content_compare>"));
}

#[test]
fn prompt_can_include_result_content_for_modified_files() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(
        repo.path().join("README.md"),
        "# Test\nmodified result content\n",
    )
    .unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "modify readme"]);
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
                changed_files_content: PromptChangedFilesContent::PatchAndResult,
                ..PromptBuildOptions::default()
            },
        )
        .unwrap();

    assert!(built.prompt.contains("<content_compare>"));
    assert!(built.prompt.contains("modified result content"));
}

#[test]
fn prompt_keeps_quotes_readable_in_patch_and_result_content() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(
        repo.path().join("Dockerfile"),
        [
            "FROM python:3.12-slim",
            "RUN echo \"<ready>&safe\"",
            "CMD [\"uv\", \"run\", \"uvicorn\"]",
            "",
        ]
        .join("\n"),
    )
    .unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "add dockerfile"]);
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
                changed_files_content: PromptChangedFilesContent::PatchAndResult,
                ..PromptBuildOptions::default()
            },
        )
        .unwrap();

    assert!(built.prompt.contains("CMD [\"uv\", \"run\", \"uvicorn\"]"));
    assert!(built.prompt.contains("RUN echo \"&lt;ready&gt;&amp;safe\""));
    assert!(!built.prompt.contains("&quot;"));
}

#[test]
fn prompt_instructions_keep_user_text_readable() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(repo.path().join("change.txt"), "changed").unwrap();
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "change"]);
    let client = repo.client();
    let summary = client
        .diff_summary(spec("master", "feature", DiffMode::MergeBase))
        .unwrap();

    let prompt = client
        .build_review_prompt_with_template(
            &summary.resolved,
            "Check DDL: CREATE TABLE <orders>;",
            "{{instructions}}\n{{changed_files}}",
            &summary.files,
            &[],
        )
        .unwrap();

    assert!(prompt.contains("CREATE TABLE <orders>;"));
    assert!(!prompt.contains("CREATE TABLE &lt;orders&gt;;"));
}

#[test]
fn prompt_build_has_no_default_total_prompt_limit() {
    let repo = RepoFixture::new();
    run(repo.path(), ["checkout", "-b", "feature"]);
    let large_content = "0123456789abcdef\n".repeat(28_000);
    let mut context_paths = Vec::new();
    for index in 0..12 {
        let path = format!("context-{index}.txt");
        fs::write(repo.path().join(&path), &large_content).unwrap();
        context_paths.push(path);
    }
    run(repo.path(), ["add", "."]);
    run(repo.path(), ["commit", "-m", "large context"]);
    let client = repo.client();
    let summary = client
        .diff_summary(spec("master", "feature", DiffMode::MergeBase))
        .unwrap();

    let built = client
        .build_review_prompt_with_template_and_options(
            &summary.resolved,
            "Review.",
            "{{instructions}}\n{{supplementary_files}}\n{{changed_files}}",
            &[],
            &context_paths,
            PromptBuildOptions::default(),
        )
        .unwrap();

    assert!(built.prompt.len() > DEFAULT_MAX_PROMPT_BYTES);
    assert!(!built.truncated);
    assert!(built.warnings.is_empty());
}

#[test]
fn prompt_build_respects_explicit_max_prompt_limit_and_reports_truncation() {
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
                max_prompt_bytes: Some(1200),
                ..PromptBuildOptions::default()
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

fn file_by_path<'a>(summary: &'a DiffSummary, path: &str) -> &'a FileChange {
    summary
        .files
        .iter()
        .find(|file| file.path == path)
        .unwrap_or_else(|| panic!("missing diff file {path}"))
}

fn git_show(cwd: &Path, rev: &str, path: &str) -> String {
    run(cwd, ["show".to_string(), format!("{rev}:{path}")])
}

fn commit_with_time(cwd: &Path, message: &str, timestamp: i64) {
    let date = format!("@{timestamp} +0000");
    let output = Command::new("git")
        .arg("-C")
        .arg(cwd)
        .env("GIT_AUTHOR_DATE", &date)
        .env("GIT_COMMITTER_DATE", &date)
        .args(["commit", "-m", message])
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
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
