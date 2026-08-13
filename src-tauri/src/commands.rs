use crate::models::*;
use crate::storage;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn root(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let root = storage::library_root(&dir);
    storage::ensure_library(&root)?;
    Ok(root)
}

fn parse_kind(kind: &str) -> Result<WikiKind, String> {
    WikiKind::from_str(kind).ok_or_else(|| format!("Unknown wiki kind: {kind}"))
}

#[tauri::command]
pub fn list_projects(app: AppHandle) -> Result<Vec<ProjectSummary>, String> {
    let root = root(&app)?;
    Ok(storage::load_index(&root)?.projects)
}

#[tauri::command]
pub fn create_project(app: AppHandle, name: String, path: String) -> Result<Project, String> {
    let root = root(&app)?;
    let project = PathBuf::from(path.trim());
    storage::create_project(&root, &name, &project)
}

#[tauri::command]
pub fn open_project(app: AppHandle, path: String) -> Result<Project, String> {
    let root = root(&app)?;
    let project = PathBuf::from(path.trim());
    let project = storage::open_project(&root, &project)?;
    storage::migrate_chapter_filenames(&root, &project.id)?;
    storage::migrate_wiki_filenames(&root, &project.id)?;
    Ok(project)
}

#[tauri::command]
pub fn rename_project(app: AppHandle, project_id: String, name: String) -> Result<Project, String> {
    let root = root(&app)?;
    storage::rename_project(&root, &project_id, &name)
}

#[tauri::command]
pub fn set_project_cover(
    app: AppHandle,
    project_id: String,
    side: String,
    source_path: Option<String>,
) -> Result<Project, String> {
    let root = root(&app)?;
    storage::set_project_cover(
        &root,
        &project_id,
        &side,
        source_path.as_deref(),
    )
}

#[tauri::command]
pub fn set_plot_summary(
    app: AppHandle,
    project_id: String,
    plot_summary: String,
) -> Result<Project, String> {
    let root = root(&app)?;
    storage::set_plot_summary(&root, &project_id, &plot_summary)
}

#[tauri::command]
pub fn delete_project(app: AppHandle, project_id: String) -> Result<(), String> {
    let root = root(&app)?;
    storage::delete_project(&root, &project_id)
}

#[tauri::command]
pub fn get_project(app: AppHandle, project_id: String) -> Result<ProjectDetail, String> {
    let root = root(&app)?;
    storage::migrate_chapter_filenames(&root, &project_id)?;
    storage::migrate_wiki_filenames(&root, &project_id)?;
    let project = storage::load_project(&root, &project_id)?;
    let wiki = storage::load_wiki_bundle(&root, &project_id)?;
    Ok(ProjectDetail { project, wiki })
}

#[tauri::command]
pub fn create_chapter(
    app: AppHandle,
    project_id: String,
    title: String,
) -> Result<ChapterContent, String> {
    let root = root(&app)?;
    storage::create_chapter(&root, &project_id, &title)
}

#[tauri::command]
pub fn get_chapter(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
) -> Result<ChapterContent, String> {
    let root = root(&app)?;
    storage::load_chapter(&root, &project_id, &chapter_id)
}

#[tauri::command]
pub fn save_chapter_markdown(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    markdown: String,
) -> Result<(), String> {
    let root = root(&app)?;
    storage::save_chapter_markdown(&root, &project_id, &chapter_id, &markdown)
}

#[tauri::command]
pub fn update_chapter_meta(
    app: AppHandle,
    project_id: String,
    meta: ChapterMeta,
) -> Result<ChapterMeta, String> {
    let root = root(&app)?;
    storage::update_chapter_meta(&root, &project_id, meta)
}

#[tauri::command]
pub fn reorder_chapters(
    app: AppHandle,
    project_id: String,
    chapter_ids: Vec<String>,
) -> Result<Project, String> {
    let root = root(&app)?;
    storage::reorder_chapters(&root, &project_id, &chapter_ids)
}

#[tauri::command]
pub fn delete_chapter(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
) -> Result<(), String> {
    let root = root(&app)?;
    storage::delete_chapter(&root, &project_id, &chapter_id)
}

#[tauri::command]
pub fn create_wiki_entry(
    app: AppHandle,
    project_id: String,
    kind: String,
    name: String,
) -> Result<WikiEntry, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::create_wiki_entry(&root, &project_id, kind, &name)
}

#[tauri::command]
pub fn get_wiki_entry(
    app: AppHandle,
    project_id: String,
    kind: String,
    entry_id: String,
) -> Result<WikiEntry, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::load_wiki_entry(&root, &project_id, &kind, &entry_id)
}

#[tauri::command]
pub fn update_wiki_entry(
    app: AppHandle,
    project_id: String,
    entry: WikiEntry,
) -> Result<WikiEntry, String> {
    let root = root(&app)?;
    storage::update_wiki_entry(&root, &project_id, entry)
}

#[tauri::command]
pub fn delete_wiki_entry(
    app: AppHandle,
    project_id: String,
    kind: String,
    entry_id: String,
) -> Result<(), String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::delete_wiki_entry(&root, &project_id, &kind, &entry_id)
}

#[tauri::command]
pub fn list_wiki(
    app: AppHandle,
    project_id: String,
) -> Result<WikiBundle, String> {
    let root = root(&app)?;
    storage::load_wiki_bundle(&root, &project_id)
}

#[tauri::command]
pub fn add_chapter_object(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    kind: String,
    object_id: String,
    source: String,
) -> Result<ChapterMeta, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::add_chapter_object(&root, &project_id, &chapter_id, kind, &object_id, &source)
}

