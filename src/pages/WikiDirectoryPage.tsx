import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { api } from "../api";
import type { ProjectOutletContext } from "../components/ProjectLayout";
import { WikiImage } from "../components/WikiImage";
import {
  WikiSearchBar,
  entryMatchesCategoryFilter,
} from "../components/WikiSearchBar";
import { kindBadgeClass } from "../wikiGrouping";
import {
  WIKI_KINDS,
  allWikiEntries,
  entriesForKind,
  kindLabel,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "../types";
import { entryMatchesWikiQuery } from "../wikiQuery";
import { groupEntriesAlphabetically } from "./WikiKindIndexPage";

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
      </div>
    </Link>
  );
}

export function WikiDirectoryPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const {
    refreshExplorer,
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

  const entries = useMemo(() => {
    if (!wiki) return [];
    const q = wikiQuery.trim();
    return allWikiEntries(wiki).filter(
      (e) =>
        entryMatchesCategoryFilter(e, wikiCategoryFilter) &&
        (!q || entryMatchesWikiQuery(e, q)),
    );
  }, [wiki, wikiQuery, wikiCategoryFilter]);

  const sections = useMemo(
    () => groupEntriesAlphabetically(entries),
    [entries],
  );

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
      <button
        type="button"
        className="back-btn"
        onClick={() => navigate(-1)}
        aria-label="Go back"
        title="Go back"
      >
        ←
      </button>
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
      </div>

      {sections.length === 0 ? (
        <p className="muted">
          {wikiQuery.trim() || wikiCategoryFilter.length > 0
            ? "No entries match that search."
            : "No wiki entries yet."}
        </p>
      ) : (
        <div className="wiki-alpha">
          <nav className="wiki-alpha-jump" aria-label="Alphabet">
            {sections.map((s) => (
              <a key={s.letter} href={`#alpha-${s.letter}`}>
                {s.letter}
              </a>
            ))}
          </nav>
          {sections.map((s) => (
            <section
              key={s.letter}
              id={`alpha-${s.letter}`}
              className="wiki-alpha-section"
            >
              <h2 className="wiki-alpha-letter">{s.letter}</h2>
              <ul className="wiki-grid">
                {s.entries.map((e) => (
                  <li key={`${e.kind}:${e.id}`}>
                    <EntryCard projectId={projectId} entry={e} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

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
