use crate::models::*;
use super::library::{
    load_index, load_project, project_dir, save_project, save_project_touched, touch_project,
};
use super::util::{chapter_filename_for_title, new_id, write_text};
use std::fs;
use std::path::{Path, PathBuf};

fn assert_unique_chapter_title(
    project: &Project,
    title: &str,
    exclude_id: Option<&str>,
) -> Result<(), String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("Chapter title cannot be empty".into());
    }
    let key = title.to_lowercase();
    let filename = chapter_filename_for_title(title)?;
    for ch in &project.chapters {
        if exclude_id == Some(ch.id.as_str()) {
            continue;
        }
        if ch.title.trim().to_lowercase() == key {
            return Err(format!("A chapter titled \"{title}\" already exists"));
        }
        if let Ok(other) = chapter_filename_for_title(&ch.title) {
            if other.eq_ignore_ascii_case(&filename) {
                return Err(format!(
                    "Chapter title \"{title}\" would use the same file as \"{}\"",
                    ch.title
                ));
            }
        }
    }
    Ok(())
}

fn chapters_dir(root: &Path, project_id: &str) -> PathBuf {
    project_dir(root, project_id).join("chapters")
}

fn legacy_chapter_md_path(root: &Path, project_id: &str, chapter_id: &str) -> PathBuf {
    chapters_dir(root, project_id).join(format!("{chapter_id}.md"))
}

fn named_chapter_md_path(root: &Path, project_id: &str, title: &str) -> Result<PathBuf, String> {
    Ok(chapters_dir(root, project_id).join(chapter_filename_for_title(title)?))
}

/// Prefer title-based chapter path; fall back to {id}.md.
pub fn chapter_md_path(root: &Path, project_id: &str, chapter_id: &str) -> PathBuf {
    if let Ok(project) = load_project(root, project_id) {
        if let Some(ch) = project.chapters.iter().find(|c| c.id == chapter_id) {
            if let Ok(named) = named_chapter_md_path(root, project_id, &ch.title) {
                let legacy = legacy_chapter_md_path(root, project_id, chapter_id);
                if named.exists() || !legacy.exists() {
                    return named;
                }
                return legacy;
            }
        }
    }
    legacy_chapter_md_path(root, project_id, chapter_id)
}

