import { useEffect, useMemo, useState } from "react";
import {
  Link,
  Navigate,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router-dom";
import { api } from "../api";
import type { ProjectOutletContext } from "../components/ProjectLayout";
import { WikiImage } from "../components/WikiImage";
import {
  WikiSearchBar,
  entryMatchesCategoryFilter,
} from "../components/WikiSearchBar";
import { entryMatchesWikiQuery } from "../wikiQuery";
import {
  WIKI_KINDS,
  entriesForKind,
  kindPlural,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "../types";

function isWikiKind(value: string): value is WikiKind {
  return (WIKI_KINDS as string[]).includes(value);
}

/** First letter bucket: A–Z or # for digits/symbols. */
export function alphaLetter(name: string): string {
  const ch = name.trim().charAt(0).toLocaleUpperCase();
  if (ch >= "A" && ch <= "Z") return ch;
  return "#";
}

export function groupEntriesAlphabetically(
  entries: WikiEntry[],
): { letter: string; entries: WikiEntry[] }[] {
  const sorted = [...entries].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  const map = new Map<string, WikiEntry[]>();
  for (const e of sorted) {
    const letter = alphaLetter(e.name);
    const list = map.get(letter) || [];
    list.push(e);
    map.set(letter, list);
  }
  const letters = [...map.keys()].sort((a, b) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b);
  });
  return letters.map((letter) => ({
    letter,
    entries: map.get(letter) || [],
  }));
}

/** Wikipedia-style A–Z index for one wiki kind. */
export function WikiKindIndexPage() {
  const { projectId = "", kind: kindParam = "" } = useParams();
  const navigate = useNavigate();
  const {
    wikiQuery,
    setWikiQuery,
    wikiCategoryFilter,
    setWikiCategoryFilter,
    wikiCategoryOptions,
  } = useOutletContext<ProjectOutletContext>();
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const [projectName, setProjectName] = useState("");
  const kind = isWikiKind(kindParam) ? kindParam : null;

  useEffect(() => {
    if (!kind) return;
    Promise.all([api.listWiki(projectId), api.getProject(projectId)]).then(
      ([w, d]) => {
        setWiki(w);
        setProjectName(d.project.name);
      },
    );
  }, [projectId, kind]);

  const categoryOptions = useMemo(() => {
    if (wikiCategoryOptions.length > 0) return wikiCategoryOptions;
    if (!wiki) return [];
    return entriesForKind(wiki, "category").map((c) => c.name);
  }, [wiki, wikiCategoryOptions]);

  const entries = useMemo(() => {
    if (!wiki || !kind) return [];
    const q = wikiQuery.trim();
    return entriesForKind(wiki, kind).filter(
      (e) =>
        entryMatchesCategoryFilter(e, wikiCategoryFilter) &&
        (!q || entryMatchesWikiQuery(e, q)),
    );
  }, [wiki, kind, wikiQuery, wikiCategoryFilter]);

  const sections = useMemo(
    () => groupEntriesAlphabetically(entries),
    [entries],
  );

  if (!kind) {
    return <Navigate to={`/project/${projectId}/wiki`} replace />;
  }

  const title = kindPlural(kind);

  return (
    <div className="page wiki-kind-index">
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
        <Link to={`/project/${projectId}`}>{projectName || "Project"}</Link>
        <span>/</span>
        <Link to={`/project/${projectId}/wiki`}>Wiki</Link>
        <span>/</span>
        <span>{title}</span>
      </nav>

      <header className="page-header">
        <h1>{title}</h1>
      </header>

      <WikiSearchBar
        query={wikiQuery}
        onQueryChange={setWikiQuery}
        categoryOptions={categoryOptions}
        selectedCategories={wikiCategoryFilter}
        onSelectedCategoriesChange={setWikiCategoryFilter}
        placeholder={`Search ${title.toLowerCase()}…`}
      />

      {sections.length === 0 ? (
        <p className="muted">
          {wikiQuery.trim() || wikiCategoryFilter.length > 0
            ? "No matches."
            : `No ${title.toLowerCase()} yet.`}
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
              <ul
                className={
                  kind === "category" ? "wiki-alpha-list" : "wiki-grid"
                }
              >
                {s.entries.map((e) => (
                  <li key={e.id}>
                    {kind === "category" ? (
                      <Link
                        to={`/project/${projectId}/wiki/category/${e.id}`}
                        className="wiki-alpha-link"
                      >
                        {e.name}
                      </Link>
                    ) : (
                      <Link
                        to={`/project/${projectId}/wiki/${e.kind}/${e.id}`}
                        className="wiki-card"
                      >
                        <WikiImage
                          projectId={projectId}
                          filename={e.profile_image}
                          className="wiki-avatar"
                          alt=""
                          fallbackLabel={e.name}
                        />
                        <div>
                          <strong>{e.name}</strong>
                          <div className="tag-row">
                            {(e.categories || []).length > 0 ? (
                              (e.categories || []).map((c) => (
                                <span key={c} className="tag small">
                                  {c}
                                </span>
                              ))
                            ) : (
                              <span className="muted small">Uncategorized</span>
                            )}
                          </div>
                        </div>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
