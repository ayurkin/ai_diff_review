use serde_json::Value;
use std::ffi::OsStr;
use std::fs;
use std::path::Path;
use std::process::{Command, Output};
use tempfile::TempDir;

struct RepoFixture {
    dir: TempDir,
}

impl RepoFixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        git(dir.path(), ["init"]);
        git(dir.path(), ["config", "user.email", "test@example.com"]);
        git(dir.path(), ["config", "user.name", "Test User"]);
        fs::write(dir.path().join("README.md"), "# Test\n").unwrap();
        git(dir.path(), ["add", "."]);
        git(dir.path(), ["commit", "-m", "initial"]);
        Self { dir }
    }

    fn path(&self) -> &Path {
        self.dir.path()
    }

    fn cli<I, S>(&self, args: I) -> Value
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let output = cli(self.path(), args);
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        serde_json::from_slice(&output.stdout).unwrap()
    }
}

#[test]
fn diff_left_right_shortcut_returns_exact_selected_range() {
    let repo = RepoFixture::new();
    let left = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    fs::write(repo.path().join("exact.txt"), "exact\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "exact selected"]);
    let right = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    fs::write(repo.path().join("later.txt"), "later\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "later"]);

    let summary = repo.cli([
        "diff",
        repo.path().to_str().unwrap(),
        "--left",
        left.as_str(),
        "--right",
        right.as_str(),
    ]);
    let paths = file_paths(&summary);

    assert_eq!(summary["resolved"]["leftRev"], left);
    assert_eq!(summary["resolved"]["rightRev"], right);
    assert_eq!(paths, vec!["exact.txt"]);
}

#[test]
fn diff_base_head_merge_base_matches_branch_review() {
    let repo = RepoFixture::new();
    git(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(repo.path().join("feature.txt"), "feature\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "feature"]);
    git(repo.path(), ["checkout", "master"]);
    fs::write(repo.path().join("master.txt"), "master\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "master"]);

    let summary = repo.cli([
        "diff",
        repo.path().to_str().unwrap(),
        "--base",
        "master",
        "--head",
        "feature",
        "--mode",
        "merge-base",
    ]);
    let paths = file_paths(&summary);

    assert_eq!(paths, vec!["feature.txt"]);
}

#[test]
fn diff_branch_commit_flags_resolve_selected_commits() {
    let repo = RepoFixture::new();
    let base_selected = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    git(repo.path(), ["checkout", "-b", "feature"]);
    fs::write(repo.path().join("selected.txt"), "selected\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "selected feature"]);
    let compare_selected = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    fs::write(repo.path().join("later.txt"), "later\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "later feature"]);
    git(repo.path(), ["checkout", "master"]);
    fs::write(repo.path().join("master-later.txt"), "master later\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "later master"]);

    let summary = repo.cli([
        "diff",
        repo.path().to_str().unwrap(),
        "--base",
        "master",
        "--base-commit",
        base_selected.as_str(),
        "--compare",
        "feature",
        "--compare-commit",
        compare_selected.as_str(),
        "--mode",
        "exact",
    ]);
    let paths = file_paths(&summary);

    assert_eq!(summary["resolved"]["baseSha"], base_selected);
    assert_eq!(summary["resolved"]["compareSha"], compare_selected);
    assert_eq!(paths, vec!["selected.txt"]);
}

#[test]
fn commits_are_newest_first() {
    let repo = RepoFixture::new();
    fs::write(repo.path().join("second.txt"), "second\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "second"]);
    fs::write(repo.path().join("third.txt"), "third\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "third"]);

    let page = repo.cli(["commits", repo.path().to_str().unwrap(), "master"]);
    let subjects: Vec<&str> = page["commits"]
        .as_array()
        .unwrap()
        .iter()
        .take(3)
        .map(|commit| commit["subject"].as_str().unwrap())
        .collect();

    assert_eq!(subjects, vec!["third", "second", "initial"]);
}

#[test]
fn diff_rejects_ambiguous_endpoint_forms() {
    let repo = RepoFixture::new();
    let left = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();
    fs::write(repo.path().join("right.txt"), "right\n").unwrap();
    git(repo.path(), ["add", "."]);
    git(repo.path(), ["commit", "-m", "right"]);
    let right = git(repo.path(), ["rev-parse", "HEAD"]).trim().to_string();

    let output = cli(
        repo.path(),
        [
            "diff",
            repo.path().to_str().unwrap(),
            "--left",
            left.as_str(),
            "--right",
            right.as_str(),
            "--base",
            "master",
        ],
    );

    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("cannot be mixed"));
}

fn file_paths(summary: &Value) -> Vec<&str> {
    summary["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|file| file["path"].as_str().unwrap())
        .collect()
}

fn cli<I, S>(repo: &Path, args: I) -> Output
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    Command::new(env!("CARGO_BIN_EXE_review-cli"))
        .current_dir(repo)
        .args(args)
        .output()
        .unwrap()
}

fn git<I, S>(cwd: &Path, args: I) -> String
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
