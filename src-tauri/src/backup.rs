use crate::models::{BackupResult, BackupSettings, Project};
use crate::storage::{self, chapter_md_path, list_chapter_notes, now, project_dir, write_text};
use chrono::Utc;
use docx_rs::{Docx, Paragraph, Run};
use regex::Regex;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

static FOOTER_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r":::footer\s*\n([\s\S]*?)\n:::").unwrap());
static THEME_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[\[theme:[^\]|]+\|([^\]]+)\]\]").unwrap());
static NOTE_REF_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[note-([a-zA-Z0-9]+)\]").unwrap());
static LEGACY_NOTE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[\[note:[^\]]*\]\]").unwrap());
static CITE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[\[cite:([^\]]+)\]\]").unwrap());
static FENCE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r":::((?:align-(?:left|center|right|justify)|header))\s*\n([\s\S]*?)\n:::").unwrap()
});

pub fn default_backup_dir(root: &Path, project_id: &str) -> PathBuf {
    project_dir(root, project_id).join("backups")
}

fn resolve_backup_dir(root: &Path, project: &Project) -> PathBuf {
    match &project.backup.directory {
        Some(dir) if !dir.trim().is_empty() => PathBuf::from(dir.trim()),
        _ => default_backup_dir(root, &project.id),
    }
}

/// Manuscript export; notes stripped.
fn build_unified_markdown(root: &Path, project: &Project) -> Result<String, String> {
    let mut chapters = project.chapters.clone();
    chapters.sort_by_key(|c| c.order);

    let mut out = String::new();
    out.push_str(&format!("# {}\n\n", project.name));
    out.push_str(&format!(
        "_Exported {}_\n\n",
        Utc::now().format("%Y-%m-%d %H:%M UTC"),
    ));

    for ch in chapters {
        out.push_str(&format!("---\n\n## {}\n\n", ch.title));
        if !ch.summary.trim().is_empty() {
            out.push_str(&format!("> {}\n\n", ch.summary.trim()));
        }
        let path = chapter_md_path(root, &project.id, &ch.id);
        let raw = if path.exists() {
            fs::read_to_string(&path).map_err(|e| e.to_string())?
        } else {
            String::new()
        };
        out.push_str(&clean_chapter_for_export(&raw));
        out.push_str("\n\n");
    }
    Ok(out)
}

fn build_notes_markdown(root: &Path, project: &Project) -> Result<String, String> {
    let mut chapters = project.chapters.clone();
    chapters.sort_by_key(|c| c.order);

    let mut out = String::new();
    out.push_str(&format!("# {} — Notes\n\n", project.name));
    out.push_str(&format!(
        "_Exported {}_\n\n",
        Utc::now().format("%Y-%m-%d %H:%M UTC"),
    ));

    let mut any = false;
    for ch in chapters {
        let notes = list_chapter_notes(root, &project.id, &ch.id)?;
        if notes.is_empty() {
            continue;
        }
        any = true;
        out.push_str(&format!("## {}\n\n", ch.title));
        for note in notes {
            let body = note.body.trim();
            if body.is_empty() {
                out.push_str(&format!("- *(empty note · {})*\n\n", note.id));
            } else {
                let mut lines = body.lines();
                if let Some(first) = lines.next() {
                    out.push_str(&format!("- {first}\n"));
                }
                for line in lines {
                    out.push_str(&format!("  {line}\n"));
                }
                out.push('\n');
            }
        }
    }

    if !any {
        out.push_str("_No chapter notes yet._\n");
    }
    Ok(out)
}

fn clean_chapter_for_export(md: &str) -> String {
    let mut s = md.to_string();
    if let Some(rest) = s.strip_prefix("# ") {
        if let Some(nl) = rest.find('\n') {
            s = rest[nl + 1..].trim_start().to_string();
        }
    }

    let mut footers: Vec<String> = Vec::new();
    s = FOOTER_RE
        .replace_all(&s, |caps: &regex::Captures| {
            footers.push(caps[1].trim().to_string());
            String::new()
        })
        .to_string();

    s = THEME_RE.replace_all(&s, "$1").to_string();
    s = NOTE_REF_RE.replace_all(&s, "").to_string();
    s = LEGACY_NOTE_RE.replace_all(&s, "").to_string();

    let mut cite_notes: Vec<String> = Vec::new();
    let mut cite_index: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    s = CITE_RE
        .replace_all(&s, |caps: &regex::Captures| {
            let text = caps[1].trim().to_string();
            if text.is_empty() {
                return String::new();
            }
            let key = text.to_lowercase();
            let n = if let Some(&existing) = cite_index.get(&key) {
                existing
            } else {
                let n = cite_notes.len() + 1;
                cite_index.insert(key, n);
                cite_notes.push(text);
                n
            };
            format!("[{n}]")
        })
        .to_string();

    s = FENCE_RE.replace_all(&s, "$2").to_string();

    if let Some(rest) = s.strip_prefix("# ") {
        if let Some(nl) = rest.find('\n') {
            s = rest[nl + 1..].trim_start().to_string();
        }
    }

    s = s.trim().to_string();
    if !footers.is_empty() || !cite_notes.is_empty() {
        s.push_str("\n\n### Notes\n\n");
        for (i, f) in footers.iter().enumerate() {
            if i > 0 {
                s.push_str("\n\n");
            }
            s.push_str(f);
        }
        if !footers.is_empty() && !cite_notes.is_empty() {
            s.push_str("\n\n");
        }
        for (i, note) in cite_notes.iter().enumerate() {
            if i > 0 {
                s.push('\n');
            }
            s.push_str(&format!("[{}]: {}", i + 1, note));
        }
    }
    s
}

