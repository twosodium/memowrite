use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "snake_case")]
pub enum WikiKind {
    Character,
    Place,
    Event,
    Concept,
    Theme,
    Item,
    Category,
}

impl WikiKind {
    pub fn folder(&self) -> &'static str {
        match self {
            WikiKind::Character => "characters",
            WikiKind::Place => "places",
            WikiKind::Event => "events",
            WikiKind::Concept => "concepts",
            WikiKind::Theme => "themes",
            WikiKind::Item => "items",
            WikiKind::Category => "categories",
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            WikiKind::Character => "Character",
            WikiKind::Place => "Place",
            WikiKind::Event => "Event",
            WikiKind::Concept => "Concept",
            WikiKind::Theme => "Theme",
            WikiKind::Item => "Item",
            WikiKind::Category => "Category",
        }
    }

    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "character" | "characters" => Some(WikiKind::Character),
            "place" | "places" => Some(WikiKind::Place),
            "event" | "events" => Some(WikiKind::Event),
            "concept" | "concepts" => Some(WikiKind::Concept),
            "theme" | "themes" => Some(WikiKind::Theme),
            "item" | "items" => Some(WikiKind::Item),
            "category" | "categories" => Some(WikiKind::Category),
            _ => None,
        }
    }

    pub fn all() -> [WikiKind; 7] {
        [
            WikiKind::Character,
            WikiKind::Place,
            WikiKind::Event,
            WikiKind::Item,
            WikiKind::Concept,
            WikiKind::Theme,
            WikiKind::Category,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LibraryIndex {
    pub projects: Vec<ProjectSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub chapters: Vec<ChapterMeta>,
    #[serde(default)]
    pub backup: BackupSettings,
    #[serde(default)]
    pub cover_front: Option<String>,
    #[serde(default)]
    pub cover_back: Option<String>,
    #[serde(default)]
    pub plot_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupSettings {
    /// Empty → project/backups
    #[serde(default)]
    pub directory: Option<String>,
    /// 0 disables automatic backups
    #[serde(default = "default_backup_interval")]
    pub interval_minutes: u32,
    #[serde(default)]
    pub last_backup_at: Option<String>,
    #[serde(default)]
    pub last_backup_paths: Vec<String>,
}

fn default_backup_interval() -> u32 {
    15
}

impl Default for BackupSettings {
    fn default() -> Self {
        Self {
            directory: None,
            interval_minutes: default_backup_interval(),
            last_backup_at: None,
            last_backup_paths: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupResult {
    pub manuscript_md: String,
    pub manuscript_docx: String,
    pub notes_md: String,
    pub wiki_dir: String,
    pub wiki_count: u32,
    pub backed_up_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphChapterRef {
    pub id: String,
    pub title: String,
    pub order: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    pub kind: WikiKind,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub a_id: String,
    pub a_kind: WikiKind,
    pub b_id: String,
    pub b_kind: WikiKind,
    pub weight: u32,
    pub chapters: Vec<GraphChapterRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoappearanceGraph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterMeta {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub order: u32,
    /// False = unnumbered (prologue, etc.)
    #[serde(default = "default_true")]
    pub numbered: bool,
    pub objects: Vec<ChapterObject>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterObject {
    pub kind: WikiKind,
    pub id: String,
    pub source: String,
    pub important: bool,
    pub blob_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WikiEntry {
    pub id: String,
    pub kind: WikiKind,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    /// Legacy; migrated into history
    #[serde(default)]
    pub description: String,
    #[serde(default, alias = "appearance")]
    pub appearance_and_character: String,
    #[serde(default, alias = "character_history")]
    pub history: String,
    /// Unified Markdown profile body (supersedes appearance_and_character + history).
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub trivia: String,
    /// Legacy JSON key: tags
    #[serde(default, alias = "tags")]
    pub categories: Vec<String>,
    /// Categories referenced as a "see:" cross-link, not membership.
    #[serde(default)]
    pub see_categories: Vec<String>,
    pub images: Vec<String>,
    pub profile_image: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub born: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub died: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDetail {
    pub project: Project,
    pub wiki: WikiBundle,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct WikiBundle {
    pub characters: Vec<WikiEntry>,
    pub places: Vec<WikiEntry>,
    pub events: Vec<WikiEntry>,
    pub concepts: Vec<WikiEntry>,
    pub themes: Vec<WikiEntry>,
    #[serde(default)]
    pub items: Vec<WikiEntry>,
    #[serde(default)]
    pub categories: Vec<WikiEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterContent {
    pub meta: ChapterMeta,
    pub markdown: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppearanceNode {
    pub project_id: String,
    pub project_name: String,
    pub chapter_id: String,
    pub chapter_title: String,
    pub chapter_order: u32,
    /// Among numbered chapters only
    #[serde(default)]
    pub chapter_number: Option<u32>,
    pub important: bool,
    pub source: String,
    pub blob_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutodiscoverResult {
    pub chapter_id: String,
    pub chapter_title: String,
    pub added: Vec<ChapterObjectRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterObjectRef {
    pub kind: WikiKind,
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterNote {
    pub id: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TodoTargetKind {
    Chapter,
    Character,
    Place,
    Event,
    Item,
    Concept,
    Theme,
    Category,
}

impl TodoTargetKind {
    pub fn from_str(s: &str) -> Option<Self> {
        match s {
            "chapter" | "chapters" => Some(TodoTargetKind::Chapter),
            "character" | "characters" => Some(TodoTargetKind::Character),
            "place" | "places" => Some(TodoTargetKind::Place),
            "event" | "events" => Some(TodoTargetKind::Event),
            "item" | "items" => Some(TodoTargetKind::Item),
            "concept" | "concepts" => Some(TodoTargetKind::Concept),
            "theme" | "themes" => Some(TodoTargetKind::Theme),
            "category" | "categories" => Some(TodoTargetKind::Category),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TodoAssignment {
    pub kind: TodoTargetKind,
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TodoItem {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub done: bool,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub assignments: Vec<TodoAssignment>,
    pub created_at: String,
    pub updated_at: String,
}
