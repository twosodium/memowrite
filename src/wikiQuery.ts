import { WIKI_KINDS, type WikiEntry, type WikiKind } from "./types";

/** Clause for wiki query parsing. */
type WikiQueryClause =
  | {
      field: "text" | "name" | "alias" | "category";
      value: string;
      not: boolean;
    }
  | { field: "kind"; value: WikiKind; not: boolean };

const FIELD_ALIASES: Record<string, WikiQueryClause["field"]> = {
  name: "name",
  n: "name",
  alias: "alias",
  a: "alias",
  category: "category",
  c: "category",
  tag: "category",
  t: "category",
  kind: "kind",
  type: "kind",
  k: "kind",
};

function parseKind(raw: string): WikiKind | null {
  const key = raw.trim().toLowerCase();
  const singular = key.replace(/s$/, "");
  if ((WIKI_KINDS as string[]).includes(key)) return key as WikiKind;
  if ((WIKI_KINDS as string[]).includes(singular)) return singular as WikiKind;
  const map: Record<string, WikiKind> = {
    characters: "character",
    places: "place",
    events: "event",
    items: "item",
    concepts: "concept",
    themes: "theme",
    categories: "category",
  };
  return map[key] ?? null;
}

function tokenize(query: string): string[] {
  const tokens: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) {
    if (m[1] != null) {
      if (m[1].trim()) tokens.push(m[1].trim());
    } else if (m[2]) {
      tokens.push(m[2]);
    }
  }
  return tokens;
}

function parseWikiQuery(query: string): WikiQueryClause[] {
  const clauses: WikiQueryClause[] = [];
  for (const raw of tokenize(query)) {
    let token = raw;
    let not = false;
    if (token.startsWith("-") && token.length > 1) {
      not = true;
      token = token.slice(1);
    }
    const colon = token.indexOf(":");
    if (colon > 0) {
      const fieldKey = token.slice(0, colon).toLowerCase();
      const value = token.slice(colon + 1).trim();
      const field = FIELD_ALIASES[fieldKey];
      if (field && value) {
        if (field === "kind") {
          const kind = parseKind(value);
          if (kind) {
            clauses.push({ field: "kind", value: kind, not });
            continue;
          }
        } else {
          clauses.push({ field, value: value.toLowerCase(), not });
          continue;
        }
      }
    }
    clauses.push({ field: "text", value: token.toLowerCase(), not });
  }
  return clauses;
}

function textHaystack(e: WikiEntry): string {
  return [e.name, ...(e.aliases || []), ...(e.categories || [])]
    .join("\n")
    .toLowerCase();
}

function clauseMatches(e: WikiEntry, clause: WikiQueryClause): boolean {
  let hit = false;
  switch (clause.field) {
    case "text":
      hit = textHaystack(e).includes(clause.value);
      break;
    case "name":
      hit = e.name.toLowerCase().includes(clause.value);
      break;
    case "alias":
      hit = (e.aliases || []).some((a) =>
        a.toLowerCase().includes(clause.value),
      );
      break;
    case "category":
      hit = (e.categories || []).some((c) =>
        c.toLowerCase().includes(clause.value),
      );
      break;
    case "kind":
      hit = e.kind === clause.value;
      break;
  }
  return clause.not ? !hit : hit;
}

export function entryMatchesWikiQuery(e: WikiEntry, query: string): boolean {
  const clauses = parseWikiQuery(query);
  if (clauses.length === 0) return true;
  return clauses.every((c) => clauseMatches(e, c));
}

export const WIKI_QUERY_HINT =
  'Try kind:character category:faction name:charname or "exact phrase." Prefix - to exclude something.';
