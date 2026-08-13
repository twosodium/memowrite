import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Link, NavLink, Outlet, useLocation, useParams } from "react-router-dom";
import { api } from "../api";
import { CreateWikiEntryModal } from "./CreateWikiEntryModal";
import { WikiSearchBar, entryMatchesCategoryFilter, loadWikiCategoryFilter, saveWikiCategoryFilter } from "./WikiSearchBar";
import {
  loadWikiGroupMode,
  loadWikiQuery,
  loadWikiSortMode,
  saveWikiGroupMode,
  saveWikiQuery,
  saveWikiSortMode,
  type WikiGroupMode,
  type WikiSortMode,
} from "../wikiGrouping";
import {
  WIKI_KINDS,
  entriesForKind,
  kindPlural,
  type ChapterMeta,
  type ProjectDetail,
  type WikiEntry,
  type WikiKind,
} from "../types";
import { chapterDisplayNumbers } from "../chapterNumbering";
import { moveById } from "../listUtils";
import { onProjectDataChanged } from "../projectEvents";
import { entryMatchesWikiQuery } from "../wikiQuery";


export type ProjectOutletContext = {
  refreshExplorer: () => Promise<void>;
  wikiGroupMode: WikiGroupMode;
  setWikiGroupMode: (mode: WikiGroupMode) => void;
  wikiSortMode: WikiSortMode;
  setWikiSortMode: (mode: WikiSortMode) => void;
  wikiQuery: string;
  setWikiQuery: (query: string) => void;
  wikiCategoryFilter: string[];
  setWikiCategoryFilter: (names: string[]) => void;
  wikiCategoryOptions: string[];
};