pub fn migrate_chapter_filenames(root: &Path, project_id: &str) -> Result<(), String> {
    let project = load_project(root, project_id)?;
    for ch in &project.chapters {
        let legacy = legacy_chapter_md_path(root, project_id, &ch.id);
        let named = named_chapter_md_path(root, project_id, &ch.title)?;
        if legacy.exists() && legacy != named {
            if named.exists() {
                return Err(format!(
                    "Cannot rename chapter \"{}\": file {} already exists",
                    ch.title,
                    named.display()
                ));
            }
            fs::rename(&legacy, &named).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn chapter_notes_dir(root: &Path, project_id: &str, chapter_id: &str) -> PathBuf {
    project_dir(root, project_id)
        .join("chapters")
        .join(format!("{chapter_id}.notes"))
}

pub fn chapter_note_path(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    note_id: &str,
) -> PathBuf {
    chapter_notes_dir(root, project_id, chapter_id).join(format!("{note_id}.md"))
}

pub fn list_chapter_notes(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
) -> Result<Vec<ChapterNote>, String> {
    let dir = chapter_notes_dir(root, project_id, chapter_id);
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut notes = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        if id.is_empty() {
            continue;
        }
        let body = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        notes.push(ChapterNote { id, body });
    }
    notes.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(notes)
}

pub fn create_chapter_note(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    body: &str,
) -> Result<ChapterNote, String> {
    let id = new_id().replace('-', "");
    let id = id.chars().take(12).collect::<String>();
    let note = ChapterNote {
        id: id.clone(),
        body: body.to_string(),
    };
    write_text(
        &chapter_note_path(root, project_id, chapter_id, &id),
        &note.body,
    )?;
    touch_project(root, project_id)?;
    Ok(note)
}

pub fn update_chapter_note(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    note_id: &str,
    body: &str,
) -> Result<ChapterNote, String> {
    write_text(
        &chapter_note_path(root, project_id, chapter_id, note_id),
        body,
    )?;
    touch_project(root, project_id)?;
    Ok(ChapterNote {
        id: note_id.to_string(),
        body: body.to_string(),
    })
}

pub fn delete_chapter_note(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    note_id: &str,
) -> Result<(), String> {
    let path = chapter_note_path(root, project_id, chapter_id, note_id);
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    touch_project(root, project_id)?;
    Ok(())
}

pub fn create_chapter(
    root: &Path,
    project_id: &str,
    title: &str,
) -> Result<ChapterContent, String> {
    let mut project = load_project(root, project_id)?;
    assert_unique_chapter_title(&project, title, None)?;
    let order = project.chapters.iter().map(|c| c.order).max().unwrap_or(0) + 1;
    let meta = ChapterMeta {
        id: new_id(),
        title: title.trim().to_string(),
        summary: String::new(),
        order,
        numbered: true,
        objects: Vec::new(),
    };
    let markdown = format!("# {}\n\n", meta.title);

    let path = named_chapter_md_path(root, project_id, &meta.title)?;
    write_text(&path, &markdown)?;
    project.chapters.push(meta.clone());
    project.chapters.sort_by_key(|c| c.order);
    save_project_touched(root, &mut project)?;
    Ok(ChapterContent { meta, markdown })
}

pub fn load_chapter(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
) -> Result<ChapterContent, String> {
    let project = load_project(root, project_id)?;
    let meta = project
        .chapters
        .into_iter()
        .find(|c| c.id == chapter_id)
        .ok_or_else(|| "Chapter not found".to_string())?;
    let path = chapter_md_path(root, project_id, chapter_id);
    let markdown = if path.exists() {
        fs::read_to_string(&path).map_err(|e| e.to_string())?
    } else {
        String::new()
    };
    Ok(ChapterContent { meta, markdown })
}

pub fn save_chapter_markdown(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    markdown: &str,
) -> Result<(), String> {
    write_text(&chapter_md_path(root, project_id, chapter_id), markdown)?;
    touch_project(root, project_id)
}

pub fn update_chapter_meta(
    root: &Path,
    project_id: &str,
    meta: ChapterMeta,
) -> Result<ChapterMeta, String> {
    let mut project = load_project(root, project_id)?;
    let old = project
        .chapters
        .iter()
        .find(|c| c.id == meta.id)
        .cloned()
        .ok_or_else(|| "Chapter not found".to_string())?;

    let mut meta = meta;
    meta.title = meta.title.trim().to_string();
    assert_unique_chapter_title(&project, &meta.title, Some(&meta.id))?;

    if old.title.trim() != meta.title {
        let old_named = named_chapter_md_path(root, project_id, &old.title)?;
        let old_legacy = legacy_chapter_md_path(root, project_id, &old.id);
        let old_path = if old_named.exists() {
            old_named
        } else if old_legacy.exists() {
            old_legacy
        } else {
            old_named
        };
        let new_path = named_chapter_md_path(root, project_id, &meta.title)?;
        if old_path.exists() && old_path != new_path {
            if new_path.exists() {
                return Err(format!(
                    "Cannot rename chapter file: {} already exists",
                    new_path.display()
                ));
            }
            if let Some(parent) = new_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::rename(&old_path, &new_path).map_err(|e| e.to_string())?;
        }
    }

    let ch = project
        .chapters
        .iter_mut()
        .find(|c| c.id == meta.id)
        .expect("chapter exists");
    *ch = meta.clone();
    project.chapters.sort_by_key(|c| c.order);
    save_project_touched(root, &mut project)?;
    Ok(meta)
}

pub fn reorder_chapters(
    root: &Path,
    project_id: &str,
    chapter_ids: &[String],
) -> Result<Project, String> {
    let mut project = load_project(root, project_id)?;
    if chapter_ids.len() != project.chapters.len() {
        return Err("Chapter list does not match project chapters".into());
    }
    let mut by_id: std::collections::HashMap<String, ChapterMeta> = project
        .chapters
        .drain(..)
        .map(|c| (c.id.clone(), c))
        .collect();
    let mut reordered = Vec::with_capacity(chapter_ids.len());
    for (i, id) in chapter_ids.iter().enumerate() {
        let mut ch = by_id
            .remove(id)
            .ok_or_else(|| format!("Unknown chapter id: {id}"))?;
        ch.order = (i as u32) + 1;
        reordered.push(ch);
    }
    if !by_id.is_empty() {
        return Err("Chapter list is missing some chapters".into());
    }
    project.chapters = reordered;
    save_project_touched(root, &mut project)?;
    Ok(project)
}

pub fn delete_chapter(root: &Path, project_id: &str, chapter_id: &str) -> Result<(), String> {
    let mut project = load_project(root, project_id)?;
    let title = project
        .chapters
        .iter()
        .find(|c| c.id == chapter_id)
        .map(|c| c.title.clone());
    project.chapters.retain(|c| c.id != chapter_id);
    save_project(root, &project)?;
    if let Some(title) = title {
        if let Ok(named) = named_chapter_md_path(root, project_id, &title) {
            if named.exists() {
                fs::remove_file(named).map_err(|e| e.to_string())?;
            }
        }
    }
    let legacy = legacy_chapter_md_path(root, project_id, chapter_id);
    if legacy.exists() {
        fs::remove_file(legacy).map_err(|e| e.to_string())?;
    }
    let notes_dir = chapter_notes_dir(root, project_id, chapter_id);
    if notes_dir.exists() {
        fs::remove_dir_all(notes_dir).map_err(|e| e.to_string())?;
    }
    touch_project(root, project_id)
}

pub fn add_chapter_object(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    kind: WikiKind,
    object_id: &str,
    source: &str,
) -> Result<ChapterMeta, String> {
    let mut project = load_project(root, project_id)?;
    let ch = project
        .chapters
        .iter_mut()
        .find(|c| c.id == chapter_id)
        .ok_or_else(|| "Chapter not found".to_string())?;
    if !ch
        .objects
        .iter()
        .any(|o| o.kind == kind && o.id == object_id)
    {
        ch.objects.push(ChapterObject {
            kind,
            id: object_id.to_string(),
            source: source.to_string(),
            important: false,
            blob_note: String::new(),
        });
    }
    let meta = ch.clone();
    save_project_touched(root, &mut project)?;
    Ok(meta)
}

pub fn remove_chapter_object(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    kind: &WikiKind,
    object_id: &str,
) -> Result<ChapterMeta, String> {
    let mut project = load_project(root, project_id)?;
    let ch = project
        .chapters
        .iter_mut()
        .find(|c| c.id == chapter_id)
        .ok_or_else(|| "Chapter not found".to_string())?;
    ch.objects
        .retain(|o| !(o.kind == *kind && o.id == object_id));
    let meta = ch.clone();
    save_project_touched(root, &mut project)?;
    Ok(meta)
}

pub fn set_object_important(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    kind: &WikiKind,
    object_id: &str,
    important: bool,
) -> Result<ChapterMeta, String> {
    let mut project = load_project(root, project_id)?;
    let ch = project
        .chapters
        .iter_mut()
        .find(|c| c.id == chapter_id)
        .ok_or_else(|| "Chapter not found".to_string())?;
    if let Some(obj) = ch
        .objects
        .iter_mut()
        .find(|o| o.kind == *kind && o.id == object_id)
    {
        obj.important = important;
    }
    let meta = ch.clone();
    save_project(root, &project)?;
    Ok(meta)
}

pub fn set_blob_note(
    root: &Path,
    project_id: &str,
    chapter_id: &str,
    kind: &WikiKind,
    object_id: &str,
    note: &str,
) -> Result<ChapterMeta, String> {
    let mut project = load_project(root, project_id)?;
    let ch = project
        .chapters
        .iter_mut()
        .find(|c| c.id == chapter_id)
        .ok_or_else(|| "Chapter not found".to_string())?;
    if let Some(obj) = ch
        .objects
        .iter_mut()
        .find(|o| o.kind == *kind && o.id == object_id)
    {
        obj.blob_note = note.to_string();
    }
    let meta = ch.clone();
    save_project(root, &project)?;
    Ok(meta)
}

fn chapter_display_numbers(chapters: &[ChapterMeta]) -> std::collections::HashMap<String, Option<u32>> {
    let mut sorted: Vec<&ChapterMeta> = chapters.iter().collect();
    sorted.sort_by_key(|c| c.order);
    let mut map = std::collections::HashMap::new();
    let mut n = 0u32;
    for ch in sorted {
        if ch.numbered {
            n += 1;
            map.insert(ch.id.clone(), Some(n));
        } else {
            map.insert(ch.id.clone(), None);
        }
    }
    map
}

pub fn appearances_for(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    object_id: &str,
) -> Result<Vec<AppearanceNode>, String> {
    let index = load_index(root)?;
    let summary = index
        .projects
        .into_iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| "Project not found".to_string())?;
    let project = load_project(root, project_id)?;
    let numbers = chapter_display_numbers(&project.chapters);
    let mut nodes = Vec::new();
    for ch in &project.chapters {
        if let Some(obj) = ch
            .objects
            .iter()
            .find(|o| o.kind == *kind && o.id == object_id)
        {
            nodes.push(AppearanceNode {
                project_id: summary.id.clone(),
                project_name: summary.name.clone(),
                chapter_id: ch.id.clone(),
                chapter_title: ch.title.clone(),
                chapter_order: ch.order,
                chapter_number: numbers.get(&ch.id).copied().flatten(),
                important: obj.important,
                source: obj.source.clone(),
                blob_note: obj.blob_note.clone(),
            });
        }
    }
    nodes.sort_by_key(|n| n.chapter_order);
    Ok(nodes)
}
