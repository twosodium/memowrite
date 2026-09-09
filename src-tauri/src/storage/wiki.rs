use crate::models::*;
use super::chapter::chapter_md_path;
use super::library::{load_project, project_dir, save_project_touched, touch_project};
use super::util::{new_id, now, read_json, wiki_filename_for_name, write_json};
use regex::Regex;
use std::fs;
use std::path::{Path, PathBuf};

fn wiki_kind_dir(root: &Path, project_id: &str, kind: &WikiKind) -> PathBuf {
    project_dir(root, project_id)
        .join("wiki")
        .join(kind.folder())
}

fn named_wiki_path(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    name: &str,
) -> Result<PathBuf, String> {
    Ok(wiki_kind_dir(root, project_id, kind).join(wiki_filename_for_name(name)?))
}

fn find_wiki_path(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    id: &str,
) -> Result<Option<PathBuf>, String> {
    let dir = wiki_kind_dir(root, project_id, kind);
    let legacy = dir.join(format!("{id}.json"));
    if legacy.exists() {
        return Ok(Some(legacy));
    }
    if !dir.exists() {
        return Ok(None);
    }
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let parsed: WikiEntry = match read_json(&path) {
            Ok(v) => migrate_wiki_entry(v),
            Err(_) => continue,
        };
        if parsed.id == id {
            return Ok(Some(path));
        }
    }
    Ok(None)
}

fn assert_unique_wiki_name(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    name: &str,
    exclude_id: Option<&str>,
) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Name cannot be empty".into());
    }
    let key = name.to_lowercase();
    let filename = wiki_filename_for_name(name)?;
    for entry in load_wiki_kind(root, project_id, kind)? {
        if exclude_id == Some(entry.id.as_str()) {
            continue;
        }
        if entry.name.trim().to_lowercase() == key {
            return Err(format!("A {} named \"{name}\" already exists", kind.folder()));
        }
        if let Ok(other) = wiki_filename_for_name(&entry.name) {
            if other.eq_ignore_ascii_case(&filename) {
                return Err(format!(
                    "Name \"{name}\" would use the same file as \"{}\"",
                    entry.name
                ));
            }
        }
    }
    Ok(())
}

