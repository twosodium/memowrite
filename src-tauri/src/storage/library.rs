use crate::models::*;
use super::util::{new_id, now, read_json, write_json};
use std::fs;
use std::path::{Path, PathBuf};

pub fn library_root(app_data: &Path) -> PathBuf {
    let root = app_data.join("memowrite");
    let legacy = app_data.join("novel-quill");
    if !root.exists() && legacy.exists() {
        let _ = fs::rename(&legacy, &root);
    }
    if !root.exists() {
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            let legacy_bundle = home
                .join("Library/Application Support/com.twosodium.novel-quill/novel-quill");
            if legacy_bundle.exists() {
                if let Some(parent) = root.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                let _ = fs::rename(&legacy_bundle, &root);
            }
        }
    }
    root
}

pub fn ensure_library(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let index_path = root.join("library.json");
    if !index_path.exists() {
        write_json(&index_path, &LibraryIndex::default())?;
    }
    Ok(())
}

pub fn project_dir(root: &Path, project_id: &str) -> PathBuf {
    if let Ok(index) = load_index(root) {
        if let Some(summary) = index.projects.iter().find(|p| p.id == project_id) {
            let path = summary.path.trim();
            if !path.is_empty() {
                return PathBuf::from(path);
            }
        }
    }
    root.join("projects").join(project_id)
}

pub fn load_index(root: &Path) -> Result<LibraryIndex, String> {
    ensure_library(root)?;
    read_json(&root.join("library.json"))
}

pub fn save_index(root: &Path, index: &LibraryIndex) -> Result<(), String> {
    write_json(&root.join("library.json"), index)
}

pub fn load_project(root: &Path, project_id: &str) -> Result<Project, String> {
    read_json(&project_dir(root, project_id).join("project.json"))
}

pub fn save_project(root: &Path, project: &Project) -> Result<(), String> {
    write_json(
        &project_dir(root, &project.id).join("project.json"),
        project,
    )
}

pub fn assets_dir(root: &Path, project_id: &str) -> PathBuf {
    project_dir(root, project_id).join("assets")
}

pub fn create_project(root: &Path, name: &str, project_path: &Path) -> Result<Project, String> {
    ensure_library(root)?;
    let name = name.trim();
    if name.is_empty() {
        return Err("Project name cannot be empty".into());
    }
    let dir = if project_path.exists() {
        project_path.to_path_buf()
    } else {
        fs::create_dir_all(project_path).map_err(|e| e.to_string())?;
        project_path.to_path_buf()
    };
    let dir = fs::canonicalize(&dir).unwrap_or(dir);
    if dir.join("project.json").exists() {
        return Err("That folder already contains a memowrite project".into());
    }

    let mut index = load_index(root)?;
    let path_str = dir.to_string_lossy().to_string();
    if index
        .projects
        .iter()
        .any(|p| p.path.trim() == path_str)
    {
        return Err("That project folder is already in your library".into());
    }

    let id = new_id();
    let ts = now();
    let project = Project {
        id: id.clone(),
        name: name.to_string(),
        created_at: ts.clone(),
        updated_at: ts.clone(),
        chapters: Vec::new(),
        backup: BackupSettings::default(),
        cover_front: None,
        cover_back: None,
        plot_summary: String::new(),
    };

    fs::create_dir_all(dir.join("chapters")).map_err(|e| e.to_string())?;
    fs::create_dir_all(dir.join("assets")).map_err(|e| e.to_string())?;
    fs::create_dir_all(dir.join("todos")).map_err(|e| e.to_string())?;
    for kind in WikiKind::all() {
        fs::create_dir_all(dir.join("wiki").join(kind.folder())).map_err(|e| e.to_string())?;
    }

    // Index first so project_dir resolves.
    index.projects.insert(
        0,
        ProjectSummary {
            id: id.clone(),
            name: project.name.clone(),
            created_at: ts.clone(),
            updated_at: ts.clone(),
            path: path_str,
        },
    );
    save_index(root, &index)?;
    save_project(root, &project)?;
    Ok(project)
}