export function ProjectLayout() {
  const { projectId = "" } = useParams();
  const location = useLocation();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterMeta[]>([]);
  const [openChapters, setOpenChapters] = useState(true);
  const [openWiki, setOpenWiki] = useState(true);
  const [wikiGroupMode, setWikiGroupModeState] = useState<WikiGroupMode>(() =>
    loadWikiGroupMode(),
  );
  const [wikiSortMode, setWikiSortModeState] = useState<WikiSortMode>(() =>
    loadWikiSortMode(),
  );
  const [wikiQuery, setWikiQueryState] = useState(() => loadWikiQuery());
  const [wikiCategoryFilter, setWikiCategoryFilterState] = useState<string[]>(
    () => loadWikiCategoryFilter(),
  );
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [addWikiOpen, setAddWikiOpen] = useState(false);
  const dragIdRef = useRef<string | null>(null);

  const setWikiGroupMode = useCallback((mode: WikiGroupMode) => {
    setWikiGroupModeState(mode);
    saveWikiGroupMode(mode);
  }, []);

  const setWikiSortMode = useCallback((mode: WikiSortMode) => {
    setWikiSortModeState(mode);
    saveWikiSortMode(mode);
  }, []);

  const setWikiQuery = useCallback((query: string) => {
    setWikiQueryState(query);
    saveWikiQuery(query);
  }, []);

  const setWikiCategoryFilter = useCallback((names: string[]) => {
    setWikiCategoryFilterState(names);
    saveWikiCategoryFilter(names);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const d = await api.getProject(projectId);
      setDetail(d);
      setChapters(
        [...d.project.chapters].sort((a, b) => a.order - b.order),
      );
    } catch (e) {
      console.error(e);
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh, location.pathname]);

  useEffect(() => {
    let debounce: number | null = null;
    const schedule = (changedId: string | null) => {
      if (changedId && changedId !== projectId) return;
      if (debounce != null) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        debounce = null;
        void refresh();
      }, 120);
    };
    const onFocus = () => schedule(projectId);
    const onVisibility = () => {
      if (document.visibilityState === "visible") onFocus();
    };
    const unsub = onProjectDataChanged(schedule);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsub();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      if (debounce != null) window.clearTimeout(debounce);
    };
  }, [projectId, refresh]);

  const chapterNumbers = chapterDisplayNumbers(chapters);
  const wiki = detail?.wiki;
  const projectName = detail?.project.name || "Project";

  const wikiByKind = useMemo(() => {
    if (!wiki) {
      return {} as Record<WikiKind, WikiEntry[]>;
    }
    const q = wikiQuery.trim();
    const out = {} as Record<WikiKind, WikiEntry[]>;
    for (const kind of WIKI_KINDS) {
      let list = [...entriesForKind(wiki, kind)].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
      list = list.filter(
        (e) =>
          entryMatchesCategoryFilter(e, wikiCategoryFilter) &&
          (!q || entryMatchesWikiQuery(e, q)),
      );
      out[kind] = list;
    }
    return out;
  }, [wiki, wikiQuery, wikiCategoryFilter]);

  const wikiCategoryOptions = useMemo(() => {
    if (!wiki) return [];
    return entriesForKind(wiki, "category").map((c) => c.name);
  }, [wiki]);

  function isGroupOpen(key: string, defaultOpen = true) {
    return openGroups[key] ?? defaultOpen;
  }

  function toggleGroup(key: string, defaultOpen = true) {
    setOpenGroups((s) => ({
      ...s,
      [key]: !(s[key] ?? defaultOpen),
    }));
  }

  function kindNavActive(kind: WikiKind) {
    const base = `/project/${projectId}/wiki/${kind}`;
    return (
      location.pathname === base || location.pathname.startsWith(`${base}/`)
    );
  }

  async function persistChapterOrder(next: ChapterMeta[]) {
    try {
      const updated = await api.reorderChapters(
        projectId,
        next.map((c) => c.id),
      );
      setDetail((d) => (d ? { ...d, project: updated } : d));
      setChapters(
        [...updated.chapters].sort((a, b) => a.order - b.order),
      );
    } catch (e) {
      console.error(e);
      await refresh();
    }
  }

  function onSidebarDragStart(id: string, e: DragEvent) {
    dragIdRef.current = id;
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.setData("application/x-chapter-id", id);
  }

  function onSidebarDragOver(id: string, e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dropTargetId !== id) setDropTargetId(id);
  }

  function onSidebarDrop(toId: string, e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    const fromId =
      e.dataTransfer.getData("application/x-chapter-id") ||
      e.dataTransfer.getData("text/plain") ||
      dragIdRef.current;
    dragIdRef.current = null;
    setDragId(null);
    setDropTargetId(null);
    if (!fromId || fromId === toId) return;
    const next = moveById(chapters, fromId, toId);
    if (next === chapters) return;
    setChapters(next);
    void persistChapterOrder(next);
  }

  function onSidebarDragEnd() {
    dragIdRef.current = null;
    setDragId(null);
    setDropTargetId(null);
  }

  return (
    <div className="project-layout">
      <aside className="explorer" aria-label="Project explorer">
        <div className="explorer-head">
          <Link to="/" className="explorer-home">
            ← Projects
          </Link>
          <NavLink
            to={`/project/${projectId}`}
            end
            className={({ isActive }) =>
              isActive ? "explorer-project active" : "explorer-project"
            }
          >
            {projectName}
          </NavLink>
        </div>

        <nav className="explorer-tree">
          <NavLink
            to={`/project/${projectId}/plot`}
            className={({ isActive }) =>
              isActive
                ? "explorer-folder-linkish active"
                : "explorer-folder-linkish"
            }
          >
            Plot & todos
          </NavLink>

          <div className="explorer-folder-row">
            <button
              type="button"
              className="explorer-chev"
              onClick={() => setOpenChapters((v) => !v)}
              aria-expanded={openChapters}
              aria-label={openChapters ? "Collapse chapters" : "Expand chapters"}
            >
              {openChapters ? "▾" : "▸"}
            </button>
            <NavLink
              to={`/project/${projectId}/chapters`}
              className={({ isActive }) =>
                isActive
                  ? "explorer-folder-link active"
                  : "explorer-folder-link"
              }
            >
              Chapters
            </NavLink>
            <span className="count">{chapters.length}</span>
          </div>
          {openChapters && (
            <div className="explorer-wiki">
              <NavLink
                to={`/project/${projectId}/chapters`}
                end
                className={({ isActive }) =>
                  isActive ? "explorer-item active" : "explorer-item"
                }
              >
                All chapters
              </NavLink>
              <NavLink
                to={`/project/${projectId}/manuscript`}
                className={({ isActive }) =>
                  isActive ? "explorer-item active" : "explorer-item"
                }
              >
                Manuscript preview
              </NavLink>
              <ul className="explorer-list nested">
                {chapters.length === 0 && (
                  <li className="explorer-empty">No chapters</li>
                )}
                {chapters.map((ch) => {
                  const num = chapterNumbers.get(ch.id);
                  return (
                    <li
                      key={ch.id}
                      className={`explorer-chapter-row ${dragId === ch.id ? "dragging" : ""} ${dropTargetId === ch.id && dragId !== ch.id ? "drag-over" : ""}`}
                      onDragOver={(e) => onSidebarDragOver(ch.id, e)}
                      onDrop={(e) => onSidebarDrop(ch.id, e)}
                      onDragEnd={onSidebarDragEnd}
                    >
                      <span
                        className="explorer-drag"
                        draggable
                        aria-hidden
                        onDragStart={(e) => onSidebarDragStart(ch.id, e)}
                      >
                        ⋮
                      </span>
                      <NavLink
                        to={`/project/${projectId}/chapter/${ch.id}`}
                        className={({ isActive }) =>
                          isActive ? "explorer-item active" : "explorer-item"
                        }
                        draggable={false}
                      >
                        <span className="explorer-num">
                          {num != null ? num : "·"}
                        </span>
                        {ch.title}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="explorer-folder-row">
            <button
              type="button"
              className="explorer-chev"
              onClick={() => setOpenWiki((v) => !v)}
              aria-expanded={openWiki}
              aria-label={openWiki ? "Collapse wiki" : "Expand wiki"}
            >
              {openWiki ? "▾" : "▸"}
            </button>
            <NavLink
              to={`/project/${projectId}/wiki`}
              end
              className={({ isActive }) =>
                isActive
                  ? "explorer-folder-link active"
                  : "explorer-folder-link"
              }
            >
              Wiki
            </NavLink>
          </div>
          {openWiki && (
            <div className="explorer-wiki">
              <button
                type="button"
                className="btn small explorer-wiki-add"
                onClick={() => setAddWikiOpen(true)}
              >
                Add to wiki
              </button>
              <WikiSearchBar
                compact
                query={wikiQuery}
                onQueryChange={setWikiQuery}
                categoryOptions={wikiCategoryOptions}
                selectedCategories={wikiCategoryFilter}
                onSelectedCategoriesChange={setWikiCategoryFilter}
                placeholder="Search…"
              />
              {WIKI_KINDS.map((kind) => {
                if (kind === "category") {
                  return (
                    <NavLink
                      key={kind}
                      to={`/project/${projectId}/wiki/category`}
                      className={() =>
                        kindNavActive("category")
                          ? "explorer-item explorer-kind-link active"
                          : "explorer-item explorer-kind-link"
                      }
                    >
                      <span>Categories</span>
                      <span className="count">
                        {(wikiByKind.category || []).length}
                      </span>
                    </NavLink>
                  );
                }
                const entries = wikiByKind[kind] || [];
                const key = `type:${kind}`;
                const open = isGroupOpen(key, false);
                return (
                  <div key={kind} className="explorer-kind">
                    <div className="explorer-folder-row nested">
                      <button
                        type="button"
                        className="explorer-chev"
                        onClick={() => toggleGroup(key, false)}
                        aria-expanded={open}
                        aria-label={
                          open
                            ? `Collapse ${kindPlural(kind)}`
                            : `Expand ${kindPlural(kind)}`
                        }
                      >
                        {open ? "▾" : "▸"}
                      </button>
                      <NavLink
                        to={`/project/${projectId}/wiki/${kind}`}
                        className={() =>
                          kindNavActive(kind)
                            ? "explorer-folder-link active"
                            : "explorer-folder-link"
                        }
                      >
                        {kindPlural(kind)}
                      </NavLink>
                      <span className="count">{entries.length}</span>
                    </div>
                    {open && (
                      <ul className="explorer-list nested">
                        {entries.length === 0 ? (
                          <li className="explorer-empty">None</li>
                        ) : (
                          entries.map((e) => (
                            <li key={e.id}>
                              <NavLink
                                to={`/project/${projectId}/wiki/${e.kind}/${e.id}`}
                                className={({ isActive }) =>
                                  isActive
                                    ? "explorer-item active"
                                    : "explorer-item"
                                }
                              >
                                {e.name}
                              </NavLink>
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <NavLink
            to={`/project/${projectId}/graph`}
            className={({ isActive }) =>
              isActive
                ? "explorer-folder-linkish active"
                : "explorer-folder-linkish"
            }
          >
            Graph view
          </NavLink>
        </nav>

        <button
          type="button"
          className="explorer-refresh"
          onClick={() => refresh()}
          title="Refresh explorer"
        >
          Refresh
        </button>
      </aside>

      <CreateWikiEntryModal
        open={addWikiOpen}
        projectId={projectId}
        onClose={() => setAddWikiOpen(false)}
        onCreated={() => void refresh()}
      />

      <div className="project-main">
        <Outlet
          context={
            {
              refreshExplorer: refresh,
              wikiGroupMode,
              setWikiGroupMode,
              wikiSortMode,
              setWikiSortMode,
              wikiQuery,
              setWikiQuery,
              wikiCategoryFilter,
              setWikiCategoryFilter,
              wikiCategoryOptions,
            } satisfies ProjectOutletContext
          }
        />
      </div>
    </div>
  );
}
