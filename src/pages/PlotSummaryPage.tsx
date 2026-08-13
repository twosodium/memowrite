import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { InsertReferenceModal } from "../components/InsertReferenceModal";
import { TodoPanel } from "../components/TodoPanel";
import { renderMarkdown } from "../markdown";
import { useWikiLinkClicks } from "../wikiLinks";
import { allWikiEntries, type Project, type WikiBundle } from "../types";

export function PlotSummaryPage() {
  const { projectId = "" } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"edit" | "preview">("preview");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [refInsertOpen, setRefInsertOpen] = useState(false);
  const draftRef = useRef(draft);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onWikiLinkClick = useWikiLinkClicks();

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const refresh = useCallback(async () => {
    const detail = await api.getProject(projectId);
    setProject(detail.project);
    setWiki(detail.wiki);
    setDraft(detail.project.plot_summary || "");
    setDirty(false);
  }, [projectId]);

  useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  const save = useCallback(async () => {
    if (savingRef.current || !dirtyRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await api.setPlotSummary(projectId, draftRef.current);
      setProject(updated);
      setDraft(updated.plot_summary || "");
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => void save(), 700);
    return () => window.clearTimeout(t);
  }, [draft, dirty, save]);

  function insertReference(syntax: string) {
    const el = textareaRef.current;
    const current = draft;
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
    setDraft(next);
    setDirty(true);
    setRefInsertOpen(false);
    if (mode !== "edit") setMode("edit");
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  }

  const mdOpts = {
    showNotes: true as const,
    projectId,
    wikiEntries: wiki ? allWikiEntries(wiki) : [],
    chapters: (project?.chapters || []).map((c) => ({
      id: c.id,
      title: c.title,
      order: c.order,
      numbered: c.numbered,
    })),
  };

  const chapters = (project?.chapters || []).map((c) => ({
    id: c.id,
    title: c.title,
    order: c.order,
    numbered: c.numbered,
  }));

  return (
    <div className="page plot-summary-page">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <Link to={`/project/${projectId}`}>{project?.name || "Project"}</Link>
        <span>/</span>
        <span>Plot & todos</span>
      </nav>

      <header className="page-header">
        <h1>Plot & todos</h1>
      </header>

      <TodoPanel projectId={projectId} title="All todos" />

      <section className="plot-summary-section">
        <div className="wiki-toolbar">
          <h2 className="plot-summary-heading">Plot summary</h2>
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
          </div>
        </div>

        {mode === "preview" ? (
          <article
            className="wiki-profile-body plot-summary-body"
            onClick={onWikiLinkClick}
            dangerouslySetInnerHTML={{
              __html: draft.trim()
                ? renderMarkdown(draft, mdOpts)
                : "<p class=\"muted\">No plot summary yet.</p>",
            }}
          />
        ) : (
          <label className="block-label">
            <span className="block-label-head">
              <span>Summary</span>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setRefInsertOpen(true)}
              >
                Insert reference
              </button>
            </span>
            <textarea
              ref={textareaRef}
              rows={16}
              className="plan-textarea"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setDirty(true);
              }}
              placeholder="Act structure, arcs, turning points…"
            />
          </label>
        )}
      </section>

      <InsertReferenceModal
        open={refInsertOpen}
        wiki={wiki}
        chapters={chapters}
        onInsert={insertReference}
        onCancel={() => setRefInsertOpen(false)}
      />
    </div>
  );
}
