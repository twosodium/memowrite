export type WikiKind =
  | "character"
  | "place"
  | "event"
  | "concept"
  | "theme"
  | "item"
  | "category";

export interface ProjectSummary {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  path: string;
}

export interface ChapterObject {
  kind: WikiKind;
  id: string;
  source: string;
  important: boolean;
  blob_note: string;
}

export interface ChapterMeta {
  id: string;
  title: string;
  summary: string;
  order: number;
  /** False = unnumbered front/back matter */
  numbered?: boolean;
  objects: ChapterObject[];
}

/** Note body in .notes/{id}.md */
export interface ChapterNote {
  id: string;
  body: string;
}

export interface Project {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  chapters: ChapterMeta[];
  backup?: BackupSettings;
  cover_front?: string | null;
  cover_back?: string | null;
  plot_summary?: string;
}

export interface BackupSettings {
  directory: string | null;
  /** 0 disables automatic backups */
  interval_minutes: number;
  last_backup_at: string | null;
  last_backup_paths: string[];
}

export interface BackupResult {
  manuscript_md: string;
  manuscript_docx: string;
  notes_md: string;
  wiki_dir: string;
  wiki_count: number;
  backed_up_at: string;
}

export interface GraphChapterRef {
  id: string;
  title: string;
  order: number;
}

export interface GraphNode {
  id: string;
  kind: WikiKind;
  name: string;
}

export interface GraphEdge {
  a_id: string;
  a_kind: WikiKind;
  b_id: string;
  b_kind: WikiKind;
  weight: number;
  chapters: GraphChapterRef[];
}