pub fn migrate_wiki_filenames(root: &Path, project_id: &str) -> Result<(), String> {
    ensure_wiki_dirs(root, project_id)?;
    for kind in WikiKind::all() {
        let entries = load_wiki_kind(root, project_id, &kind)?;
        for entry in entries {
            let legacy = wiki_kind_dir(root, project_id, &kind).join(format!("{}.json", entry.id));
            let named = named_wiki_path(root, project_id, &kind, &entry.name)?;
            if legacy.exists() && legacy != named {
                if named.exists() {
                    return Err(format!(
                        "Cannot rename wiki entry \"{}\": file {} already exists",
                        entry.name,
                        named.display()
                    ));
                }
                fs::rename(&legacy, &named).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

pub fn ensure_wiki_dirs(root: &Path, project_id: &str) -> Result<(), String> {
    for kind in WikiKind::all() {
        fs::create_dir_all(wiki_kind_dir(root, project_id, &kind)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn load_wiki_kind(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
) -> Result<Vec<WikiEntry>, String> {
    let dir = wiki_kind_dir(root, project_id, kind);
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut entries: Vec<WikiEntry> = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            entries.push(migrate_wiki_entry(read_json(&path)?));
        }
    }
    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(entries)
}

pub fn load_wiki_bundle(root: &Path, project_id: &str) -> Result<WikiBundle, String> {
    ensure_wiki_dirs(root, project_id)?;
    let mut wiki = WikiBundle {
        characters: load_wiki_kind(root, project_id, &WikiKind::Character)?,
        places: load_wiki_kind(root, project_id, &WikiKind::Place)?,
        events: load_wiki_kind(root, project_id, &WikiKind::Event)?,
        concepts: load_wiki_kind(root, project_id, &WikiKind::Concept)?,
        themes: load_wiki_kind(root, project_id, &WikiKind::Theme)?,
        items: load_wiki_kind(root, project_id, &WikiKind::Item)?,
        categories: load_wiki_kind(root, project_id, &WikiKind::Category)?,
    };
    ensure_category_wiki_pages(root, project_id, &mut wiki)?;
    Ok(wiki)
}

fn normalize_category_name(raw: &str) -> String {
    raw.split('/')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .last()
        .unwrap_or("")
        .to_string()
}

fn category_segments(raw: &str) -> Vec<String> {
    raw.split('/')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .collect()
}

fn find_category_in_bundle<'a>(
    wiki: &'a WikiBundle,
    name: &str,
) -> Option<&'a WikiEntry> {
    let needle = normalize_category_name(name);
    if needle.is_empty() {
        return None;
    }
    wiki.categories
        .iter()
        .find(|c| c.name.eq_ignore_ascii_case(&needle))
}

fn find_category_in_bundle_mut<'a>(
    wiki: &'a mut WikiBundle,
    name: &str,
) -> Option<&'a mut WikiEntry> {
    let needle = normalize_category_name(name);
    if needle.is_empty() {
        return None;
    }
    wiki.categories
        .iter_mut()
        .find(|c| c.name.eq_ignore_ascii_case(&needle))
}

fn dedupe_categories(cats: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    cats.into_iter()
        .map(|c| normalize_category_name(&c))
        .filter(|c| !c.is_empty())
        .filter(|c| seen.insert(c.to_lowercase()))
        .collect()
}

fn add_parent_category(entry: &mut WikiEntry, parent: &str) {
    let parent = normalize_category_name(parent);
    if parent.is_empty() {
        return;
    }
    if entry.name.eq_ignore_ascii_case(&parent) {
        return;
    }
    if entry
        .categories
        .iter()
        .any(|c| c.eq_ignore_ascii_case(&parent))
    {
        return;
    }
    entry.categories.push(parent);
}

fn ensure_leaf_category_page(
    root: &Path,
    project_id: &str,
    wiki: &mut WikiBundle,
    leaf: &str,
) -> Result<String, String> {
    let leaf = normalize_category_name(leaf);
    if leaf.is_empty() {
        return Err("Category name cannot be empty".into());
    }
    if let Some(existing) = find_category_in_bundle(wiki, &leaf) {
        return Ok(existing.name.clone());
    }
    match create_wiki_entry(root, project_id, WikiKind::Category, &leaf) {
        Ok(entry) => {
            let name = entry.name.clone();
            wiki.categories.push(entry);
            Ok(name)
        }
        Err(e) if e.contains("already exists") => {
            // Reload from disk in case of race.
            wiki.categories = load_wiki_kind(root, project_id, &WikiKind::Category)?;
            find_category_in_bundle(wiki, &leaf)
                .map(|c| c.name.clone())
                .ok_or(e)
        }
        Err(e) => Err(e),
    }
}

/// Ensure leaf pages for a legacy path and wire parent membership (a→b→c).
fn ensure_category_chain(
    root: &Path,
    project_id: &str,
    wiki: &mut WikiBundle,
    raw: &str,
) -> Result<String, String> {
    let segments = category_segments(raw);
    if segments.is_empty() {
        return Ok(String::new());
    }
    let mut prev: Option<String> = None;
    let mut leaf_name = String::new();
    for seg in &segments {
        leaf_name = ensure_leaf_category_page(root, project_id, wiki, seg)?;
        if let Some(parent) = &prev {
            if let Some(entry) = find_category_in_bundle_mut(wiki, &leaf_name) {
                let before = entry.categories.clone();
                add_parent_category(entry, parent);
                if entry.categories != before {
                    entry.updated_at = now();
                    save_wiki_entry(root, project_id, entry)?;
                }
            }
        }
        prev = Some(leaf_name.clone());
    }
    Ok(leaf_name)
}

fn for_each_wiki_entry(
    root: &Path,
    project_id: &str,
    mut visit: impl FnMut(&mut WikiEntry) -> Result<bool, String>,
) -> Result<(), String> {
    for kind in WikiKind::all() {
        for mut entry in load_wiki_kind(root, project_id, &kind)? {
            if visit(&mut entry)? {
                entry.updated_at = now();
                save_wiki_entry(root, project_id, &entry)?;
            }
        }
    }
    Ok(())
}

/// Convert path-style category names/tags into leaf names + parent membership.
fn migrate_category_paths(
    root: &Path,
    project_id: &str,
    wiki: &mut WikiBundle,
) -> Result<(), String> {
    let path_named: Vec<WikiEntry> = wiki
        .categories
        .iter()
        .filter(|c| c.name.contains('/'))
        .cloned()
        .collect();

    for cat in path_named {
        let segments = category_segments(&cat.name);
        if segments.is_empty() {
            continue;
        }
        let leaf = segments.last().unwrap().clone();

        // Ensure ancestor pages (not the leaf — may rename this page into it).
        if segments.len() >= 2 {
            let ancestors = segments[..segments.len() - 1].join("/");
            let _ = ensure_category_chain(root, project_id, wiki, &ancestors)?;
        }

        let existing_other = find_category_in_bundle(wiki, &leaf)
            .filter(|e| e.id != cat.id)
            .map(|e| e.name.clone());

        if let Some(existing_name) = existing_other {
            if segments.len() >= 2 {
                let parent = &segments[segments.len() - 2];
                if let Some(entry) = find_category_in_bundle_mut(wiki, &existing_name) {
                    let before = entry.categories.clone();
                    add_parent_category(entry, parent);
                    if entry.categories != before {
                        entry.updated_at = now();
                        save_wiki_entry(root, project_id, entry)?;
                    }
                }
            }
            rewrite_category_string_refs(root, project_id, &cat.name, &existing_name)?;
            if let Some(path) =
                find_wiki_path(root, project_id, &WikiKind::Category, &cat.id)?
            {
                fs::remove_file(&path).map_err(|e| e.to_string())?;
            }
            wiki.categories.retain(|c| c.id != cat.id);
        } else if let Some(entry) = wiki.categories.iter_mut().find(|c| c.id == cat.id) {
            entry.name = leaf.clone();
            if segments.len() >= 2 {
                add_parent_category(entry, &segments[segments.len() - 2]);
            }
            entry.categories = dedupe_categories(entry.categories.clone());
            entry.updated_at = now();
            save_wiki_entry(root, project_id, entry)?;
            rewrite_category_string_refs(root, project_id, &cat.name, &leaf)?;
        }
    }

    // Rewrite any remaining path tags on all entries to leaves, ensuring chains.
    let mut tag_paths: Vec<String> = Vec::new();
    for e in wiki
        .characters
        .iter()
        .chain(wiki.places.iter())
        .chain(wiki.events.iter())
        .chain(wiki.items.iter())
        .chain(wiki.concepts.iter())
        .chain(wiki.themes.iter())
        .chain(wiki.categories.iter())
    {
        for c in &e.categories {
            if c.contains('/') {
                tag_paths.push(c.clone());
            }
        }
    }
    tag_paths.sort();
    tag_paths.dedup();
    for path in &tag_paths {
        let leaf = ensure_category_chain(root, project_id, wiki, path)?;
        if !leaf.is_empty() {
            rewrite_category_string_refs(root, project_id, path, &leaf)?;
        }
    }

    for_each_wiki_entry(root, project_id, |entry| {
        let next = dedupe_categories(entry.categories.clone());
        if next != entry.categories {
            entry.categories = next;
            if entry.kind == WikiKind::Category {
                let self_key = entry.name.to_lowercase();
                entry
                    .categories
                    .retain(|c| c.to_lowercase() != self_key);
            }
            Ok(true)
        } else {
            Ok(false)
        }
    })?;

    wiki.categories = load_wiki_kind(root, project_id, &WikiKind::Category)?;
    Ok(())
}

fn rewrite_category_string_refs(
    root: &Path,
    project_id: &str,
    old_name: &str,
    new_name: &str,
) -> Result<(), String> {
    let old = old_name.trim();
    let new = normalize_category_name(new_name);
    if old.is_empty() || new.is_empty() || old.eq_ignore_ascii_case(&new) {
        return Ok(());
    }
    for_each_wiki_entry(root, project_id, |entry| {
        let next: Vec<String> = entry
            .categories
            .iter()
            .map(|c| {
                if c.eq_ignore_ascii_case(old) {
                    new.clone()
                } else {
                    c.clone()
                }
            })
            .collect();
        let next = dedupe_categories(next);
        if next != entry.categories {
            entry.categories = next;
            Ok(true)
        } else {
            Ok(false)
        }
    })
}

fn propagate_category_rename(
    root: &Path,
    project_id: &str,
    old_name: &str,
    new_name: &str,
    _renamed_id: &str,
) -> Result<(), String> {
    let old = normalize_category_name(old_name);
    let new = normalize_category_name(new_name);
    if old.is_empty() || new.is_empty() || old.eq_ignore_ascii_case(&new) {
        return Ok(());
    }

    for_each_wiki_entry(root, project_id, |entry| {
        let mut changed = false;
        let next: Vec<String> = entry
            .categories
            .iter()
            .map(|c| {
                if c.eq_ignore_ascii_case(&old) {
                    changed = true;
                    new.clone()
                } else {
                    c.clone()
                }
            })
            .collect();
        let next = dedupe_categories(next);
        if next != entry.categories {
            entry.categories = next;
            changed = true;
        }
        if entry.kind == WikiKind::Category {
            let self_key = entry.name.to_lowercase();
            let before = entry.categories.len();
            entry
                .categories
                .retain(|c| c.to_lowercase() != self_key);
            if entry.categories.len() != before {
                changed = true;
            }
        }
        Ok(changed)
    })?;

    Ok(())
}

fn strip_category_tags(root: &Path, project_id: &str, category_name: &str) -> Result<(), String> {
    let name = normalize_category_name(category_name);
    if name.is_empty() {
        return Ok(());
    }
    for_each_wiki_entry(root, project_id, |entry| {
        let before = entry.categories.len();
        entry
            .categories
            .retain(|c| !c.eq_ignore_ascii_case(&name));
        Ok(entry.categories.len() != before)
    })
}

fn remove_chapter_objects_for(
    project: &mut Project,
    kind: &WikiKind,
    id: &str,
) -> bool {
    let mut changed = false;
    for ch in &mut project.chapters {
        let before = ch.objects.len();
        ch.objects
            .retain(|o| !(o.kind == *kind && o.id == id));
        if ch.objects.len() != before {
            changed = true;
        }
    }
    changed
}

fn remove_todo_assignments_for(
    root: &Path,
    project_id: &str,
    kind: TodoTargetKind,
    id: &str,
) -> Result<(), String> {
    for mut item in super::todo::list_todos(root, project_id)? {
        let before = item.assignments.len();
        item.assignments
            .retain(|a| !(a.kind == kind && a.id == id));
        if item.assignments.len() != before {
            item.updated_at = now();
            super::todo::update_todo(root, project_id, item)?;
        }
    }
    Ok(())
}

fn wiki_kind_to_todo_kind(kind: &WikiKind) -> TodoTargetKind {
    match kind {
        WikiKind::Character => TodoTargetKind::Character,
        WikiKind::Place => TodoTargetKind::Place,
        WikiKind::Event => TodoTargetKind::Event,
        WikiKind::Item => TodoTargetKind::Item,
        WikiKind::Concept => TodoTargetKind::Concept,
        WikiKind::Theme => TodoTargetKind::Theme,
        WikiKind::Category => TodoTargetKind::Category,
    }
}

/// Ensure leaf category pages exist for every used tag; migrate legacy paths.
fn ensure_category_wiki_pages(
    root: &Path,
    project_id: &str,
    wiki: &mut WikiBundle,
) -> Result<(), String> {
    migrate_category_paths(root, project_id, wiki)?;

    let mut needed: Vec<String> = Vec::new();
    for e in wiki
        .characters
        .iter()
        .chain(wiki.places.iter())
        .chain(wiki.events.iter())
        .chain(wiki.items.iter())
        .chain(wiki.concepts.iter())
        .chain(wiki.themes.iter())
        .chain(wiki.categories.iter())
    {
        for c in &e.categories {
            let leaf = normalize_category_name(c);
            if leaf.is_empty() {
                continue;
            }
            if !needed.iter().any(|n| n.eq_ignore_ascii_case(&leaf)) {
                needed.push(leaf);
            }
        }
    }

    let mut created = false;
    for name in needed {
        if find_category_in_bundle(wiki, &name).is_some() {
            continue;
        }
        match create_wiki_entry(root, project_id, WikiKind::Category, &name) {
            Ok(entry) => {
                wiki.categories.push(entry);
                created = true;
            }
            Err(e) if e.contains("already exists") => {}
            Err(e) => return Err(e),
        }
    }
    if created {
        wiki.categories
            .sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    }
    Ok(())
}

fn migrate_wiki_entry(mut entry: WikiEntry) -> WikiEntry {
    if entry.history.trim().is_empty() && !entry.description.trim().is_empty() {
        entry.history = entry.description.clone();
    }
    entry
}

pub fn load_wiki_entry(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    id: &str,
) -> Result<WikiEntry, String> {
    let path = find_wiki_path(root, project_id, kind, id)?
        .ok_or_else(|| "Wiki entry not found".to_string())?;
    Ok(migrate_wiki_entry(read_json(&path)?))
}

pub fn save_wiki_entry(root: &Path, project_id: &str, entry: &WikiEntry) -> Result<(), String> {
    let named = named_wiki_path(root, project_id, &entry.kind, &entry.name)?;
    if let Some(old) = find_wiki_path(root, project_id, &entry.kind, &entry.id)? {
        if old != named {
            write_json(&named, entry)?;
            if old.exists() {
                fs::remove_file(&old).map_err(|e| e.to_string())?;
            }
            return Ok(());
        }
    }
    write_json(&named, entry)
}

pub fn create_wiki_entry(
    root: &Path,
    project_id: &str,
    kind: WikiKind,
    name: &str,
) -> Result<WikiEntry, String> {
    let name = if kind == WikiKind::Category {
        normalize_category_name(name)
    } else {
        name.trim().to_string()
    };
    assert_unique_wiki_name(root, project_id, &kind, &name, None)?;
    let ts = now();
    let mut entry = WikiEntry {
        id: new_id(),
        kind: kind.clone(),
        name,
        aliases: Vec::new(),
        description: String::new(),
        appearance_and_character: String::new(),
        history: String::new(),
        body: String::new(),
        trivia: String::new(),
        categories: Vec::new(),
        see_categories: Vec::new(),
        images: Vec::new(),
        profile_image: None,
        born: None,
        died: None,
        date: None,
        created_at: ts.clone(),
        updated_at: ts,
    };
    if kind == WikiKind::Character {
        entry.born = Some(String::new());
        entry.died = Some(String::new());
    }
    if kind == WikiKind::Event {
        entry.date = Some(String::new());
    }
    save_wiki_entry(root, project_id, &entry)?;
    touch_project(root, project_id)?;
    Ok(entry)
}

pub fn update_wiki_entry(
    root: &Path,
    project_id: &str,
    entry: WikiEntry,
) -> Result<WikiEntry, String> {
    let previous = load_wiki_entry(root, project_id, &entry.kind, &entry.id).ok();
    let mut entry = entry;
    entry.name = if entry.kind == WikiKind::Category {
        normalize_category_name(&entry.name)
    } else {
        entry.name.trim().to_string()
    };
    entry.aliases = entry
        .aliases
        .into_iter()
        .map(|a| a.trim().to_string())
        .filter(|a| !a.is_empty())
        .collect();
    let mut seen = std::collections::HashSet::new();
    let main_key = entry.name.to_lowercase();
    entry.aliases.retain(|a| {
        let key = a.to_lowercase();
        if key == main_key || !seen.insert(key) {
            return false;
        }
        true
    });
    entry.categories = entry
        .categories
        .into_iter()
        .map(|c| normalize_category_name(&c))
        .filter(|c| !c.is_empty())
        .collect();
    if entry.kind == WikiKind::Category {
        let self_key = entry.name.to_lowercase();
        entry
            .categories
            .retain(|c| c.to_lowercase() != self_key);
    }
    let mut seen_cats = std::collections::HashSet::new();
    entry.categories.retain(|c| seen_cats.insert(c.to_lowercase()));
    assert_unique_wiki_name(root, project_id, &entry.kind, &entry.name, Some(&entry.id))?;
    entry.updated_at = now();
    save_wiki_entry(root, project_id, &entry)?;

    if entry.kind == WikiKind::Category {
        if let Some(prev) = previous {
            if !prev.name.eq_ignore_ascii_case(&entry.name) {
                propagate_category_rename(
                    root,
                    project_id,
                    &prev.name,
                    &entry.name,
                    &entry.id,
                )?;
            }
        }
    }

    touch_project(root, project_id)?;
    Ok(entry)
}

pub fn delete_wiki_entry(
    root: &Path,
    project_id: &str,
    kind: &WikiKind,
    id: &str,
) -> Result<(), String> {
    let entry = load_wiki_entry(root, project_id, kind, id)?;
    let mut project = load_project(root, project_id)?;
    let mut project_changed = false;

    if *kind == WikiKind::Category {
        strip_category_tags(root, project_id, &entry.name)?;
    }

    if let Some(path) = find_wiki_path(root, project_id, kind, id)? {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }

    if remove_chapter_objects_for(&mut project, kind, id) {
        project_changed = true;
    }
    remove_todo_assignments_for(root, project_id, wiki_kind_to_todo_kind(kind), id)?;

    if project_changed {
        save_project_touched(root, &mut project)?;
    } else {
        touch_project(root, project_id)?;
    }
    Ok(())
}

pub fn coappearance_graph(
    root: &Path,
    project_id: &str,
) -> Result<CoappearanceGraph, String> {
    let project = load_project(root, project_id)?;
    let wiki = load_wiki_bundle(root, project_id)?;

    let mut name_map: std::collections::HashMap<(WikiKind, String), String> =
        std::collections::HashMap::new();
    for list in [
        &wiki.characters,
        &wiki.places,
        &wiki.events,
        &wiki.items,
        &wiki.concepts,
        &wiki.themes,
    ] {
        for e in list {
            name_map.insert((e.kind.clone(), e.id.clone()), e.name.clone());
        }
    }

    let mut node_set: std::collections::BTreeSet<(WikiKind, String)> =
        std::collections::BTreeSet::new();
    let mut edge_map: std::collections::BTreeMap<
        ((WikiKind, String), (WikiKind, String)),
        Vec<GraphChapterRef>,
    > = std::collections::BTreeMap::new();

    for ch in &project.chapters {
        let mut objs: Vec<(WikiKind, String)> = ch
            .objects
            .iter()
            .map(|o| (o.kind.clone(), o.id.clone()))
            .collect();
        objs.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
        objs.dedup();
        for o in &objs {
            node_set.insert(o.clone());
        }
        for i in 0..objs.len() {
            for j in (i + 1)..objs.len() {
                let a = objs[i].clone();
                let b = objs[j].clone();
                let key = if (&a.0, &a.1) <= (&b.0, &b.1) {
                    (a, b)
                } else {
                    (b, a)
                };
                edge_map.entry(key).or_default().push(GraphChapterRef {
                    id: ch.id.clone(),
                    title: ch.title.clone(),
                    order: ch.order,
                });
            }
        }
    }

    let nodes: Vec<GraphNode> = node_set
        .into_iter()
        .filter_map(|(kind, id)| {
            let name = name_map.get(&(kind.clone(), id.clone()))?.clone();
            Some(GraphNode { id, kind, name })
        })
        .collect();

    let mut edges: Vec<GraphEdge> = edge_map
        .into_iter()
        .map(|((a, b), mut chapters)| {
            chapters.sort_by_key(|c| c.order);
            chapters.dedup_by(|x, y| x.id == y.id);
            GraphEdge {
                a_id: a.1,
                a_kind: a.0,
                b_id: b.1,
                b_kind: b.0,
                weight: chapters.len() as u32,
                chapters,
            }
        })
        .collect();
    edges.sort_by(|x, y| y.weight.cmp(&x.weight));

    Ok(CoappearanceGraph { nodes, edges })
}

pub fn autodiscover(root: &Path, project_id: &str) -> Result<Vec<AutodiscoverResult>, String> {
    let wiki = load_wiki_bundle(root, project_id)?;
    let mut project = load_project(root, project_id)?;
    let mut results = Vec::new();

    let mut searchable: Vec<(WikiKind, String, String, String)> = Vec::new();
    let mut push_entry = |kind: WikiKind, e: &WikiEntry| {
        searchable.push((kind.clone(), e.id.clone(), e.name.clone(), e.name.clone()));
        // Characters also match on just the first word of their name
        // (e.g. "Aragorn" for "Aragorn son of Arathorn").
        if kind == WikiKind::Character {
            if let Some(first) = e.name.split_whitespace().next() {
                if !first.eq_ignore_ascii_case(e.name.trim()) {
                    searchable.push((
                        kind.clone(),
                        e.id.clone(),
                        first.to_string(),
                        e.name.clone(),
                    ));
                }
            }
        }
        if matches!(
            kind,
            WikiKind::Character
                | WikiKind::Place
                | WikiKind::Event
                | WikiKind::Item
                | WikiKind::Concept
                | WikiKind::Category
        ) {
            for alias in &e.aliases {
                let alias = alias.trim();
                if alias.is_empty() {
                    continue;
                }
                searchable.push((
                    kind.clone(),
                    e.id.clone(),
                    alias.to_string(),
                    e.name.clone(),
                ));
            }
        }
    };
    for e in &wiki.characters {
        push_entry(WikiKind::Character, e);
    }
    for e in &wiki.places {
        push_entry(WikiKind::Place, e);
    }
    for e in &wiki.events {
        push_entry(WikiKind::Event, e);
    }
    for e in &wiki.items {
        push_entry(WikiKind::Item, e);
    }
    for e in &wiki.concepts {
        push_entry(WikiKind::Concept, e);
    }
    for e in &wiki.categories {
        push_entry(WikiKind::Category, e);
    }

    searchable.sort_by(|a, b| b.2.len().cmp(&a.2.len()));

    let compiled: Vec<(WikiKind, String, Regex, String)> = searchable
        .into_iter()
        .filter_map(|(kind, id, match_text, canonical_name)| {
            let trimmed = match_text.trim();
            if trimmed.is_empty() {
                return None;
            }
            let pattern = format!(r"(?i)\b{}\b", regex::escape(trimmed));
            Regex::new(&pattern)
                .ok()
                .map(|re| (kind, id, re, canonical_name))
        })
        .collect();

    for ch in &mut project.chapters {
        let md_path = chapter_md_path(root, project_id, &ch.id);
        let text = if md_path.exists() {
            fs::read_to_string(&md_path).unwrap_or_default()
        } else {
            String::new()
        };
        let mut added = Vec::new();
        for (kind, id, re, canonical_name) in &compiled {
            if ch.objects.iter().any(|o| o.kind == *kind && o.id == *id) {
                continue;
            }
            if re.is_match(&text) {
                ch.objects.push(ChapterObject {
                    kind: kind.clone(),
                    id: id.clone(),
                    source: "auto".into(),
                    important: false,
                    blob_note: String::new(),
                });
                added.push(ChapterObjectRef {
                    kind: kind.clone(),
                    id: id.clone(),
                    name: canonical_name.clone(),
                });
            }
        }
        if !added.is_empty() {
            results.push(AutodiscoverResult {
                chapter_id: ch.id.clone(),
                chapter_title: ch.title.clone(),
                added,
            });
        }
    }

    save_project_touched(root, &mut project)?;
    Ok(results)
}