fn write_docx(path: &Path, title: &str, markdown: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let file = fs::File::create(path).map_err(|e| e.to_string())?;
    let mut doc = Docx::new().add_paragraph(
        Paragraph::new().add_run(Run::new().bold().size(32).add_text(title)),
    );

    for line in markdown.lines() {
        let trimmed = line.trim_end();
        if trimmed.is_empty() {
            doc = doc.add_paragraph(Paragraph::new());
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("### ") {
            doc = doc.add_paragraph(
                Paragraph::new().add_run(Run::new().bold().size(24).add_text(rest)),
            );
        } else if let Some(rest) = trimmed.strip_prefix("## ") {
            doc = doc.add_paragraph(
                Paragraph::new().add_run(Run::new().bold().size(28).add_text(rest)),
            );
        } else if let Some(rest) = trimmed.strip_prefix("# ") {
            doc = doc.add_paragraph(
                Paragraph::new().add_run(Run::new().bold().size(32).add_text(rest)),
            );
        } else if trimmed == "---" {
            doc = doc.add_paragraph(Paragraph::new());
        } else if let Some(rest) = trimmed.strip_prefix("> ") {
            doc = doc.add_paragraph(
                Paragraph::new().add_run(Run::new().italic().add_text(rest)),
            );
        } else {
            doc = doc.add_paragraph(Paragraph::new().add_run(Run::new().add_text(trimmed)));
        }
    }

    doc.build().pack(file).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn run_backup(root: &Path, project_id: &str) -> Result<BackupResult, String> {
    let mut project = storage::load_project(root, project_id)?;
    let dir = resolve_backup_dir(root, &project);
    fs::create_dir_all(&dir).map_err(|e| format!("create backup dir: {e}"))?;

    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let safe_name = sanitize_filename(&project.name);

    let manuscript_md = dir.join(format!("{safe_name}-{stamp}.md"));
    let manuscript_docx = dir.join(format!("{safe_name}-{stamp}.docx"));
    let notes_md = dir.join(format!("{safe_name}-{stamp}-notes.md"));
    let wiki_dir = dir.join(format!("{safe_name}-{stamp}-wiki"));

    let md_clean = build_unified_markdown(root, &project)?;
    let md_notes = build_notes_markdown(root, &project)?;
    let wiki_count = write_wiki_backup(root, project_id, &wiki_dir)?;

    write_text(&manuscript_md, &md_clean)?;
    write_docx(&manuscript_docx, &project.name, &md_clean)?;
    write_text(&notes_md, &md_notes)?;

    let backed_up_at = now();
    project.backup.last_backup_at = Some(backed_up_at.clone());
    project.backup.last_backup_paths = vec![
        manuscript_md.display().to_string(),
        manuscript_docx.display().to_string(),
        notes_md.display().to_string(),
        wiki_dir.display().to_string(),
    ];
    storage::save_project_touched(root, &mut project)?;

    Ok(BackupResult {
        manuscript_md: manuscript_md.display().to_string(),
        manuscript_docx: manuscript_docx.display().to_string(),
        notes_md: notes_md.display().to_string(),
        wiki_dir: wiki_dir.display().to_string(),
        wiki_count,
        backed_up_at,
    })
}

fn write_wiki_backup(root: &Path, project_id: &str, wiki_dir: &Path) -> Result<u32, String> {
    let wiki = storage::load_wiki_bundle(root, project_id)?;
    fs::create_dir_all(wiki_dir).map_err(|e| format!("create wiki backup dir: {e}"))?;

    let mut count = 0u32;
    let mut used_names: std::collections::HashSet<String> = std::collections::HashSet::new();

    for kind in crate::models::WikiKind::all() {
        let entries = match kind {
            crate::models::WikiKind::Character => &wiki.characters,
            crate::models::WikiKind::Place => &wiki.places,
            crate::models::WikiKind::Event => &wiki.events,
            crate::models::WikiKind::Concept => &wiki.concepts,
            crate::models::WikiKind::Theme => &wiki.themes,
            crate::models::WikiKind::Item => &wiki.items,
            crate::models::WikiKind::Category => &wiki.categories,
        };
        if entries.is_empty() {
            continue;
        }
        let kind_dir = wiki_dir.join(kind.folder());
        fs::create_dir_all(&kind_dir).map_err(|e| format!("create {}: {e}", kind_dir.display()))?;

        for entry in entries {
            let mut stem = sanitize_filename(&entry.name);
            if stem.is_empty() {
                stem = entry.id.chars().take(8).collect();
            }
            let key = format!("{}:{}", kind.folder(), stem.to_lowercase());
            let filename = if used_names.contains(&key) {
                let short_id: String = entry.id.chars().take(8).collect();
                format!("{stem}-{short_id}.md")
            } else {
                used_names.insert(key);
                format!("{stem}.md")
            };
            let path = kind_dir.join(filename);
            write_text(&path, &wiki_entry_markdown(entry))?;
            count += 1;
        }
    }

    Ok(count)
}

fn wiki_entry_markdown(entry: &crate::models::WikiEntry) -> String {
    let mut out = String::new();
    out.push_str(&format!("# {}\n\n", entry.name));
    out.push_str(&format!("**Kind:** {}\n", entry.kind.label()));

    if !entry.aliases.is_empty() {
        out.push_str(&format!("**Aliases:** {}\n", entry.aliases.join(", ")));
    }
    if !entry.categories.is_empty() {
        out.push_str(&format!("**Categories:** {}\n", entry.categories.join(", ")));
    }
    if let Some(born) = entry.born.as_ref().filter(|s| !s.trim().is_empty()) {
        out.push_str(&format!("**Born:** {born}\n"));
    }
    if let Some(died) = entry.died.as_ref().filter(|s| !s.trim().is_empty()) {
        out.push_str(&format!("**Died:** {died}\n"));
    }
    if let Some(date) = entry.date.as_ref().filter(|s| !s.trim().is_empty()) {
        out.push_str(&format!("**Date:** {date}\n"));
    }
    out.push('\n');

    let primary = entry.appearance_and_character.trim();
    let history = entry.history.trim();
    let primary_heading = match entry.kind {
        crate::models::WikiKind::Character => "Appearance and character",
        crate::models::WikiKind::Event => "What happened",
        crate::models::WikiKind::Theme => "Meaning",
        _ => "Description",
    };

    if !primary.is_empty() {
        out.push_str(&format!("## {primary_heading}\n\n{primary}\n\n"));
    }
    if !history.is_empty() {
        out.push_str(&format!("## History\n\n{history}\n\n"));
    }
    let trivia = entry.trivia.trim();
    if !trivia.is_empty() {
        out.push_str(&format!("## Trivia\n\n{trivia}\n\n"));
    }
    if primary.is_empty() && history.is_empty() && trivia.is_empty() {
        out.push_str("_No profile text._\n");
    }

    out
}

pub fn update_backup_settings(
    root: &Path,
    project_id: &str,
    settings: BackupSettings,
) -> Result<BackupSettings, String> {
    let mut project = storage::load_project(root, project_id)?;
    let last_at = project.backup.last_backup_at.clone();
    let last_paths = project.backup.last_backup_paths.clone();
    project.backup = BackupSettings {
        directory: settings
            .directory
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty()),
        interval_minutes: settings.interval_minutes,
        last_backup_at: last_at,
        last_backup_paths: last_paths,
    };
    storage::save_project(root, &project)?;
    Ok(project.backup)
}

fn sanitize_filename(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else if c.is_whitespace() {
                '-'
            } else {
                '_'
            }
        })
        .collect();
    let s = s.trim_matches('-').to_string();
    if s.is_empty() {
        "novel".into()
    } else {
        s
    }
}

pub fn projects_due_for_backup(root: &Path) -> Result<Vec<String>, String> {
    let index = storage::load_index(root)?;
    let mut due = Vec::new();
    let now = Utc::now();
    for summary in index.projects {
        let project = match storage::load_project(root, &summary.id) {
            Ok(p) => p,
            Err(_) => continue,
        };
        let mins = project.backup.interval_minutes;
        if mins == 0 {
            continue;
        }
        let due_now = match &project.backup.last_backup_at {
            None => true,
            Some(ts) => match chrono::DateTime::parse_from_rfc3339(ts) {
                Ok(prev) => {
                    let elapsed = now.signed_duration_since(prev.with_timezone(&Utc));
                    elapsed.num_minutes() >= mins as i64
                }
                Err(_) => true,
            },
        };
        if due_now {
            due.push(project.id);
        }
    }
    Ok(due)
}
