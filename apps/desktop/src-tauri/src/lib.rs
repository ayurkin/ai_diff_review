use review_core::{
    split_selected_paths, CommitPage, DiffSpec, DiffStore, DiffSummary, FileDiff, FileId,
    FilePreview, GitClient, ProjectFile, RepoSnapshot, ReviewSettings, SelectionOp,
    SelectionSnapshot, SelectionState,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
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
fn open_repo(path: String, state: tauri::State<AppState>) -> Result<RepoOpenResult, String> {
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
fn list_refs(
    repo_id: String,
    state: tauri::State<AppState>,
) -> Result<Vec<review_core::RefInfo>, String> {
    with_session(&state, &repo_id, |session| session.git.list_refs()).map_err(to_message)
}

#[tauri::command]
fn list_commits(
    repo_id: String,
    rev: String,
    skip: Option<usize>,
    state: tauri::State<AppState>,
) -> Result<CommitPage, String> {
    with_session(&state, &repo_id, |session| {
        session.git.list_commits(&rev, skip.unwrap_or(0), 200)
    })
    .map_err(to_message)
}

#[tauri::command]
fn set_diff_spec(
    repo_id: String,
    spec: DiffSpec,
    settings: Option<ReviewSettings>,
    state: tauri::State<AppState>,
) -> Result<DiffSetResult, String> {
    let mut sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get_mut(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    let previous_diff_paths = session.diff_store.diff_paths();
    let settings = settings.unwrap_or_default();
    let summary = session
        .git
        .diff_summary_with_settings(spec, &settings)
        .map_err(to_message)?;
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
    state: tauri::State<AppState>,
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
fn list_project_files(
    repo_id: String,
    query: ProjectFileQuery,
    settings: Option<ReviewSettings>,
    state: tauri::State<AppState>,
) -> Result<Vec<ProjectFile>, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    let diff_paths = session.diff_store.diff_paths();
    let settings = settings.unwrap_or_default();
    let mut files = session
        .git
        .project_files_with_settings(&diff_paths, &settings)
        .map_err(to_message)?;
    if let Some(query) = query.query.filter(|value| !value.trim().is_empty()) {
        let query = query.to_lowercase();
        files.retain(|file| file.path.to_lowercase().contains(&query));
    }
    if let Some(limit) = query.limit {
        files.truncate(limit);
    }
    Ok(files)
}

#[tauri::command]
fn load_file_diff(
    repo_id: String,
    file_id: FileId,
    state: tauri::State<AppState>,
) -> Result<FileDiff, String> {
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
    session
        .git
        .file_diff(&summary.resolved, &file)
        .map_err(to_message)
}

#[tauri::command]
fn load_file_preview(
    repo_id: String,
    file_id: FileId,
    state: tauri::State<AppState>,
) -> Result<FilePreview, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    let file = session.diff_store.file_by_path(&file_id.path);
    let resolved = session
        .diff_store
        .summary()
        .map(|summary| &summary.resolved);
    session
        .git
        .file_preview(resolved, file.as_ref(), &file_id)
        .map_err(to_message)
}

#[tauri::command]
fn update_selection(
    repo_id: String,
    op: SelectionOp,
    state: tauri::State<AppState>,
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
    state: tauri::State<AppState>,
) -> Result<SelectionSnapshot, String> {
    let sessions = state.sessions.lock().map_err(lock_message)?;
    let session = sessions
        .get(&repo_id)
        .ok_or_else(|| format!("repo session not found: {repo_id}"))?;
    Ok(session.selection.snapshot())
}

#[tauri::command]
fn build_review_context(
    repo_id: String,
    options: BuildReviewContextOptions,
    state: tauri::State<AppState>,
) -> Result<ContextBuildResult, String> {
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
    let (selected_diff_paths, context_paths) = split_selected_paths(selected_paths, &diff_paths);
    let diff_files = session.diff_store.selected_diff_files(&selected_diff_paths);
    let prompt = session
        .git
        .build_review_prompt(
            &summary.resolved,
            &options.instruction,
            &diff_files,
            &context_paths,
        )
        .map_err(to_message)?;
    Ok(ContextBuildResult {
        prompt,
        diff_file_count: diff_files.len(),
        context_file_count: context_paths.len(),
    })
}

fn with_session<T>(
    state: &tauri::State<AppState>,
    repo_id: &str,
    f: impl FnOnce(&RepoSession) -> review_core::Result<T>,
) -> review_core::Result<T> {
    let sessions = state
        .sessions
        .lock()
        .map_err(|_| review_core::ReviewError::Git("app state lock poisoned".to_string()))?;
    let session = sessions.get(repo_id).ok_or_else(|| {
        review_core::ReviewError::Git(format!("repo session not found: {repo_id}"))
    })?;
    f(session)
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
            build_review_context
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