export interface CoappearanceGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface WikiEntry {
  id: string;
  kind: WikiKind;
  name: string;
  aliases: string[];
  /** @deprecated */
  description?: string;
  appearance_and_character: string;
  history: string;
  /** Unified Markdown profile body (supersedes appearance_and_character + history). */
  body?: string;
  trivia?: string;
  /** @deprecated */
  appearance?: string;
  /** @deprecated */
  character_history?: string;
  categories: string[];
  /** Categories referenced via a "see:" subtitle link (not membership). */
  see_categories?: string[];
  images: string[];
  profile_image: string | null;
  born?: string | null;
  died?: string | null;
  date?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WikiBundle {
  characters: WikiEntry[];
  places: WikiEntry[];
  events: WikiEntry[];
  concepts: WikiEntry[];
  themes: WikiEntry[];
  items: WikiEntry[];
  categories: WikiEntry[];
}

export interface ProjectDetail {
  project: Project;
  wiki: WikiBundle;
}

export interface ChapterContent {
  meta: ChapterMeta;
  markdown: string;
}

export interface AppearanceNode {
  project_id: string;
  project_name: string;
  chapter_id: string;
  chapter_title: string;
  chapter_order: number;
  /** Null if unnumbered */
  chapter_number?: number | null;
  important: boolean;
  source: string;
  blob_note: string;
}

export interface AutodiscoverResult {
  chapter_id: string;
  chapter_title: string;
  added: { kind: WikiKind; id: string; name: string }[];
}

export const WIKI_KINDS: WikiKind[] = [
  "character",
  "place",
  "event",
  "item",
  "concept",
  "theme",
  "category",
];

const WIKI_BUNDLE_KEYS: Record<WikiKind, keyof WikiBundle> = {
  character: "characters",
  place: "places",
  event: "events",
  item: "items",
  concept: "concepts",
  theme: "themes",
  category: "categories",
};

export function kindLabel(kind: WikiKind): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

export function kindPlural(kind: WikiKind): string {
  if (kind === "concept") return "Concepts";
  if (kind === "category") return "Categories";
  return kindLabel(kind) + "s";
}

export function entriesForKind(wiki: WikiBundle, kind: WikiKind): WikiEntry[] {
  return wiki[WIKI_BUNDLE_KEYS[kind]] ?? [];
}

export function allWikiEntries(wiki: WikiBundle): WikiEntry[] {
  return WIKI_KINDS.flatMap((k) => entriesForKind(wiki, k));
}

export function contentWikiEntries(wiki: WikiBundle): WikiEntry[] {
  return allWikiEntries(wiki).filter((e) => e.kind !== "category");
}

export function findEntry(
  wiki: WikiBundle,
  kind: WikiKind,
  id: string,
): WikiEntry | undefined {
  return entriesForKind(wiki, kind).find((e) => e.id === id);
}

export function findCategoryByName(
  wiki: WikiBundle,
  name: string,
): WikiEntry | undefined {
  const needle = normalizeCategoryPath(name).toLowerCase();
  if (!needle) return undefined;
  return entriesForKind(wiki, "category").find(
    (e) => normalizeCategoryPath(e.name).toLowerCase() === needle,
  );
}

export function pagesInCategory(
  wiki: WikiBundle,
  categoryName: string,
): WikiEntry[] {
  const needle = normalizeCategoryPath(categoryName).toLowerCase();
  if (!needle) return [];
  return contentWikiEntries(wiki)
    .filter((e) =>
      (e.categories || []).some(
        (c) => normalizeCategoryPath(c).toLowerCase() === needle,
      ),
    )
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

export function subcategoriesOf(
  wiki: WikiBundle,
  categoryName: string,
): WikiEntry[] {
  const needle = normalizeCategoryPath(categoryName).toLowerCase();
  if (!needle) return [];
  const byId = new Map<string, WikiEntry>();

  for (const e of entriesForKind(wiki, "category")) {
    if (
      (e.categories || []).some(
        (c) => normalizeCategoryPath(c).toLowerCase() === needle,
      )
    ) {
      byId.set(e.id, e);
    }
  }

  return [...byId.values()].sort((a, b) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  );
}

/** Membership ancestor check (no path prefixes). */
export function isCategoryAncestor(
  wiki: WikiBundle,
  maybeAncestor: string,
  name: string,
): boolean {
  const ancestor = normalizeCategoryPath(maybeAncestor).toLowerCase();
  const start = normalizeCategoryPath(name).toLowerCase();
  if (!ancestor || !start || ancestor === start) return false;

  const visited = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    if (cur === ancestor) return true;
    const entry = findCategoryByName(wiki, cur);
    for (const c of entry?.categories || []) {
      const p = normalizeCategoryPath(c).toLowerCase();
      if (p) queue.push(p);
    }
  }
  return false;
}

/** Leaf-only category name (legacy paths keep the last segment). */
export function normalizeCategoryPath(raw: string): string {
  const parts = raw
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts[parts.length - 1] || "";
}

export function primaryBodyLabel(kind: WikiKind): string {
  if (
    kind === "place" ||
    kind === "item" ||
    kind === "category" ||
    kind === "concept" ||
    kind === "event"
  ) {
    return "Description";
  }
  return "Appearance and character";
}

/**
 * Build the initial unified Markdown body from the legacy primary/history
 * fields, prefilling `## ` section headers so users can restructure freely.
 */
export function buildInitialWikiBody(
  kind: WikiKind,
  primaryText: string,
  historyText: string,
): string {
  const primary = primaryText.trim();
  const history = historyText.trim();
  const includeHistory =
    history.length > 0 || (kind !== "event" && kind !== "category");

  const blocks: string[] = [`## ${primaryBodyLabel(kind)}`];
  if (primary) blocks.push(primary);
  if (includeHistory) {
    blocks.push("## History");
    if (history) blocks.push(history);
  }
  return blocks.join("\n\n") + "\n";
}

export function primaryBodyPlaceholder(kind: WikiKind): string {
  switch (kind) {
    case "place":
      return "What this place is like…";
    case "item":
      return "What it is…";
    case "event":
      return "What happened…";
    case "concept":
    case "theme":
      return "Meaning…";
    case "category":
      return "What this category covers…";
    default:
      return "Looks, mannerisms…";
  }
}

export function historyPlaceholder(kind: WikiKind): string {
  switch (kind) {
    case "place":
      return "Founding…";
    case "item":
      return "Origin…";
    case "event":
      return "Causes, aftermath...";
    case "category":
      return "How this category evolved…";
    default:
      return "Backstory…";
  }
}

export function kindSupportsAliases(kind: WikiKind): boolean {
  return kind !== "theme";
}

export type TodoTargetKind =
  | "chapter"
  | "character"
  | "place"
  | "event"
  | "item"
  | "concept"
  | "theme"
  | "category";

export interface TodoAssignment {
  kind: TodoTargetKind;
  id: string;
}

export interface TodoItem {
  id: string;
  title: string;
  notes: string;
  done: boolean;
  tags: string[];
  assignments: TodoAssignment[];
  created_at: string;
  updated_at: string;
}

export const TODO_TARGET_KINDS: TodoTargetKind[] = [
  "chapter",
  "character",
  "place",
  "event",
  "item",
  "concept",
  "theme",
  "category",
];

export function todoTargetLabel(kind: TodoTargetKind): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}
