use crate::models::*;
use super::library::{project_dir, touch_project};
use super::util::{new_id, now, read_json, write_json};
use std::fs;
use std::path::{Path, PathBuf};

fn todos_dir(root: &Path, project_id: &str) -> PathBuf {
    project_dir(root, project_id).join("todos")
}

fn todo_path(root: &Path, project_id: &str, id: &str) -> PathBuf {
    todos_dir(root, project_id).join(format!("{id}.json"))
}

pub fn list_todos(root: &Path, project_id: &str) -> Result<Vec<TodoItem>, String> {
    let dir = todos_dir(root, project_id);
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        return Ok(Vec::new());
    }
    let mut items: Vec<TodoItem> = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            items.push(read_json(&path)?);
        }
    }
    items.sort_by(|a, b| {
        b.updated_at
            .cmp(&a.updated_at)
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
    Ok(items)
}

pub fn list_todos_for(
    root: &Path,
    project_id: &str,
    kind: &TodoTargetKind,
    target_id: &str,
) -> Result<Vec<TodoItem>, String> {
    let mut items = list_todos(root, project_id)?;
    items.retain(|t| {
        t.assignments
            .iter()
            .any(|a| &a.kind == kind && a.id == target_id)
    });
    Ok(items)
}

pub fn create_todo(root: &Path, project_id: &str, title: &str) -> Result<TodoItem, String> {
    fs::create_dir_all(todos_dir(root, project_id)).map_err(|e| e.to_string())?;
    let ts = now();
    let item = TodoItem {
        id: new_id(),
        title: title.trim().to_string(),
        notes: String::new(),
        done: false,
        tags: Vec::new(),
        assignments: Vec::new(),
        created_at: ts.clone(),
        updated_at: ts,
    };
    write_json(&todo_path(root, project_id, &item.id), &item)?;
    touch_project(root, project_id)?;
    Ok(item)
}

pub fn update_todo(root: &Path, project_id: &str, mut item: TodoItem) -> Result<TodoItem, String> {
    item.updated_at = now();
    write_json(&todo_path(root, project_id, &item.id), &item)?;
    touch_project(root, project_id)?;
    Ok(item)
}

pub fn delete_todo(root: &Path, project_id: &str, todo_id: &str) -> Result<(), String> {
    let path = todo_path(root, project_id, todo_id);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    touch_project(root, project_id)?;
    Ok(())
}
