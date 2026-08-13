import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { api } from "../api";
import type { ProjectOutletContext } from "../components/ProjectLayout";
import { WikiImage } from "../components/WikiImage";
import {
  WikiSearchBar,
  entryMatchesCategoryFilter,
} from "../components/WikiSearchBar";
import {
  buildWikiGroups,
  filterWikiGroups,
  kindBadgeClass,
  type WikiGroup,
  type WikiSubgroup,
} from "../wikiGrouping";
import {
  WIKI_KINDS,
  entriesForKind,
  kindLabel,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "../types";

function EntryCard({
  projectId,
  entry,
}: {
  projectId: string;
  entry: WikiEntry;
}) {
  return (
    <Link
      to={`/project/${projectId}/wiki/${entry.kind}/${entry.id}`}
      className="wiki-card"
    >
      <WikiImage
        projectId={projectId}
        filename={entry.profile_image}
        className="wiki-avatar"
        alt=""
        fallbackLabel={entry.name}
      />
      <div>
        <strong>{entry.name}</strong>
        <div className="tag-row">
          <span className={kindBadgeClass(entry.kind)}>
            {kindLabel(entry.kind)}
          </span>
          {(entry.categories || []).map((c) => (
            <span key={c} className="tag" title={c}>
              {c}
            </span>
          ))}
        </div>
        {(entry.appearance_and_character ||
          entry.history ||
          entry.appearance ||
          entry.character_history ||
          entry.description) && (
          <p className="muted small clamp">
            {entry.appearance_and_character ||
              entry.history ||
              entry.appearance ||
              entry.character_history ||
              entry.description}
          </p>
        )}
      </div>
    </Link>
  );
}

function SubgroupBlock({
  projectId,
  sub,
  mode,
  depth = 0,
}: {
  projectId: string;
  sub: WikiSubgroup;
  mode: "type" | "category";
  depth?: number;
}) {
  return (
    <div
      className={`wiki-subgroup ${depth > 0 ? "nested" : ""}`}
      style={depth > 0 ? { marginLeft: `${depth * 1.1}rem` } : undefined}
    >
      <h3 className="wiki-subgroup-title">
        {mode === "type" || sub.key.startsWith("category:") ? (
          <span className="tag" title={sub.key.replace(/^category:/, "")}>
            {sub.label}
          </span>
        ) : (
          <span className={kindBadgeClass(sub.key.replace("type:", ""))}>
            {sub.label}
          </span>
        )}
      </h3>
      {sub.entries.length > 0 && (
        <ul className="wiki-grid">
          {sub.entries.map((e) => (
            <li key={e.id}>
              <EntryCard projectId={projectId} entry={e} />
            </li>
          ))}
        </ul>
      )}
      {sub.children.map((child) => (
        <SubgroupBlock
          key={child.key}
          projectId={projectId}
          sub={child}
          mode={mode}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}

function TagGroupBlock({
  projectId,
  group,
  depth = 0,
}: {
  projectId: string;
  group: WikiGroup;
  depth?: number;
}) {
  const hasHeading = !!group.label;
  return (
    <section
      className={`wiki-group-section ${depth > 0 ? "nested-tag" : ""}`}
      style={depth > 0 ? { marginLeft: `${depth * 1.1}rem` } : undefined}
    >
      {hasHeading && (
        <h2 className="wiki-group-title">
          <span className="tag" title={group.key.replace(/^category:/, "")}>
            {group.label}
          </span>
        </h2>
      )}
      {group.entries.length > 0 && (
        <ul className="wiki-grid">
          {group.entries.map((e) => (
            <li key={e.id}>
              <EntryCard projectId={projectId} entry={e} />
            </li>
          ))}
        </ul>
      )}
      {group.subgroups.map((sub) => (
        <SubgroupBlock
          key={sub.key}
          projectId={projectId}
          sub={sub}
          mode="category"
        />
      ))}
      {group.children.map((child) => (
        <TagGroupBlock
          key={child.key}
          projectId={projectId}
          group={child}
          depth={depth + 1}
        />
      ))}
    </section>
  );
}

export function WikiDirectoryPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const {
    refreshExplorer,
    wikiGroupMode,
    setWikiGroupMode,
    wikiSortMode,
    setWikiSortMode,
    wikiQuery,
    setWikiQuery,
    wikiCategoryFilter,
    setWikiCategoryFilter,
    wikiCategoryOptions,
  } = useOutletContext<ProjectOutletContext>();
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const [projectName, setProjectName] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [createKind, setCreateKind] = useState<WikiKind>("character");
  const [createName, setCreateName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.all([api.listWiki(projectId), api.getProject(projectId)]).then(
      ([w, d]) => {
        setWiki(w);
        setProjectName(d.project.name);
      },
    );
  }, [projectId]);

  const categoryOptions = useMemo(() => {
    if (wikiCategoryOptions.length > 0) return wikiCategoryOptions;
    if (!wiki) return [];
    return entriesForKind(wiki, "category").map((c) => c.name);
  }, [wiki, wikiCategoryOptions]);

  const filteredWiki = useMemo(() => {
    if (!wiki) return null;
    if (wikiCategoryFilter.length === 0) return wiki;
    const keep = (list: WikiEntry[]) =>
      list.filter((e) => entryMatchesCategoryFilter(e, wikiCategoryFilter));
    return {
      characters: keep(wiki.characters),
      places: keep(wiki.places),
      events: keep(wiki.events),
      concepts: keep(wiki.concepts),
      themes: keep(wiki.themes),
      items: keep(wiki.items),
      categories: keep(wiki.categories),
    } satisfies WikiBundle;
  }, [wiki, wikiCategoryFilter]);

  const groups = useMemo(() => {
    if (!filteredWiki) return [];
    return filterWikiGroups(
      buildWikiGroups(filteredWiki, wikiGroupMode, wikiSortMode),
      wikiQuery,
    );
  }, [filteredWiki, wikiGroupMode, wikiSortMode, wikiQuery]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!createName.trim()) return;
    setCreating(true);
    try {
      const entry = await api.createWikiEntry(
        projectId,
        createKind,
        createName.trim(),
      );
      setAddOpen(false);
      setCreateName("");
      const w = await api.listWiki(projectId);
      setWiki(w);
      await refreshExplorer();
      navigate(`/project/${projectId}/wiki/${entry.kind}/${entry.id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page wiki-dir">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <Link to={`/project/${projectId}`}>
          {projectName || "Project"}
        </Link>
        <span>/</span>
        <span>Wiki</span>
      </nav>

      <header className="page-header row">
        <div>
          <h1>Wiki</h1>
          <p className="lede">
            Characters, places, events, items, concepts, themes, and categories
            for this novel.
          </p>
        </div>
          <div className="header-actions">
          <button
            type="button"
            className="btn"
            onClick={() => setAddOpen(true)}
          >
            Add new entry
          </button>
          <div className="wiki-mode-toggle large">
            <button
              type="button"
              className={wikiGroupMode === "type" ? "active" : ""}
              onClick={() => setWikiGroupMode("type")}
            >
              By type
            </button>
            <button
              type="button"
              className={wikiGroupMode === "category" ? "active" : ""}
              onClick={() => setWikiGroupMode("category")}
            >
              By category
            </button>
          </div>
          <div className="wiki-mode-toggle large">
            <button
              type="button"
              className={wikiSortMode === "name" ? "active" : ""}
              onClick={() => setWikiSortMode("name")}
              title="Alphabetical by name"
            >
              A–Z name
            </button>
            <button
              type="button"
              className={wikiSortMode === "category" ? "active" : ""}
              onClick={() => setWikiSortMode("category")}
              title="Alphabetical by primary category"
            >
              A–Z category
            </button>
          </div>
        </div>
      </header>

      <div className="wiki-dir-toolbar">
        <WikiSearchBar
          query={wikiQuery}
          onQueryChange={setWikiQuery}
          categoryOptions={categoryOptions}
          selectedCategories={wikiCategoryFilter}
          onSelectedCategoriesChange={setWikiCategoryFilter}
          placeholder='Search… kind:character "house stark"'
        />
        <p className="muted small wiki-mode-hint">
          {wikiGroupMode === "type"
            ? "Grouped by type; nest categories via the Categories field on a category page."
            : "Grouped by category; empty nested categories still appear."}
        </p>
      </div>

      {groups.length === 0 && (
        <p className="muted">
          {wikiQuery.trim() || wikiCategoryFilter.length > 0
            ? "No entries match that search."
            : "No wiki entries yet."}
        </p>
      )}

      {wikiGroupMode === "category"
        ? groups.map((group) => (
            <TagGroupBlock
              key={group.key}
              projectId={projectId}
              group={group}
            />
          ))
        : groups.map((group) => (
            <section key={group.key} className="wiki-group-section">
              {group.label && (
                <h2 className="wiki-group-title">{group.label}</h2>
              )}
              {group.entries.length > 0 && (
                <ul className="wiki-grid">
                  {group.entries.map((e) => (
                    <li key={e.id}>
                      <EntryCard projectId={projectId} entry={e} />
                    </li>
                  ))}
                </ul>
              )}
              {group.subgroups.map((sub) => (
                <SubgroupBlock
                  key={sub.key}
                  projectId={projectId}
                  sub={sub}
                  mode="type"
                />
              ))}
            </section>
          ))}

      {addOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setAddOpen(false)}
        >
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Add new wiki entry"
            onClick={(e) => e.stopPropagation()}
            onSubmit={onCreate}
          >
            <h3>Add new entry</h3>
            <label className="block-label">
              Type
              <select
                value={createKind}
                onChange={(e) => setCreateKind(e.target.value as WikiKind)}
              >
                {WIKI_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {kindLabel(k)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block-label">
              Name
              <input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={`${kindLabel(createKind)} name…`}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setAddOpen(false);
                  }
                }}
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn"
                disabled={creating || !createName.trim()}
              >
                {creating ? "Creating…" : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
