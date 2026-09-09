import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { AppearanceGraph } from "../components/AppearanceGraph";
import { TextPrompt } from "../components/TextPrompt";
import { MultiSelectModal } from "../components/MultiSelectModal";
import { InsertReferenceModal } from "../components/InsertReferenceModal";
import { TodoPanel } from "../components/TodoPanel";
import { WikiImage } from "../components/WikiImage";
import { renderMarkdown } from "../markdown";
import { useWikiLinkClicks } from "../wikiLinks";
import { onProjectDataChanged } from "../projectEvents";
import {
  allWikiEntries,
  buildInitialWikiBody,
  contentWikiEntries,
  entriesForKind,
  findCategoryByName,
  kindLabel,
  kindPlural,
  kindSupportsAliases,
  isCategoryAncestor,
  normalizeCategoryPath,
  pagesInCategory,
  primaryBodyLabel,
  subcategoriesOf,
  type AppearanceNode,
  type TodoTargetKind,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "../types";

function CategoryMembersSection({
  projectId,
  members,
  subcategories,
  emptyHint,
  onAddPages,
  onRemovePage,
}: {
  projectId: string;
  members: WikiEntry[];
  subcategories: WikiEntry[];
  emptyHint: string;
  onAddPages?: () => void;
  onRemovePage?: (entry: WikiEntry) => void;
}) {
  return (
    <section className="wiki-category-members">
      {subcategories.length > 0 && (
        <>
          <h2>Subcategories</h2>
          <ul className="wiki-member-list">
            {subcategories.map((c) => (
              <li key={c.id}>
                <Link to={`/project/${projectId}/wiki/category/${c.id}`}>
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="wiki-member-head">
        <h2>Pages in this category</h2>
        {onAddPages && (
          <button type="button" className="btn ghost small" onClick={onAddPages}>
            Add pages
          </button>
        )}
      </div>
      {members.length === 0 ? (
        <p className="muted">{emptyHint}</p>
      ) : (
        <ul className="wiki-member-list">
          {members.map((m) => (
            <li key={`${m.kind}:${m.id}`}>
              <Link to={`/project/${projectId}/wiki/${m.kind}/${m.id}`}>
                {m.name}
              </Link>
              <span className="muted small"> ({kindLabel(m.kind)})</span>
              {onRemovePage && (
                <button
                  type="button"
                  className="btn ghost small danger wiki-member-remove"
                  onClick={() => onRemovePage(m)}
                  title={`Remove ${m.name} from this category`}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WikiPage() {
  const { projectId = "", kind = "character", entryId = "" } = useParams();
  const wikiKind = kind as WikiKind;
  const navigate = useNavigate();
  const [entry, setEntry] = useState<WikiEntry | null>(null);
  const [draft, setDraft] = useState<WikiEntry | null>(null);
  const [appearances, setAppearances] = useState<AppearanceNode[]>([]);
  const [projectName, setProjectName] = useState("");
  const [chapters, setChapters] = useState<
    { id: string; title: string; order: number; numbered?: boolean }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("preview");
  const [categoryPromptOpen, setCategoryPromptOpen] = useState(false);
  const [seePromptOpen, setSeePromptOpen] = useState(false);
  const [addPagesOpen, setAddPagesOpen] = useState(false);
  const [aliasPromptOpen, setAliasPromptOpen] = useState(false);
  const [refInsertField, setRefInsertField] = useState<
    "body" | "trivia" | null
  >(null);
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const onWikiLinkClick = useWikiLinkClicks();

  const draftRef = useRef<WikiEntry | null>(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const triviaTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const refresh = useCallback(async () => {
    const [e, apps, detail] = await Promise.all([
      api.getWikiEntry(projectId, wikiKind, entryId),
      api.getAppearances(projectId, wikiKind, entryId),
      api.getProject(projectId),
    ]);
    setEntry(e);
    const legacyPrimary = e.appearance_and_character || e.appearance || "";
    const legacyHistory =
      e.history || e.character_history || e.description || "";
    const body =
      e.body && e.body.trim()
        ? e.body
        : wikiKind === "category"
          ? e.body || ""
          : buildInitialWikiBody(wikiKind, legacyPrimary, legacyHistory);
    setDraft({
      ...e,
      aliases: e.aliases || [],
      categories: e.categories || [],
      see_categories: e.see_categories || [],
      body,
      // Superseded by `body`; overridden on next save.
      appearance_and_character: "",
      history: "",
      trivia: e.trivia || "",
    });
    setAppearances(apps);
    setProjectName(detail.project.name);
    setWiki(detail.wiki);
    setChapters(
      (detail.project.chapters || []).map((c) => ({
        id: c.id,
        title: c.title,
        order: c.order,
        numbered: c.numbered,
      })),
    );
    setDirty(false);
  }, [projectId, wikiKind, entryId]);

  useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  useEffect(() => {
    return onProjectDataChanged((id) => {
      if (id && id !== projectId) return;
      api.listWiki(projectId).then(setWiki).catch(console.error);
    });
  }, [projectId]);

  function patch(partial: Partial<WikiEntry>) {
    if (!draft) return;
    setDraft({ ...draft, ...partial });
    setDirty(true);
  }

  const save = useCallback(async () => {
    const current = draftRef.current;
    if (!current || savingRef.current || !dirtyRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await api.updateWikiEntry(projectId, current);
      setEntry(updated);
      setDraft(updated);
      draftRef.current = updated;
      setDirty(false);
      dirtyRef.current = false;
      setSavedAt(new Date().toLocaleTimeString());
      return true;
    } catch (e) {
      console.error(e);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!dirty || !draft) return;
    const timer = window.setTimeout(() => {
      void save();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, save]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (dirtyRef.current) void save();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [save]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  async function ensureCategoryChain(raw: string): Promise<string> {
    const parts = raw
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return "";
    let bundle = wiki;
    let prev: string | null = null;
    let leaf = "";
    for (const part of parts) {
      leaf = normalizeCategoryPath(part);
      if (!leaf) continue;
      let existing = bundle ? findCategoryByName(bundle, leaf) : undefined;
      if (!existing) {
        await api.createWikiEntry(projectId, "category", leaf);
        bundle = await api.listWiki(projectId);
        setWiki(bundle);
        existing = findCategoryByName(bundle, leaf);
      }
      if (prev && existing) {
        const parents = existing.categories || [];
        if (!parents.some((c) => c.toLowerCase() === prev!.toLowerCase())) {
          const updated = await api.updateWikiEntry(projectId, {
            ...existing,
            categories: [...parents, prev],
          });
          bundle = await api.listWiki(projectId);
          setWiki(bundle);
          void updated;
        }
      }
      prev = leaf;
    }
    return leaf;
  }

  /** Create (or resolve) a category and return its leaf name, or null. */
  async function createCategory(raw: string): Promise<string | null> {
    if (!draft || !raw.trim()) return null;
    try {
      const value = await ensureCategoryChain(raw);
      if (!value) return null;
      if (
        wikiKind === "category" &&
        value.toLowerCase() === draft.name.trim().toLowerCase()
      ) {
        return null;
      }
      if (
        wikiKind === "category" &&
        wiki &&
        isCategoryAncestor(wiki, draft.name, value)
      ) {
        return null;
      }
      return value;
    } catch (err) {
      console.error(err);
      window.alert(String(err));
      return null;
    }
  }

  function applyCategories(values: string[]) {
    patch({ categories: values });
    setCategoryPromptOpen(false);
  }

  function applySeeCategories(values: string[]) {
    patch({ see_categories: values });
    setSeePromptOpen(false);
  }

  /** Sync this category's page membership to the chosen page keys. */
  async function applyCategoryPages(pageKeys: string[]) {
    setAddPagesOpen(false);
    if (!wiki || !draft) return;
    const catName = draft.name;
    const catKey = normalizeCategoryPath(catName).toLowerCase();
    if (!catKey) return;
    const wanted = new Set(pageKeys);
    try {
      for (const page of contentWikiEntries(wiki)) {
        const key = `${page.kind}:${page.id}`;
        const cats = page.categories || [];
        const isMember = cats.some(
          (c) => normalizeCategoryPath(c).toLowerCase() === catKey,
        );
        const shouldBeMember = wanted.has(key);
        if (isMember === shouldBeMember) continue;
        const nextCats = shouldBeMember
          ? [...cats, catName]
          : cats.filter((c) => normalizeCategoryPath(c).toLowerCase() !== catKey);
        await api.updateWikiEntry(projectId, { ...page, categories: nextCats });
      }
      setWiki(await api.listWiki(projectId));
    } catch (err) {
      console.error(err);
      window.alert(String(err));
    }
  }

  /** Drop this category from a single member page. */
  async function removePageFromCategory(page: WikiEntry) {
    if (!draft) return;
    const catKey = normalizeCategoryPath(draft.name).toLowerCase();
    if (!catKey) return;
    const nextCats = (page.categories || []).filter(
      (c) => normalizeCategoryPath(c).toLowerCase() !== catKey,
    );
    try {
      await api.updateWikiEntry(projectId, { ...page, categories: nextCats });
      setWiki(await api.listWiki(projectId));
    } catch (err) {
      console.error(err);
      window.alert(String(err));
    }
  }

  async function addAlias(alias: string) {
    if (!draft || !alias.trim()) return;
    const value = alias.trim();
    const aliases = draft.aliases || [];
    if (
      aliases.some((a) => a.toLowerCase() === value.toLowerCase()) ||
      draft.name.trim().toLowerCase() === value.toLowerCase()
    ) {
      setAliasPromptOpen(false);
      return;
    }
    patch({ aliases: [...aliases, value] });
    setAliasPromptOpen(false);
  }

  function insertReference(syntax: string) {
    if (!draft || !refInsertField) return;
    const field = refInsertField;
    const refMap = {
      body: bodyTextareaRef,
      trivia: triviaTextareaRef,
    } as const;
    const el = refMap[field].current;
    const current = draft[field] || "";
    let next: string;
    let cursor = syntax.length;
    if (el) {
      const start = el.selectionStart ?? current.length;
      const end = el.selectionEnd ?? current.length;
      next = current.slice(0, start) + syntax + current.slice(end);
      cursor = start + syntax.length;
    } else {
      const sep = current.length === 0 || /\s$/.test(current) ? "" : " ";
      next = `${current}${sep}${syntax}`;
      cursor = next.length;
    }
    patch({ [field]: next });
    setRefInsertField(null);
    requestAnimationFrame(() => {
      const ta = refMap[field].current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  }

  const showAliases = kindSupportsAliases(wikiKind);
  const categoryMembers =
    wikiKind === "category" && wiki
      ? pagesInCategory(wiki, draft?.name || "")
      : [];
  const categoryChildren =
    wikiKind === "category" && wiki
      ? subcategoriesOf(wiki, draft?.name || "")
      : [];

  const availableCategories = useMemo(() => {
    if (!wiki) return [];
    const assigned = new Set(
      (draft?.categories || []).map((c) => c.toLowerCase()),
    );
    const selfName = draft?.name?.trim().toLowerCase() || "";
    return [...(wiki.categories || [])]
      .map((c) => c.name)
      .filter((name) => {
        const key = name.toLowerCase();
        if (assigned.has(key)) return false;
        if (wikiKind === "category" && key === selfName) return false;
        if (
          wikiKind === "category" &&
          draft?.name &&
          isCategoryAncestor(wiki, draft.name, name)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [wiki, draft?.categories, draft?.name, wikiKind]);

  const categoryEditItems = useMemo(() => {
    const names = [...(draft?.categories || []), ...availableCategories];
    const seen = new Set<string>();
    const items: { value: string; label: string }[] = [];
    for (const name of names) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ value: name, label: normalizeCategoryPath(name) || name });
    }
    return items.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
  }, [draft?.categories, availableCategories]);

  const seeCategoryItems = useMemo(() => {
    if (!wiki) return [];
    const selfName = draft?.name?.trim().toLowerCase() || "";
    return entriesForKind(wiki, "category")
      .map((c) => c.name)
      .filter((name) => !(wikiKind === "category" && name.toLowerCase() === selfName))
      .map((name) => ({ value: name, label: normalizeCategoryPath(name) || name }))
      .sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
      );
  }, [wiki, draft?.name, wikiKind]);

  const categoryPageItems = useMemo(() => {
    if (wikiKind !== "category" || !wiki) return [];
    return contentWikiEntries(wiki).map((p) => ({
      value: `${p.kind}:${p.id}`,
      label: p.name,
      hint: `(${kindLabel(p.kind)})`,
    }));
  }, [wiki, wikiKind]);

  const categoryMemberKeys = useMemo(
    () => categoryMembers.map((m) => `${m.kind}:${m.id}`),
    [categoryMembers],
  );

  const mdOpts = {
    showNotes: true as const,
    projectId,
    wikiEntries: wiki ? allWikiEntries(wiki) : [],
    chapters,
  };

  async function pickImage(asProfile: boolean) {
    if (!draft) return;
    const selected = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] }],
    });
    if (!selected || Array.isArray(selected)) return;
    const filename = await api.importImage(projectId, selected);
    const images = draft.images.includes(filename)
      ? draft.images
      : [...draft.images, filename];
    const next = {
      ...draft,
      images,
      profile_image: asProfile ? filename : draft.profile_image,
    };
    setDraft(next);
    setDirty(true);
    setSaving(true);
    try {
      const updated = await api.updateWikiEntry(projectId, next);
      setEntry(updated);
      setDraft(updated);
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString());
    } finally {
      setSaving(false);
    }
  }

  if (!draft || !entry) {
    return <p className="page muted">Loading…</p>;
  }

  const preview = mode === "preview";

  return (
    <div className={`page wiki-entry ${preview ? "wiki-preview" : "wiki-edit"}`}>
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
        <Link to={`/project/${projectId}/wiki/${wikiKind}`}>
          {kindPlural(wikiKind)}
        </Link>
        <span>/</span>
        <span>{entry.name}</span>
      </nav>

      <div className="wiki-toolbar">
        <div className="mode-toggle">
          <button
            type="button"
            className={mode === "edit" ? "active" : ""}
            aria-pressed={mode === "edit"}
            onClick={() => setMode("edit")}
          >
            Edit
          </button>
          <button
            type="button"
            className={mode === "preview" ? "active" : ""}
            aria-pressed={mode === "preview"}
            onClick={() => setMode("preview")}
          >
            Preview
          </button>
        </div>
        <div className="wiki-toolbar-actions">
          <span
            className={`small ${saving ? "" : dirty ? "unsaved" : "muted"}`}
          >
            {saving
              ? "Saving…"
              : dirty
                ? "Unsaved changes"
                : savedAt
                  ? `Saved ${savedAt}`
                  : "Saved"}
          </span>
          <button
            type="button"
            className="btn small"
            disabled={saving || !dirty}
            onClick={() => void save()}
          >
            Save
          </button>
          <button
            type="button"
            className="btn ghost small danger"
            onClick={async () => {
              if (!confirm(`Delete “${draft.name}”?`)) return;
              await api.deleteWikiEntry(projectId, wikiKind, entryId);
              navigate(`/project/${projectId}/wiki/${wikiKind}`);
            }}
          >
            Delete
          </button>
        </div>
      </div>

          {preview ? (
        <article className="wiki-profile" onClick={onWikiLinkClick}>
          <header className="wiki-profile-hero">
            <WikiImage
              projectId={projectId}
              filename={draft.profile_image}
              className="profile-lg"
              alt={draft.name}
              fallbackLabel={draft.name}
            />
            <div className="wiki-profile-identity">
              <p className="kind-label">{kindLabel(wikiKind)}</p>
              <div className="wiki-title-row">
                <div className="wiki-title-main">
                  <h1 className="wiki-profile-name">{draft.name}</h1>
                  {wikiKind === "character" &&
                    (draft.born || draft.died) && (
                      <p className="wiki-profile-dates muted">
                        {[draft.born, draft.died].filter(Boolean).join(" — ")}
                      </p>
                    )}
                  {wikiKind === "event" && draft.date?.trim() && (
                    <p className="wiki-profile-dates muted">{draft.date}</p>
                  )}
                  {wikiKind !== "category" &&
                    (draft.see_categories || []).length > 0 && (
                      <p className="wiki-see muted">
                        <span className="wiki-see-label">see:</span>{" "}
                        {(draft.see_categories || []).map((c, i) => {
                          const cat = wiki
                            ? findCategoryByName(wiki, c)
                            : undefined;
                          return (
                            <span key={c}>
                              {i > 0 && ", "}
                              {cat ? (
                                <Link
                                  to={`/project/${projectId}/wiki/category/${cat.id}`}
                                  className="wiki-see-link"
                                >
                                  {c}
                                </Link>
                              ) : (
                                c
                              )}
                            </span>
                          );
                        })}
                      </p>
                    )}
                  {(draft.categories || []).length > 0 && (
                    <div className="tag-row compact">
                      {(draft.categories || []).map((c) => {
                        const cat = wiki ? findCategoryByName(wiki, c) : undefined;
                        return cat ? (
                          <Link
                            key={c}
                            to={`/project/${projectId}/wiki/category/${cat.id}`}
                            className="tag"
                          >
                            {c}
                          </Link>
                        ) : (
                          <span key={c} className="tag">
                            {c}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                {showAliases && (draft.aliases || []).length > 0 && (
                  <div className="wiki-aliases compact">
                    <span className="wiki-aliases-heading">also:</span>
                    <ul className="wiki-alias-list preview">
                      {(draft.aliases || []).map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </header>

          {wikiKind === "category" && (
            <CategoryMembersSection
              projectId={projectId}
              members={categoryMembers}
              subcategories={categoryChildren}
              emptyHint="No pages in this category yet."
              onAddPages={() => setAddPagesOpen(true)}
              onRemovePage={(p) => void removePageFromCategory(p)}
            />
          )}

          {wikiKind !== "category" &&
            ((draft.body || "").trim() ? (
              <section className="wiki-profile-section">
                <div
                  className="wiki-profile-body"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdown(draft.body || "", mdOpts),
                  }}
                />
              </section>
            ) : (
              <p className="muted">No profile text yet.</p>
            ))}

          {wikiKind !== "category" && draft.images.length > 0 && (
            <section className="wiki-profile-section">
              <h2>Images</h2>
              <div className="image-gallery">
                {draft.images.map((img) => (
                  <div key={img} className="gallery-item">
                    <WikiImage
                      projectId={projectId}
                      filename={img}
                      className="gallery-img"
                      alt=""
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {(draft.trivia || "").trim() && (
            <section className="wiki-profile-section wiki-trivia-section">
              <h2>Trivia</h2>
              <div
                className="wiki-profile-body"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdown(draft.trivia || "", mdOpts),
                }}
              />
            </section>
          )}
        </article>
      ) : (
        <>
          <header className="wiki-hero">
            <div className="wiki-hero-photo">
              <WikiImage
                projectId={projectId}
                filename={draft.profile_image}
                className="profile-lg"
                alt={draft.name}
                fallbackLabel={draft.name}
              />
              <button
                type="button"
                className="btn ghost small wiki-photo-btn"
                onClick={() => pickImage(true)}
              >
                Photo
              </button>
            </div>
            <div className="wiki-hero-fields">
              <p className="kind-label">{kindLabel(wikiKind)}</p>
              <div className="wiki-title-row">
                <div className="wiki-title-main">
                  <input
                    className="title-input"
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                  {wikiKind === "character" && (
                    <div className="wiki-lifespan">
                      <label>
                        <span>Born</span>
                        <input
                          value={draft.born || ""}
                          onChange={(e) => patch({ born: e.target.value })}
                          placeholder="Year / place"
                          maxLength={80}
                        />
                      </label>
                      <span className="wiki-lifespan-sep" aria-hidden>
                        —
                      </span>
                      <label>
                        <span>Died</span>
                        <input
                          value={draft.died || ""}
                          onChange={(e) => patch({ died: e.target.value })}
                          placeholder="Year / place"
                          maxLength={80}
                        />
                      </label>
                    </div>
                  )}
                  <div className="wiki-tags-inline">
                      <span className="wiki-meta-label">Categories</span>
                      <div className="tag-row compact">
                        {(draft.categories || []).map((c) => (
                          <button
                            key={c}
                            type="button"
                            className="tag removable"
                            onClick={() =>
                              patch({
                                categories: (draft.categories || []).filter(
                                  (x) => x !== c,
                                ),
                              })
                            }
                            title="Remove category"
                          >
                            {c} ×
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={() => setCategoryPromptOpen(true)}
                      >
                        Edit categories
                      </button>
                    </div>
                  {wikiKind !== "category" && (
                    <div className="wiki-tags-inline">
                      <span className="wiki-meta-label">See also</span>
                      <div className="tag-row compact">
                        {(draft.see_categories || []).map((c) => (
                          <button
                            key={c}
                            type="button"
                            className="tag removable"
                            onClick={() =>
                              patch({
                                see_categories: (
                                  draft.see_categories || []
                                ).filter((x) => x !== c),
                              })
                            }
                            title="Remove cross-reference"
                          >
                            see: {c} ×
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={() => setSeePromptOpen(true)}
                      >
                        Edit “see” categories
                      </button>
                    </div>
                  )}
                </div>
                {showAliases && (
                  <div className="wiki-aliases compact">
                    <span className="wiki-aliases-heading">also:</span>
                    {(draft.aliases || []).length > 0 && (
                      <ul className="wiki-alias-list">
                        {(draft.aliases || []).map((a) => (
                          <li key={a}>
                            <span>{a}</span>
                            <button
                              type="button"
                              className="btn ghost small danger"
                              onClick={() =>
                                patch({
                                  aliases: (draft.aliases || []).filter(
                                    (x) => x !== a,
                                  ),
                                })
                              }
                              title="Remove alias"
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => setAliasPromptOpen(true)}
                    >
                      Add alias
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {wikiKind === "category" && (
            <CategoryMembersSection
              projectId={projectId}
              members={categoryMembers}
              subcategories={categoryChildren}
              emptyHint="No pages yet. Assign this category on character, place, and other wiki pages."
              onAddPages={() => setAddPagesOpen(true)}
              onRemovePage={(p) => void removePageFromCategory(p)}
            />
          )}

          {wikiKind !== "category" && (
            <TodoPanel
              projectId={projectId}
              compact
              title="Todos"
              filter={{
                kind: wikiKind as TodoTargetKind,
                id: entryId,
                label: draft.name,
              }}
            />
          )}

          {wikiKind === "event" && (
            <label className="block-label">
              Date
              <input
                value={draft.date || ""}
                onChange={(e) => patch({ date: e.target.value })}
                placeholder="When it happened…"
              />
            </label>
          )}

          {wikiKind !== "category" && (
            <label className="block-label">
              <span className="block-label-head">
                <span>Profile</span>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setRefInsertField("body")}
                >
                  Insert reference
                </button>
              </span>
              <textarea
                ref={bodyTextareaRef}
                rows={20}
                className="plan-textarea"
                value={draft.body || ""}
                onChange={(e) => patch({ body: e.target.value })}
                placeholder={`## ${primaryBodyLabel(wikiKind)}\n\nWrite freely with Markdown headers and subsections…`}
              />
            </label>
          )}

          {wikiKind !== "category" && (
          <section className="wiki-images-section">
            <div className="wiki-images-header">
              <h2>Images</h2>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => pickImage(false)}
              >
                Attach image
              </button>
            </div>
            {draft.images.length === 0 ? (
              <p className="muted">No images attached.</p>
            ) : (
              <div className="image-gallery">
                {draft.images.map((img) => (
                  <div key={img} className="gallery-item">
                    <WikiImage
                      projectId={projectId}
                      filename={img}
                      className="gallery-img"
                      alt=""
                    />
                    <div className="gallery-actions">
                      {draft.profile_image === img ? (
                        <span className="badge">profile</span>
                      ) : (
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => patch({ profile_image: img })}
                        >
                          Make profile
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn ghost small danger"
                        onClick={() =>
                          patch({
                            images: draft.images.filter((i) => i !== img),
                            profile_image:
                              draft.profile_image === img
                                ? null
                                : draft.profile_image,
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          )}

          <label className="block-label">
            <span className="block-label-head">
              <span>Trivia</span>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setRefInsertField("trivia")}
              >
                Insert reference
              </button>
            </span>
            <textarea
              ref={triviaTextareaRef}
              rows={6}
              className="plan-textarea"
              value={draft.trivia || ""}
              onChange={(e) => patch({ trivia: e.target.value })}
              placeholder="Odd facts, production notes, Easter eggs…"
            />
          </label>

          <div className="create-row">
            <button
              type="button"
              className="btn"
              disabled={saving || !dirty}
              onClick={() => void save()}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </>
      )}

      <section>
        <h2>Chapter appearances</h2>
        <AppearanceGraph
          nodes={appearances}
          onSelectChapter={(pid, cid) =>
            navigate(`/project/${pid}/chapter/${cid}`)
          }
          onEditNote={async (node, note) => {
            await api.setBlobNote(
              projectId,
              node.chapter_id,
              wikiKind,
              entryId,
              note,
            );
            await refresh();
          }}
        />
      </section>

      <InsertReferenceModal
        open={refInsertField != null}
        wiki={wiki}
        chapters={chapters}
        onInsert={insertReference}
        onCancel={() => setRefInsertField(null)}
      />
      <MultiSelectModal
        open={categoryPromptOpen}
        title="Edit categories"
        description="Choose the categories for this page, or create a new one."
        items={categoryEditItems}
        selected={draft?.categories || []}
        emptyHint="No categories yet. Create one below."
        onApply={applyCategories}
        onCancel={() => setCategoryPromptOpen(false)}
        onCreate={createCategory}
        createPlaceholder="New category…"
      />
      <MultiSelectModal
        open={addPagesOpen}
        title="Add pages to this category"
        description="Check the pages that belong in this category."
        items={categoryPageItems}
        selected={categoryMemberKeys}
        emptyHint="No wiki pages to add yet."
        onApply={(keys) => void applyCategoryPages(keys)}
        onCancel={() => setAddPagesOpen(false)}
      />
      <MultiSelectModal
        open={seePromptOpen}
        title="Edit “see” categories"
        description="Reference categories in a “see:” subtitle line (does not add this page to them)."
        items={seeCategoryItems}
        selected={draft?.see_categories || []}
        emptyHint="No categories exist yet."
        onApply={applySeeCategories}
        onCancel={() => setSeePromptOpen(false)}
      />
      <TextPrompt
        open={aliasPromptOpen}
        title="Add alias"
        label="Other names used in the text (also matched when auto-discovering)"
        placeholder="Alias…"
        confirmLabel="Add"
        onConfirm={(value) => void addAlias(value)}
        onCancel={() => setAliasPromptOpen(false)}
      />
    </div>
  );
}
