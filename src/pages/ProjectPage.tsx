import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Link,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router-dom";
import { api } from "../api";
import type { ProjectOutletContext } from "../components/ProjectLayout";
import { WikiImage } from "../components/WikiImage";
import { chapterDisplayNumbers, isChapterNumbered } from "../chapterNumbering";
import { moveById } from "../listUtils";
import {
  WIKI_KINDS,
  entriesForKind,
  findEntry,
  kindLabel,
  type AutodiscoverResult,
  type ChapterMeta,
  type ProjectDetail,
  type WikiKind,
} from "../types";


export function ProjectPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const { refreshExplorer } = useOutletContext<ProjectOutletContext>();
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterMeta[]>([]);
  const [chapterTitle, setChapterTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoverReport, setDiscoverReport] = useState<AutodiscoverResult[] | null>(
    null,
  );
  const [descDrafts, setDescDrafts] = useState<Record<string, string>>({});
  const [dirtyDesc, setDirtyDesc] = useState<Record<string, boolean>>({});
  const [savingDesc, setSavingDesc] = useState<string | null>(null);
  const [addForChapter, setAddForChapter] = useState<string | null>(null);
  const [addKind, setAddKind] = useState<WikiKind>("character");
  const [addObjectId, setAddObjectId] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const dragIdRef = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const d = await api.getProject(projectId);
      setDetail(d);
      setChapters(
        [...d.project.chapters].sort((a, b) => a.order - b.order),
      );
      const drafts: Record<string, string> = {};
      for (const ch of d.project.chapters) {
        drafts[ch.id] = ch.summary || "";
      }
      setDescDrafts(drafts);
      setDirtyDesc({});
      setError(null);
      void refreshExplorer();
    } catch (e) {
      setError(String(e));
    }
  }, [projectId, refreshExplorer]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const chapterNumbers = useMemo(
    () => chapterDisplayNumbers(chapters),
    [chapters],
  );

  async function persistOrder(next: ChapterMeta[]) {
    setReordering(true);
    try {
      const updated = await api.reorderChapters(
        projectId,
        next.map((c) => c.id),
      );
      setDetail((d) => (d ? { ...d, project: updated } : d));
      setChapters(
        [...updated.chapters].sort((a, b) => a.order - b.order),
      );
      void refreshExplorer();
    } catch (e) {
      setError(String(e));
      await refresh();
    } finally {
      setReordering(false);
    }
  }

  function onChapterDragStart(id: string, e: DragEvent) {
    dragIdRef.current = id;
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.setData("application/x-chapter-id", id);
  }

  function onChapterDragOver(id: string, e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dropTargetId !== id) setDropTargetId(id);
  }

  function onChapterDrop(toId: string, e: DragEvent) {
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
    void persistOrder(next);
  }

  function onChapterDragEnd() {
    dragIdRef.current = null;
    setDragId(null);
    setDropTargetId(null);
  }

  async function onCreateChapter(e: FormEvent) {
    e.preventDefault();
    if (!chapterTitle.trim()) return;
    const ch = await api.createChapter(projectId, chapterTitle.trim());
    setChapterTitle("");
    await refresh();
    navigate(`/project/${projectId}/chapter/${ch.meta.id}`);
  }

  async function saveDescription(ch: ChapterMeta) {
    setSavingDesc(ch.id);
    try {
      await api.updateChapterMeta(projectId, {
        ...ch,
        numbered: isChapterNumbered(ch),
        summary: descDrafts[ch.id] ?? "",
      });
      setDirtyDesc((d) => ({ ...d, [ch.id]: false }));
      await refresh();
    } finally {
      setSavingDesc(null);
    }
  }

  async function toggleNumbered(ch: ChapterMeta) {
    await api.updateChapterMeta(projectId, {
      ...ch,
      numbered: !isChapterNumbered(ch),
      summary: descDrafts[ch.id] ?? ch.summary,
    });
    await refresh();
  }

  async function runDiscover() {
    setDiscovering(true);
    setDiscoverReport(null);
    try {
      const report = await api.runAutodiscover(projectId);
      setDiscoverReport(report);
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setDiscovering(false);
    }
  }

  async function toggleImportant(ch: ChapterMeta, kind: WikiKind, id: string) {
    const obj = ch.objects.find((o) => o.kind === kind && o.id === id);
    if (!obj) return;
    await api.setObjectImportant(projectId, ch.id, kind, id, !obj.important);
    await refresh();
  }

  async function removeObject(ch: ChapterMeta, kind: WikiKind, id: string) {
    await api.removeChapterObject(projectId, ch.id, kind, id);
    await refresh();
  }

  async function addObject(chapterId: string) {
    if (!addObjectId) return;
    await api.addChapterObject(
      projectId,
      chapterId,
      addKind,
      addObjectId,
      "manual",
    );
    setAddForChapter(null);
    setAddObjectId("");
    await refresh();
  }

  if (!detail && !error) {
    return <p className="page muted">Loading project…</p>;
  }
  if (!detail) {
    return <p className="page error">{error}</p>;
  }

  const { project, wiki } = detail;

  return (
    <div className="page project">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <Link to={`/project/${projectId}`}>{project.name}</Link>
        <span>/</span>
        <span>Chapters</span>
      </nav>

      <header className="page-header row">
        <div>
          <h1>All chapters</h1>
        </div>
        <div className="header-actions">
          <Link className="btn ghost" to={`/project/${projectId}/graph`}>
            Graph view
          </Link>
          <Link className="btn ghost" to={`/project/${projectId}/wiki`}>
            Wiki directory
          </Link>
          <button
            type="button"
            className="btn"
            disabled={discovering}
            onClick={runDiscover}
            title="Scan chapter text for wiki names and aliases (characters, places, events, items, concepts, categories). Themes are never auto-discovered."
          >
            {discovering ? "Discovering…" : "Autodiscover"}
          </button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {discoverReport && (
        <div className="panel">
          <div className="panel-head">
            <strong>Autodiscover results</strong>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setDiscoverReport(null)}
            >
              Dismiss
            </button>
          </div>
          {discoverReport.length === 0 ? (
            <p className="muted">No new matches found.</p>
          ) : (
            <ul>
              {discoverReport.map((r) => (
                <li key={r.chapter_id}>
                  <strong>{r.chapter_title}</strong>:{" "}
                  {r.added.map((a) => a.name).join(", ")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form className="create-row" onSubmit={onCreateChapter}>
        <input
          value={chapterTitle}
          onChange={(e) => setChapterTitle(e.target.value)}
          placeholder="New chapter title…"
        />
        <button type="submit" className="btn">
          Add chapter
        </button>
      </form>

      <p className="muted small chapter-drag-hint">
        Drag the ⋮⋮ handle to reorder chapters
        {reordering ? " · Saving order…" : ""}.
      </p>

      <section className="chapter-list">
        {chapters.length === 0 && (
          <p className="muted">No chapters yet. Add one to start planning.</p>
        )}
        {chapters.map((ch) => {
          const displayNum = chapterNumbers.get(ch.id);
          const numbered = isChapterNumbered(ch);
          return (
          <article
            key={ch.id}
            className={`chapter-block planning ${dragId === ch.id ? "dragging" : ""} ${dropTargetId === ch.id && dragId !== ch.id ? "drag-over" : ""}`}
            onDragOver={(e) => onChapterDragOver(ch.id, e)}
            onDrop={(e) => onChapterDrop(ch.id, e)}
            onDragEnd={onChapterDragEnd}
          >
            <div className="chapter-head">
              <span
                className="drag-handle"
                draggable
                title="Drag to reorder"
                aria-label={`Drag to reorder ${ch.title}`}
                onDragStart={(e) => onChapterDragStart(ch.id, e)}
              >
                ⋮⋮
              </span>
              <Link
                to={`/project/${projectId}/chapter/${ch.id}`}
                className="chapter-title"
              >
                <span className={`ch-num ${numbered ? "" : "unnumbered"}`}>
                  {displayNum != null ? displayNum : "·"}
                </span>
                {ch.title}
              </Link>
              <div className="header-actions">
                <label className="toggle chapter-number-toggle" title="Include in automatic chapter numbering">
                  <input
                    type="checkbox"
                    checked={numbered}
                    onChange={() => void toggleNumbered(ch)}
                  />
                  Numbered
                </label>
                <Link
                  className="btn ghost small"
                  to={`/project/${projectId}/chapter/${ch.id}`}
                >
                  Open editor
                </Link>
                <button
                  type="button"
                  className="btn ghost small danger"
                  onClick={async () => {
                    if (confirm(`Delete “${ch.title}”?`)) {
                      await api.deleteChapter(projectId, ch.id);
                      await refresh();
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </div>

            <label className="block-label plan-desc">
              Chapter plan / description
              <textarea
                className="plan-textarea"
                value={descDrafts[ch.id] ?? ""}
                onChange={(e) => {
                  setDescDrafts((d) => ({ ...d, [ch.id]: e.target.value }));
                  setDirtyDesc((d) => ({ ...d, [ch.id]: true }));
                }}
                placeholder="What happens in this chapter?"
                rows={6}
              />
            </label>
            <div className="create-row" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="btn small"
                disabled={!dirtyDesc[ch.id] || savingDesc === ch.id}
                onClick={() => saveDescription(ch)}
              >
                {savingDesc === ch.id ? "Saving…" : "Save description"}
              </button>
              {dirtyDesc[ch.id] && (
                <span className="unsaved small">Unsaved changes</span>
              )}
            </div>

            <div className="object-row">
              {ch.objects.length === 0 && (
                <span className="muted small">No linked objects or themes</span>
              )}
              {ch.objects.map((obj) => {
                const entry = findEntry(wiki, obj.kind, obj.id);
                if (!entry) return null;
                return (
                  <div
                    key={`${obj.kind}-${obj.id}`}
                    className={`object-chip ${obj.important ? "important" : ""}`}
                  >
                    <Link to={`/project/${projectId}/wiki/${obj.kind}/${obj.id}`}>
                      <WikiImage
                        projectId={projectId}
                        filename={entry.profile_image}
                        className="chip-avatar"
                        alt=""
                      />
                      <span>
                        {entry.name}
                        <em>{kindLabel(obj.kind)}</em>
                      </span>
                    </Link>
                    {obj.blob_note ? (
                      <span className="chip-note" title={obj.blob_note}>
                        {obj.blob_note}
                      </span>
                    ) : null}
                    <div className="chip-actions">
                      <button
                        type="button"
                        title={obj.important ? "Demote" : "Promote important"}
                        onClick={() => toggleImportant(ch, obj.kind, obj.id)}
                      >
                        {obj.important ? "★" : "☆"}
                      </button>
                      <button
                        type="button"
                        title="Remove from chapter"
                        onClick={() => removeObject(ch, obj.kind, obj.id)}
                      >
                        ×
                      </button>
                    </div>
                    {obj.source === "auto" && (
                      <span className="badge muted-badge">auto</span>
                    )}
                  </div>
                );
              })}
            </div>

            {addForChapter === ch.id ? (
              <div className="inline-edit">
                <select
                  value={addKind}
                  onChange={(e) => {
                    setAddKind(e.target.value as WikiKind);
                    setAddObjectId("");
                  }}
                >
                  {WIKI_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {kindLabel(k)}
                    </option>
                  ))}
                </select>
                <select
                  value={addObjectId}
                  onChange={(e) => setAddObjectId(e.target.value)}
                >
                  <option value="">Select…</option>
                  {entriesForKind(wiki, addKind).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => addObject(ch.id)}
                >
                  Add
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setAddForChapter(null)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setAddForChapter(ch.id)}
              >
                + Tag object / theme
              </button>
            )}
          </article>
          );
        })}
      </section>
    </div>
  );
}
