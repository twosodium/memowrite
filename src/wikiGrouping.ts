import {
  WIKI_KINDS,
  contentWikiEntries,
  entriesForKind,
  kindPlural,
  normalizeCategoryPath,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "./types";
import { entryMatchesWikiQuery } from "./wikiQuery";

export type WikiGroupMode = "type" | "category";
export type WikiSortMode = "name" | "category";

const GROUP_STORAGE_KEY = "memowrite.wikiGroupMode";
const SORT_STORAGE_KEY = "memowrite.wikiSortMode";
const QUERY_STORAGE_KEY = "memowrite.wikiQuery";

export function loadWikiGroupMode(): WikiGroupMode {
  const v = localStorage.getItem(GROUP_STORAGE_KEY);
  return v === "category" || v === "tag" ? "category" : "type";
}

export function saveWikiGroupMode(mode: WikiGroupMode) {
  localStorage.setItem(GROUP_STORAGE_KEY, mode);
}

export function loadWikiSortMode(): WikiSortMode {
  const v = localStorage.getItem(SORT_STORAGE_KEY);
  return v === "category" || v === "tag" ? "category" : "name";
}

export function saveWikiSortMode(mode: WikiSortMode) {
  localStorage.setItem(SORT_STORAGE_KEY, mode);
}

export function loadWikiQuery(): string {
  return localStorage.getItem(QUERY_STORAGE_KEY) || "";
}

export function saveWikiQuery(query: string) {
  localStorage.setItem(QUERY_STORAGE_KEY, query);
}

export interface WikiSubgroup {
  key: string;
  label: string;
  entries: WikiEntry[];
  children: WikiSubgroup[];
}

export interface WikiGroup {
  key: string;
  label: string;
  entries: WikiEntry[];
  subgroups: WikiSubgroup[];
  children: WikiGroup[];
}

function entryCategories(e: WikiEntry): string[] {
  return (e.categories || [])
    .map(normalizeCategoryPath)
    .filter(Boolean);
}

function primaryCategory(e: WikiEntry): string {
  const cats = entryCategories(e).sort((a, b) => a.localeCompare(b));
  return cats[0] || "";
}

function sortEntries(entries: WikiEntry[], sort: WikiSortMode): WikiEntry[] {
  return [...entries].sort((a, b) => {
    if (sort === "category") {
      const ca = primaryCategory(a);
      const cb = primaryCategory(b);
      if (!ca && cb) return 1;
      if (ca && !cb) return -1;
      const catCmp = ca.toLowerCase().localeCompare(cb.toLowerCase());
      if (catCmp !== 0) return catCmp;
    }
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });
}

function sortLabels(a: string, b: string): number {
  return a.localeCompare(b);
}

function categoryEntryParent(e: WikiEntry): string {
  return primaryCategory(e);
}

interface CatTreeNode {
  path: string;
  label: string;
  entries: WikiEntry[];
  children: Map<string, CatTreeNode>;
}

function emptyCatNode(path: string, label: string): CatTreeNode {
  return { path, label, entries: [], children: new Map() };
}

/** Nest category folders by parent membership on category pages. */
function buildMembershipCatTree(
  wiki: WikiBundle,
  entries: WikiEntry[],
): Map<string, CatTreeNode> {
  const root = new Map<string, CatTreeNode>();
  const parentOf = new Map<string, string>();
  for (const c of entriesForKind(wiki, "category")) {
    const parent = primaryCategory(c);
    if (parent) parentOf.set(c.name.toLowerCase(), parent);
  }

  function ensureNode(leafRaw: string): CatTreeNode {
    const leaf = normalizeCategoryPath(leafRaw);
    const chain: string[] = [];
    let cur: string | undefined = leaf;
    const seen = new Set<string>();
    while (cur) {
      const key = cur.toLowerCase();
      if (seen.has(key)) break;
      seen.add(key);
      chain.unshift(cur);
      cur = parentOf.get(key);
    }
    let map = root;
    let node: CatTreeNode | undefined;
    for (const part of chain) {
      const key = part.toLowerCase();
      let next = map.get(key);
      if (!next) {
        next = emptyCatNode(part, part);
        map.set(key, next);
      }
      node = next;
      map = next.children;
    }
    return node!;
  }

  for (const c of entriesForKind(wiki, "category")) {
    ensureNode(c.name);
  }
  for (const e of entries) {
    for (const cat of entryCategories(e)) {
      const node = ensureNode(cat);
      if (!node.entries.some((x) => x.id === e.id)) {
        node.entries.push(e);
      }
    }
  }
  return root;
}

function nestCategoryPageSubgroups(
  categories: WikiEntry[],
  sort: WikiSortMode,
): WikiSubgroup[] {
  const byLower = new Map(
    categories.map((c) => [c.name.toLowerCase(), c] as const),
  );
  const childrenOf = new Map<string, WikiEntry[]>();
  const childIds = new Set<string>();

  for (const c of categories) {
    const parent = categoryEntryParent(c);
    if (!parent) continue;
    const key = parent.toLowerCase();
    const list = childrenOf.get(key) || [];
    list.push(c);
    childrenOf.set(key, list);
    childIds.add(c.id);
  }

  function kidsUnder(parentName: string): WikiSubgroup[] {
    const kids = sortEntries(
      childrenOf.get(parentName.toLowerCase()) || [],
      sort,
    );
    return kids.map((kid) => ({
      key: `category:${kid.name}`,
      label: kid.name,
      entries: [kid],
      children: kidsUnder(kid.name),
    }));
  }

  const roots = sortEntries(
    categories.filter((c) => !childIds.has(c.id)),
    sort,
  );

  const subgroups: WikiSubgroup[] = roots.map((r) => ({
    key: `category:${r.name}`,
    label: r.name,
    entries: [r],
    children: kidsUnder(r.name),
  }));

  for (const key of [...childrenOf.keys()].sort()) {
    if (byLower.has(key)) continue;
    if (roots.some((r) => r.name.toLowerCase() === key)) continue;
    const sample = childrenOf.get(key)?.[0];
    const label =
      sample?.categories?.find((c) => c.toLowerCase() === key) || key;
    subgroups.push({
      key: `category:${key}`,
      label: normalizeCategoryPath(label),
      entries: [],
      children: kidsUnder(key),
    });
  }

  return subgroups;
}

function catTreeToGroups(
  nodes: Map<string, CatTreeNode>,
  typeSubgroupsFor: (entries: WikiEntry[]) => WikiSubgroup[],
): WikiGroup[] {
  return [...nodes.values()]
    .sort((a, b) => sortLabels(a.label, b.label))
    .map((node) => ({
      key: `category:${node.path}`,
      label: node.label,
      entries: [] as WikiEntry[],
      subgroups: typeSubgroupsFor(node.entries),
      children: catTreeToGroups(node.children, typeSubgroupsFor),
    }));
}

function groupEntriesByType(
  entries: WikiEntry[],
  sort: WikiSortMode,
): WikiSubgroup[] {
  return WIKI_KINDS.map((kind) => ({
    key: `type:${kind}`,
    label: kindPlural(kind),
    entries: sortEntries(
      entries.filter((e) => e.kind === kind),
      sort,
    ),
    children: [] as WikiSubgroup[],
  })).filter((g) => g.entries.length > 0);
}

function flatCategorySubgroups(
  entries: WikiEntry[],
  sort: WikiSortMode,
): WikiSubgroup[] {
  const byCat = new Map<string, { label: string; entries: WikiEntry[] }>();
  for (const e of entries) {
    for (const cat of entryCategories(e)) {
      const key = cat.toLowerCase();
      let bucket = byCat.get(key);
      if (!bucket) {
        bucket = { label: cat, entries: [] };
        byCat.set(key, bucket);
      }
      if (!bucket.entries.some((x) => x.id === e.id)) {
        bucket.entries.push(e);
      }
    }
  }
  return [...byCat.values()]
    .sort((a, b) => sortLabels(a.label, b.label))
    .map((b) => ({
      key: `category:${b.label}`,
      label: b.label,
      entries: sortEntries(b.entries, sort),
      children: [] as WikiSubgroup[],
    }));
}

function groupWikiByTypeThenCategory(
  wiki: WikiBundle,
  sort: WikiSortMode,
): WikiGroup[] {
  return WIKI_KINDS.map((kind) => {
    const entries = entriesForKind(wiki, kind);
    if (kind === "category") {
      const subgroups = nestCategoryPageSubgroups(entries, sort);
      return {
        key: `type:${kind}`,
        label: kindPlural(kind),
        entries: [] as WikiEntry[],
        subgroups,
        children: [] as WikiGroup[],
      };
    }
    const categorized = entries.filter((e) => entryCategories(e).length > 0);
    const uncategorized = entries.filter((e) => entryCategories(e).length === 0);
    // Content kinds: show only the tagged category name, not parent folders.
    const subgroups = flatCategorySubgroups(categorized, sort);
    return {
      key: `type:${kind}`,
      label: kindPlural(kind),
      entries: sortEntries(uncategorized, sort),
      subgroups,
      children: [] as WikiGroup[],
    };
  }).filter((g) => g.entries.length > 0 || g.subgroups.length > 0);
}

function groupWikiByCategoryThenType(
  wiki: WikiBundle,
  sort: WikiSortMode,
): WikiGroup[] {
  const content = contentWikiEntries(wiki);
  const categorized = content.filter((e) => entryCategories(e).length > 0);
  const uncategorized = content.filter((e) => entryCategories(e).length === 0);
  const groups = catTreeToGroups(
    buildMembershipCatTree(wiki, categorized),
    (entries) => groupEntriesByType(entries, sort),
  );
  if (uncategorized.length > 0) {
    groups.unshift({
      key: "category:__loose",
      label: "",
      entries: sortEntries(uncategorized, sort),
      subgroups: [],
      children: [],
    });
  }
  return groups;
}

export function buildWikiGroups(
  wiki: WikiBundle,
  mode: WikiGroupMode,
  sort: WikiSortMode = "name",
): WikiGroup[] {
  return mode === "category"
    ? groupWikiByCategoryThenType(wiki, sort)
    : groupWikiByTypeThenCategory(wiki, sort);
}

export function filterWikiGroups(
  groups: WikiGroup[],
  query: string,
): WikiGroup[] {
  const q = query.trim();
  if (!q) return groups;
  const qLower = q.toLowerCase();

  function filterSub(sub: WikiSubgroup): WikiSubgroup | null {
    const children = sub.children
      .map(filterSub)
      .filter((c): c is WikiSubgroup => c != null);
    const labelHit =
      sub.label.toLowerCase().includes(qLower) ||
      sub.key.toLowerCase().includes(qLower);
    const matched = sub.entries.filter((e) => entryMatchesWikiQuery(e, q));
    const entries = matched.length > 0 ? matched : labelHit ? sub.entries : [];
    if (entries.length === 0 && children.length === 0) return null;
    return { ...sub, entries, children };
  }

  function filterGroup(group: WikiGroup): WikiGroup | null {
    const entries = group.entries.filter((e) => entryMatchesWikiQuery(e, q));
    const subgroups = group.subgroups
      .map(filterSub)
      .filter((s): s is WikiSubgroup => s != null);
    const children = group.children
      .map(filterGroup)
      .filter((c): c is WikiGroup => c != null);
    const labelHit =
      !!group.label && group.label.toLowerCase().includes(qLower);
    if (entries.length === 0 && subgroups.length === 0 && children.length === 0) {
      if (!labelHit) return null;
      const restored = group.subgroups
        .map((s) => ({
          ...s,
          entries: s.entries.filter((e) => entryMatchesWikiQuery(e, q)),
          children: s.children
            .map(filterSub)
            .filter((c): c is WikiSubgroup => c != null),
        }))
        .filter((s) => s.entries.length > 0 || s.children.length > 0);
      const restoredChildren = group.children
        .map(filterGroup)
        .filter((c): c is WikiGroup => c != null);
      const restoredEntries = group.entries.filter((e) => entryMatchesWikiQuery(e, q));
      if (
        restoredEntries.length === 0 &&
        restored.length === 0 &&
        restoredChildren.length === 0
      ) {
        return null;
      }
      return {
        ...group,
        entries: restoredEntries,
        subgroups: restored,
        children: restoredChildren,
      };
    }
    return { ...group, entries, subgroups, children };
  }

  return groups.map(filterGroup).filter((g): g is WikiGroup => g != null);
}

export function kindBadgeClass(kind: WikiKind | string): string {
  return `kind-badge kind-${kind}`;
}
