use review_core::{
    split_selected_paths, CommitPage, DiffSpec, DiffStore, DiffSummary, FileDiff, FileId,
    FilePreview, GitClient, ProjectFile, RepoSnapshot, ReviewSettings, SelectionOp,
    SelectionSnapshot, SelectionState,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Default)]
struct AppState {
    sessions: Mutex<HashMap<String, RepoSession>>,
}

struct RepoSession {
    git: GitClient,
    diff_store: DiffStore,
    selection: SelectionState,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectFileQuery {
    query: Option<String>,
    limit: Option<usize>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BuildReviewContextOptions {
    instruction: String,
    template_body: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RepoOpenResult {
    snapshot: RepoSnapshot,
    selection: SelectionSnapshot,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiffSetResult {
    summary: DiffSummary,
    selection: SelectionSnapshot,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ContextBuildResult {
    prompt: String,
    diff_file_count: usize,
    context_file_count: usize,
}

#[tauri::command]
fn open_repo(path: String, state: tauri::State<'_, AppState>) -> Result<RepoOpenResult, String> {
    let (git, snapshot) = GitClient::open(path).map_err(to_message)?;
    let repo_id = snapshot.repo_id.clone();
    let mut sessions = state.sessions.lock().map_err(lock_message)?;
    let session = RepoSession {
        git,
        diff_store: DiffStore::default(),
        selection: SelectionState::default(),
    };
    let selection = session.selection.snapshot();
    sessions.insert(repo_id, session);
    Ok(RepoOpenResult {
        snapshot,
        selection,
    })
}

#[tauri::command]
async fn list_refs(
    repo_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<review_core::RefInfo>, String> {
    let git = git_for_session(&state, &repo_id)?;
    spawn_git(move || git.list_refs()).await
}

#[tauri::command]
async fn list_commits(
    repo_id: String,
    rev: String,
    skip: Option<usize>,
    state: tauri::State<'_, AppState>,
) -> Result<CommitPage, String> {
    let git = git_for_session(&state, &repo_id)?;
    spawn_git(move || git.list_commits(&rev, skip.unwrap_or(0), 200)).await
}

#[tauri::command]
async fn set_diff_spec(
    repo_id: String,
    spec: DiffSpec,
    settings: Option<ReviewSettings>,
    state: tauri::State<'_, AppState>,
) -> Result<DiffSetResult, String> {
    let (git, previous_diff_paths) = {
        let sessions = state.sessions.lock().map_err(lock_message)?;
        let session = sessions
            .get(&repo_id)
            .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
        (session.git.clone(), session.diff_store.diff_paths())
    };
    let settings = settings.unwrap_or_default();
    let summary = spawn_git(move || git.diff_summary_with_settings(spec, &settings)).await?;

    let mut sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get_mut(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    let file_ids: Vec<FileId> = summary.files.iter().map(|file| file.id.clone()).collect();

    if session.selection.snapshot().selected.is_empty() {
        session.selection.apply(SelectionOp::SetMany {
            file_ids: file_ids.clone(),
            selected: true,
        });
    }
    let mut visible_ids = file_ids;
    visible_ids.extend(
        session
            .selection
            .snapshot()
            .selected
            .into_iter()
            .filter(|file_id| !previous_diff_paths.contains(&file_id.path)),
    );
    let selection = session.selection.reconcile(visible_ids);
    session.diff_store.set_summary(summary.clone());
    Ok(DiffSetResult { summary, selection })
}

#[tauri::command]
fn list_diff_files(
    repo_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<review_core::FileChange>, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    Ok(session
        .diff_store
        .summary()
        .map(|summary| summary.files.clone())
        .unwrap_or_default())
}

#[tauri::command]
async fn list_project_files(
    repo_id: String,
    query: ProjectFileQuery,
    settings: Option<ReviewSettings>,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<ProjectFile>, String> {
    let (git, diff_paths, source_rev) = {
        let sessions = state.sessions.lock().map_err(lock_message)?;
        let session = sessions
            .get(&repo_id)
            .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
        (
            session.git.clone(),
            session.diff_store.diff_paths(),
            session
                .diff_store
                .summary()
                .map(|summary| summary.resolved.right_rev.clone()),
        )
    };
    let settings = settings.unwrap_or_default();
    spawn_git(move || {
        let mut files = if let Some(source_rev) = source_rev {
            git.project_files_for_rev_with_settings(&diff_paths, &source_rev, &settings)?
        } else {
            git.project_files_with_settings(&diff_paths, &settings)?
        };
        if let Some(query) = query.query.filter(|value| !value.trim().is_empty()) {
            let query = query.to_lowercase();
            files.retain(|file| file.path.to_lowercase().contains(&query));
        }
        if let Some(limit) = query.limit {
            files.truncate(limit);
        }
        Ok(files)
    })
    .await
}

#[tauri::command]
async fn load_file_diff(
    repo_id: String,
    file_id: FileId,
    state: tauri::State<'_, AppState>,
) -> Result<FileDiff, String> {
    let (git, resolved, file) = {
        let sessions = state.sessions.lock().map_err(lock_message)?;
        let session = sessions
            .get(&repo_id)
            .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
        let summary = session
            .diff_store
            .summary()
            .ok_or_else(|| "diff spec is not loaded".to_string())?;
        let file = session
            .diff_store
            .file_by_path(&file_id.path)
            .ok_or_else(|| format!("file is not part of current diff: {}", file_id.path))?;
        (session.git.clone(), summary.resolved.clone(), file)
    };
    spawn_git(move || git.file_diff(&resolved, &file)).await
}

#[tauri::command]
async fn load_file_preview(
    repo_id: String,
    file_id: FileId,
    state: tauri::State<'_, AppState>,
) -> Result<FilePreview, String> {
    let (git, file, resolved) = {
        let sessions = state.sessions.lock().map_err(lock_message)?;
        let session = sessions
            .get(&repo_id)
            .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
        (
            session.git.clone(),
            session.diff_store.file_by_path(&file_id.path),
            session
                .diff_store
                .summary()
                .map(|summary| summary.resolved.clone()),
        )
    };
    spawn_git(move || git.file_preview(resolved.as_ref(), file.as_ref(), &file_id)).await
}

#[tauri::command]
fn update_selection(
    repo_id: String,
    op: SelectionOp,
    state: tauri::State<'_, AppState>,
) -> Result<SelectionSnapshot, String> {
    let mut sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get_mut(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    Ok(session.selection.apply(op))
}

#[tauri::command]
fn selection_snapshot(
    repo_id: String,
    state: tauri::State<'_, AppState>,
) -> Result<SelectionSnapshot, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    Ok(session.selection.snapshot())
}

#[tauri::command]
async fn build_review_context(
    repo_id: String,
    options: BuildReviewContextOptions,
    state: tauri::State<'_, AppState>,
) -> Result<ContextBuildResult, String> {
    let (git, resolved, diff_files, context_paths) = {
        let sessions = state.sessions.lock().map_err(lock_message)?;
        let session = sessions
            .get(&repo_id)
            .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
        let summary = session
            .diff_store
            .summary()
            .ok_or_else(|| "diff spec is not loaded".to_string())?;
        let selected_paths = session.selection.selected_paths();
        let diff_paths = session.diff_store.diff_paths();
        let (selected_diff_paths, context_paths) =
            split_selected_paths(selected_paths, &diff_paths);
        let diff_files = session.diff_store.selected_diff_files(&selected_diff_paths);
        (
            session.git.clone(),
            summary.resolved.clone(),
            diff_files,
            context_paths,
        )
    };
    let diff_file_count = diff_files.len();
    let context_file_count = context_paths.len();
    let instruction = options.instruction;
    let prompt = if let Some(template_body) = options.template_body {
        spawn_git(move || {
            git.build_review_prompt_with_template(
                &resolved,
                &instruction,
                &template_body,
                &diff_files,
                &context_paths,
            )
        })
        .await?
    } else {
        spawn_git(move || {
            git.build_review_prompt(&resolved, &instruction, &diff_files, &context_paths)
        })
        .await?
    };
    Ok(ContextBuildResult {
        prompt,
        diff_file_count,
        context_file_count,
    })
}

#[tauri::command]
async fn save_prompt_to_file(path: String, prompt: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || std::fs::write(PathBuf::from(path), prompt))
        .await
        .map_err(|error| error.to_string())?
        .map_err(to_message)
}

fn git_for_session(state: &tauri::State<'_, AppState>, repo_id: &str) -> Result<GitClient, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    Ok(sessions
        .get(repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?
        .git
        .clone())
}

async fn spawn_git<T>(
    f: impl FnOnce() -> review_core::Result<T> + Send + 'static,
) -> Result<T, String>
where
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|error| error.to_string())?
        .map_err(to_message)
}

fn lock_message<T>(_: T) -> String {
    "app state lock poisoned".to_string()
}

fn to_message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            open_repo,
            list_refs,
            list_commits,
            set_diff_spec,
            list_diff_files,
            list_project_files,
            load_file_diff,
            load_file_preview,
            update_selection,
            selection_snapshot,
            build_review_context,
            save_prompt_to_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