#[tauri::command]
pub fn remove_chapter_object(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    kind: String,
    object_id: String,
) -> Result<ChapterMeta, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::remove_chapter_object(&root, &project_id, &chapter_id, &kind, &object_id)
}

#[tauri::command]
pub fn set_object_important(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    kind: String,
    object_id: String,
    important: bool,
) -> Result<ChapterMeta, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::set_object_important(
        &root,
        &project_id,
        &chapter_id,
        &kind,
        &object_id,
        important,
    )
}

#[tauri::command]
pub fn set_blob_note(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    kind: String,
    object_id: String,
    note: String,
) -> Result<ChapterMeta, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::set_blob_note(&root, &project_id, &chapter_id, &kind, &object_id, &note)
}

#[tauri::command]
pub fn get_appearances(
    app: AppHandle,
    project_id: String,
    kind: String,
    object_id: String,
) -> Result<Vec<AppearanceNode>, String> {
    let root = root(&app)?;
    let kind = parse_kind(&kind)?;
    storage::appearances_for(&root, &project_id, &kind, &object_id)
}

#[tauri::command]
pub fn run_autodiscover(
    app: AppHandle,
    project_id: String,
) -> Result<Vec<AutodiscoverResult>, String> {
    let root = root(&app)?;
    storage::autodiscover(&root, &project_id)
}

#[tauri::command]
pub fn import_image(
    app: AppHandle,
    project_id: String,
    source_path: String,
) -> Result<String, String> {
    let root = root(&app)?;
    storage::import_image(&root, &project_id, &source_path)
}

#[tauri::command]
pub fn get_image_data_url(
    app: AppHandle,
    project_id: String,
    filename: String,
) -> Result<String, String> {
    let root = root(&app)?;
    storage::read_image_data_url(&root, &project_id, &filename)
}

#[tauri::command]
pub fn library_path(app: AppHandle) -> Result<String, String> {
    let root = root(&app)?;
    Ok(root.display().to_string())
}

#[tauri::command]
pub fn get_default_backup_dir(app: AppHandle, project_id: String) -> Result<String, String> {
    let root = root(&app)?;
    Ok(crate::backup::default_backup_dir(&root, &project_id)
        .display()
        .to_string())
}

#[tauri::command]
pub fn update_backup_settings(
    app: AppHandle,
    project_id: String,
    settings: BackupSettings,
) -> Result<BackupSettings, String> {
    let root = root(&app)?;
    crate::backup::update_backup_settings(&root, &project_id, settings)
}

#[tauri::command]
pub fn run_backup(app: AppHandle, project_id: String) -> Result<BackupResult, String> {
    let root = root(&app)?;
    crate::backup::run_backup(&root, &project_id)
}

#[tauri::command]
pub fn list_projects_due_for_backup(app: AppHandle) -> Result<Vec<String>, String> {
    let root = root(&app)?;
    crate::backup::projects_due_for_backup(&root)
}

#[tauri::command]
pub fn get_coappearance_graph(
    app: AppHandle,
    project_id: String,
) -> Result<CoappearanceGraph, String> {
    let root = root(&app)?;
    storage::coappearance_graph(&root, &project_id)
}

#[tauri::command]
pub fn list_todos(app: AppHandle, project_id: String) -> Result<Vec<TodoItem>, String> {
    let root = root(&app)?;
    storage::list_todos(&root, &project_id)
}

#[tauri::command]
pub fn list_todos_for(
    app: AppHandle,
    project_id: String,
    kind: String,
    target_id: String,
) -> Result<Vec<TodoItem>, String> {
    let root = root(&app)?;
    let kind = TodoTargetKind::from_str(&kind)
        .ok_or_else(|| format!("Unknown todo target kind: {kind}"))?;
    storage::list_todos_for(&root, &project_id, &kind, &target_id)
}

#[tauri::command]
pub fn create_todo(
    app: AppHandle,
    project_id: String,
    title: String,
) -> Result<TodoItem, String> {
    let root = root(&app)?;
    storage::create_todo(&root, &project_id, &title)
}

#[tauri::command]
pub fn update_todo(
    app: AppHandle,
    project_id: String,
    todo: TodoItem,
) -> Result<TodoItem, String> {
    let root = root(&app)?;
    storage::update_todo(&root, &project_id, todo)
}

#[tauri::command]
pub fn delete_todo(
    app: AppHandle,
    project_id: String,
    todo_id: String,
) -> Result<(), String> {
    let root = root(&app)?;
    storage::delete_todo(&root, &project_id, &todo_id)
}

#[tauri::command]
pub fn list_chapter_notes(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
) -> Result<Vec<ChapterNote>, String> {
    let root = root(&app)?;
    storage::list_chapter_notes(&root, &project_id, &chapter_id)
}

#[tauri::command]
pub fn create_chapter_note(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    body: String,
) -> Result<ChapterNote, String> {
    let root = root(&app)?;
    storage::create_chapter_note(&root, &project_id, &chapter_id, &body)
}

#[tauri::command]
pub fn update_chapter_note(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    note_id: String,
    body: String,
) -> Result<ChapterNote, String> {
    let root = root(&app)?;
    storage::update_chapter_note(&root, &project_id, &chapter_id, &note_id, &body)
}

#[tauri::command]
pub fn delete_chapter_note(
    app: AppHandle,
    project_id: String,
    chapter_id: String,
    note_id: String,
) -> Result<(), String> {
    let root = root(&app)?;
    storage::delete_chapter_note(&root, &project_id, &chapter_id, &note_id)
}