pub fn open_project(root: &Path, project_path: &Path) -> Result<Project, String> {
    ensure_library(root)?;
    let dir = if project_path.exists() {
        fs::canonicalize(project_path).unwrap_or_else(|_| project_path.to_path_buf())
    } else {
        return Err("Folder does not exist".into());
    };
    let project_json = dir.join("project.json");
    if !project_json.exists() {
        return Err("Not a memowrite project (missing project.json)".into());
    }
    let project: Project = read_json(&project_json)?;
    let path_str = dir.to_string_lossy().to_string();

    let mut index = load_index(root)?;
    if let Some(existing) = index.projects.iter_mut().find(|p| p.id == project.id) {
        existing.path = path_str;
        existing.name = project.name.clone();
        existing.updated_at = project.updated_at.clone();
    } else if let Some(existing) = index
        .projects
        .iter_mut()
        .find(|p| p.path.trim() == path_str)
    {
        existing.id = project.id.clone();
        existing.name = project.name.clone();
        existing.updated_at = project.updated_at.clone();
    } else {
        index.projects.insert(
            0,
            ProjectSummary {
                id: project.id.clone(),
                name: project.name.clone(),
                created_at: project.created_at.clone(),
                updated_at: project.updated_at.clone(),
                path: path_str,
            },
        );
    }
    save_index(root, &index)?;
    load_project(root, &project.id)
}

pub fn rename_project(root: &Path, project_id: &str, name: &str) -> Result<Project, String> {
    let mut project = load_project(root, project_id)?;
    project.name = name.trim().to_string();
    project.updated_at = now();
    save_project(root, &project)?;

    let mut index = load_index(root)?;
    if let Some(p) = index.projects.iter_mut().find(|p| p.id == project_id) {
        p.name = project.name.clone();
        p.updated_at = project.updated_at.clone();
    }
    save_index(root, &index)?;
    Ok(project)
}

/// Set/clear cover; side is front|back.
pub fn set_project_cover(
    root: &Path,
    project_id: &str,
    side: &str,
    source_path: Option<&str>,
) -> Result<Project, String> {
    let mut project = load_project(root, project_id)?;
    let filename = match source_path.map(str::trim).filter(|s| !s.is_empty()) {
        Some(src) => Some(import_image(root, project_id, src)?),
        None => None,
    };
    match side {
        "front" => project.cover_front = filename,
        "back" => project.cover_back = filename,
        _ => return Err("Cover side must be \"front\" or \"back\"".into()),
    }
    save_project_touched(root, &mut project)?;
    Ok(project)
}

pub fn set_plot_summary(
    root: &Path,
    project_id: &str,
    plot_summary: &str,
) -> Result<Project, String> {
    let mut project = load_project(root, project_id)?;
    project.plot_summary = plot_summary.to_string();
    save_project_touched(root, &mut project)?;
    Ok(project)
}

pub fn delete_project(root: &Path, project_id: &str) -> Result<(), String> {
    let dir = project_dir(root, project_id);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let mut index = load_index(root)?;
    index.projects.retain(|p| p.id != project_id);
    save_index(root, &index)
}

pub fn sync_index_updated_at(
    root: &Path,
    project_id: &str,
    updated_at: &str,
) -> Result<(), String> {
    let mut index = load_index(root)?;
    if let Some(p) = index.projects.iter_mut().find(|p| p.id == project_id) {
        p.updated_at = updated_at.to_string();
    }
    save_index(root, &index)
}

pub fn save_project_touched(root: &Path, project: &mut Project) -> Result<(), String> {
    project.updated_at = now();
    save_project(root, project)?;
    sync_index_updated_at(root, &project.id, &project.updated_at)
}

pub fn touch_project(root: &Path, project_id: &str) -> Result<(), String> {
    let mut project = load_project(root, project_id)?;
    save_project_touched(root, &mut project)
}

pub fn import_image(
    root: &Path,
    project_id: &str,
    source_path: &str,
) -> Result<String, String> {
    let src = Path::new(source_path);
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let filename = format!("{}.{}", new_id(), ext);
    let dest = assets_dir(root, project_id).join(&filename);
    fs::create_dir_all(assets_dir(root, project_id)).map_err(|e| e.to_string())?;
    fs::copy(src, &dest).map_err(|e| e.to_string())?;
    Ok(filename)
}

pub fn image_absolute_path(root: &Path, project_id: &str, filename: &str) -> PathBuf {
    assets_dir(root, project_id).join(filename)
}

pub fn read_image_data_url(
    root: &Path,
    project_id: &str,
    filename: &str,
) -> Result<String, String> {
    let path = image_absolute_path(root, project_id, filename);
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    let b64 = base64_encode(&bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let a = chunk[0] as u32;
        let b = if chunk.len() > 1 {
            chunk[1] as u32
        } else {
            0
        };
        let c = if chunk.len() > 2 {
            chunk[2] as u32
        } else {
            0
        };
        let triple = (a << 16) | (b << 8) | c;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}
