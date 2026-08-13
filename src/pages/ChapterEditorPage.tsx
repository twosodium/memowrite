import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { TextPrompt } from "../components/TextPrompt";
import { CollapsibleSection } from "../components/CollapsibleSection";
import { TodoPanel } from "../components/TodoPanel";
import {
  applyTextAlign,
  countWordsInMarkdown,
  extractNoteIds,
  findAlignBlockAt,
  noteMarker,
  removeNoteMarker,
  renderMarkdown,
  toggleItalics,
  wrapCite,
  type TextAlign,
} from "../markdown";
import { PageEstimate } from "../components/PageEstimate";
import { handleCiteLinkClick } from "../citeLinks";
import {
  WIKI_KINDS,
  entriesForKind,
  kindLabel,
  type ChapterContent,
  type ChapterNote,
  type WikiBundle,
  type WikiKind,
} from "../types";
import { chapterDisplayNumbers, isChapterNumbered } from "../chapterNumbering";

type PromptKind = "note" | "cite" | null;

interface SelectionRange {
  start: number;
  end: number;
  text: string;
}

export function ChapterEditorPage() {
  const { projectId = "", chapterId = "" } = useParams();
  const [content, setContent] = useState<ChapterContent | null>(null);
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const [notes, setNotes] = useState<ChapterNote[]>([]);
  const [markdown, setMarkdown] = useState("");
  const [mode, setMode] = useState<"edit" | "preview">("preview");
  const [showNotes, setShowNotes] = useState(true);
  const [activeAlign, setActiveAlign] = useState<TextAlign>("left");
  const [saving, setSaving] = useState(false);
  const [savingBody, setSavingBody] = useState(false);
  const [bodyDirty, setBodyDirty] = useState(false);
  const [metaDirty, setMetaDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [bodySavedAt, setBodySavedAt] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [numbered, setNumbered] = useState(true);
  const [displayNumber, setDisplayNumber] = useState<number | null>(null);
  const [promptKind, setPromptKind] = useState<PromptKind>(null);
  const [promptSeed, setPromptSeed] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [editingBlob, setEditingBlob] = useState<string | null>(null);
  const [blobDraft, setBlobDraft] = useState("");
  const [addingObject, setAddingObject] = useState(false);
  const [addKind, setAddKind] = useState<WikiKind>("character");
  const [addObjectId, setAddObjectId] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef<SelectionRange>({ start: 0, end: 0, text: "" });
  const markdownRef = useRef(markdown);
  const bodyDirtyRef = useRef(false);
  const savingBodyRef = useRef(false);
  const lastSavedBodyRef = useRef("");

  const dirty = bodyDirty || metaDirty;

  useEffect(() => {
    markdownRef.current = markdown;
  }, [markdown]);

  useEffect(() => {
    bodyDirtyRef.current = bodyDirty;
  }, [bodyDirty]);

  const load = useCallback(async () => {
    const [ch, w, n, detail] = await Promise.all([
      api.getChapter(projectId, chapterId),
      api.listWiki(projectId),
      api.listChapterNotes(projectId, chapterId),
      api.getProject(projectId),
    ]);
    setContent(ch);
    setWiki(w);
    setNotes(n);
    setMarkdown(ch.markdown);
    markdownRef.current = ch.markdown;
    lastSavedBodyRef.current = ch.markdown;
    setTitle(ch.meta.title);
    setSummary(ch.meta.summary || "");
    setNumbered(isChapterNumbered(ch.meta));
    setDisplayNumber(
      chapterDisplayNumbers(detail.project.chapters).get(ch.meta.id) ?? null,
    );
    setBodyDirty(false);
    setMetaDirty(false);
  }, [projectId, chapterId]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  }

  const saveBody = useCallback(async () => {
    if (!content || savingBodyRef.current) return false;
    const body = markdownRef.current;
    if (body === lastSavedBodyRef.current && !bodyDirtyRef.current) {
      return true;
    }
    savingBodyRef.current = true;
    setSavingBody(true);
    try {
      await api.saveChapterMarkdown(projectId, chapterId, body);
      lastSavedBodyRef.current = body;
      setContent((prev) => (prev ? { ...prev, markdown: body } : prev));
      setBodyDirty(false);
      setBodySavedAt(new Date().toLocaleTimeString());
      return true;
    } catch (e) {
      showToast(String(e));
      return false;
    } finally {
      savingBodyRef.current = false;
      setSavingBody(false);
    }
  }, [content, projectId, chapterId]);

  useEffect(() => {
    if (!bodyDirty || !content) return;
    const timer = window.setTimeout(() => {
      void saveBody();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [bodyDirty, markdown, content, saveBody]);

  useEffect(() => {
    if (!content) return;
    const timer = window.setInterval(() => {
      if (bodyDirtyRef.current) void saveBody();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [content, saveBody]);

  const referencedIds = useMemo(() => extractNoteIds(markdown), [markdown]);

  const orderedNotes = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    const ordered: ChapterNote[] = [];
    const seen = new Set<string>();
    for (const id of referencedIds) {
      const n = byId.get(id);
      if (n) {
        ordered.push(n);
        seen.add(id);
      } else {
        ordered.push({ id, body: "" });
        seen.add(id);
      }
    }
    for (const n of notes) {
      if (!seen.has(n.id)) ordered.push(n);
    }
    return ordered;
  }, [notes, referencedIds]);

  async function saveBlobNote(kind: WikiKind, objectId: string) {
    const meta = await api.setBlobNote(
      projectId,
      chapterId,
      kind,
      objectId,
      blobDraft,
    );
    setContent((prev) => (prev ? { ...prev, meta } : prev));
    setEditingBlob(null);
  }

  async function removeObject(kind: WikiKind, objectId: string) {
    const meta = await api.removeChapterObject(
      projectId,
      chapterId,
      kind,
      objectId,
    );
    setContent((prev) => (prev ? { ...prev, meta } : prev));
  }

  async function toggleImportant(kind: WikiKind, objectId: string) {
    if (!content) return;
    const obj = content.meta.objects.find(
      (o) => o.kind === kind && o.id === objectId,
    );
    if (!obj) return;
    const meta = await api.setObjectImportant(
      projectId,
      chapterId,
      kind,
      objectId,
      !obj.important,
    );
    setContent((prev) => (prev ? { ...prev, meta } : prev));
  }

  async function addObject() {
    if (!addObjectId) return;
    const meta = await api.addChapterObject(
      projectId,
      chapterId,
      addKind,
      addObjectId,
      "manual",
    );
    setContent((prev) => (prev ? { ...prev, meta } : prev));
    setAddingObject(false);
    setAddObjectId("");
  }

  function captureSelection() {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    selectionRef.current = {
      start,
      end,
      text: markdownRef.current.slice(start, end),
    };
    setActiveAlign(findAlignBlockAt(markdownRef.current, start)?.align ?? "left");
  }

  function setMarkdownDirty(next: string) {
    setMarkdown(next);
    markdownRef.current = next;
    setBodyDirty(true);
  }

  const saveAll = useCallback(async () => {
    if (!content) return;
    setSaving(true);
    try {
      const meta = { ...content.meta, title, summary, numbered };
      await Promise.all([
        api.saveChapterMarkdown(projectId, chapterId, markdownRef.current),
        api.updateChapterMeta(projectId, meta),
      ]);
      lastSavedBodyRef.current = markdownRef.current;
      setContent({ ...content, meta, markdown: markdownRef.current });
      setBodyDirty(false);
      setMetaDirty(false);
      const stamp = new Date().toLocaleTimeString();
      setSavedAt(stamp);
      setBodySavedAt(stamp);
      const detail = await api.getProject(projectId);
      setDisplayNumber(
        chapterDisplayNumbers(detail.project.chapters).get(chapterId) ?? null,
      );
    } catch (e) {
      showToast(String(e));
    } finally {
      setSaving(false);
    }
  }, [content, projectId, chapterId, title, summary, numbered]);

  const saveMeta = useCallback(async () => {
    if (!content || !metaDirty) return;
    try {
      const meta = { ...content.meta, title, summary, numbered };
      const updated = await api.updateChapterMeta(projectId, meta);
      setContent((prev) => (prev ? { ...prev, meta: updated } : prev));
      setMetaDirty(false);
      setSavedAt(new Date().toLocaleTimeString());
      const detail = await api.getProject(projectId);
      setDisplayNumber(
        chapterDisplayNumbers(detail.project.chapters).get(chapterId) ?? null,
      );
    } catch (e) {
      showToast(String(e));
    }
  }, [content, metaDirty, projectId, chapterId, title, summary, numbered]);

  useEffect(() => {
    if (!metaDirty || !content) return;
    const timer = window.setTimeout(() => {
      void saveMeta();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [metaDirty, title, summary, numbered, content, saveMeta]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveAll();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveAll]);

  function ensureEditMode() {
    if (mode !== "edit") setMode("edit");
  }

  function applyAtSelection(replacement: string, preferReplace: boolean) {
    const md = markdownRef.current;
    const sel = selectionRef.current;
    let start = sel.start;
    let end = preferReplace ? sel.end : sel.start;
    if (start > md.length) start = md.length;
    if (end > md.length) end = md.length;
    if (end < start) end = start;

    const next = md.slice(0, start) + replacement + md.slice(end);
    setMarkdownDirty(next);
    setMode("edit");
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      const pos = start + replacement.length;
      el.setSelectionRange(pos, pos);
      captureSelection();
    });
  }

  function openNotePrompt() {
    ensureEditMode();
    captureSelection();
    setPromptSeed("");
    setPromptKind("note");
  }

  function openCitePrompt() {
    ensureEditMode();
    captureSelection();
    const sel = selectionRef.current;
    setPromptSeed(sel.start !== sel.end ? sel.text : "");
    setPromptKind("cite");
  }

  async function onPromptConfirm(value: string) {
    const kind = promptKind;
    setPromptKind(null);
    if (!kind) return;
    const sel = selectionRef.current;

    if (kind === "note") {
      const noteBody = value.trim() || "New note";
      try {
        const note = await api.createChapterNote(
          projectId,
          chapterId,
          noteBody,
        );
        setNotes((prev) => [...prev, note]);
        const insertAt = sel.end;
        const md = markdownRef.current;
        const marker = noteMarker(note.id);
        const next = md.slice(0, insertAt) + marker + md.slice(insertAt);
        setMarkdownDirty(next);
        setMode("edit");
        setActiveNoteId(note.id);
        requestAnimationFrame(() => {
          const el = taRef.current;
          if (!el) return;
          el.focus();
          const pos = insertAt + marker.length;
          el.setSelectionRange(pos, pos);
          captureSelection();
        });
      } catch (e) {
        showToast(String(e));
      }
      return;
    }

    if (kind === "cite") {
      const citeBody = value.trim() || sel.text;
      if (!citeBody) {
        showToast("Enter citation text.");
        return;
      }
      if (sel.start !== sel.end) {
        applyAtSelection(wrapCite(citeBody), true);
      } else {
        applyAtSelection(wrapCite(citeBody), false);
      }
    }
  }

  async function saveNoteBody(noteId: string) {
    try {
      const updated = await api.updateChapterNote(
        projectId,
        chapterId,
        noteId,
        noteDraft,
      );
      setNotes((prev) =>
        prev.map((n) => (n.id === noteId ? updated : n)),
      );
      setEditingNoteId(null);
    } catch (e) {
      showToast(String(e));
    }
  }

  async function deleteNote(noteId: string) {
    try {
      await api.deleteChapterNote(projectId, chapterId, noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      if (markdownRef.current.includes(noteMarker(noteId))) {
        setMarkdownDirty(removeNoteMarker(markdownRef.current, noteId));
      }
      if (editingNoteId === noteId) setEditingNoteId(null);
      if (activeNoteId === noteId) setActiveNoteId(null);
    } catch (e) {
      showToast(String(e));
    }
  }

  function applyAlign(align: TextAlign) {
    ensureEditMode();
    captureSelection();
    const sel = selectionRef.current;
    if (sel.start === sel.end) {
      showToast("Select the paragraph(s) to align.");
      return;
    }
    const result = applyTextAlign(
      markdownRef.current,
      sel.start,
      sel.end,
      align,
    );
    if (!result) return;
    setMarkdownDirty(result.next);
    setMode("edit");
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.selectStart, result.selectEnd);
      captureSelection();
    });
  }

  function toolMouseDown(e: MouseEvent) {
    e.preventDefault();
    captureSelection();
  }

  if (!content) {
    return <p className="page muted">Loading chapter…</p>;
  }

  const html = renderMarkdown(markdown, {
    showNotes,
    citeIdPrefix: chapterId,
  });
  const chapterWords = countWordsInMarkdown(markdown);
  const showSideNotes = showNotes && orderedNotes.length > 0;

  return (
    <div
      className={`page editor ${showSideNotes ? "editor-with-notes" : ""} mode-${mode}`}
    >
      <nav className="crumbs">
            <Link to="/">Projects</Link>
            <span>/</span>
            <Link to={`/project/${projectId}/chapters`}>Chapters</Link>
            <span>/</span>
            <span>{content.meta.title}</span>
          </nav>

          <header className="editor-header">
            <input
              className="title-input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setMetaDirty(true);
              }}
            />
            <div className="editor-meta">
              <label className="toggle chapter-number-toggle">
                <input
                  type="checkbox"
                  checked={numbered}
                  onChange={(e) => {
                    setNumbered(e.target.checked);
                    setMetaDirty(true);
                  }}
                />
                {numbered
                  ? displayNumber != null
                    ? `Numbered (Ch. ${displayNumber})`
                    : "Numbered"
                  : "Unnumbered"}
              </label>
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
                onClick={() => void saveAll()}
              >
                Save all
              </button>
            </div>
          </header>

          <CollapsibleSection
            title="Chapter plan / description"
            className="chapter-plan"
          >
            <textarea
              className="plan-textarea"
              value={summary}
              onChange={(e) => {
                setSummary(e.target.value);
                setMetaDirty(true);
              }}
              placeholder="What happens in this chapter?"
              rows={5}
            />
          </CollapsibleSection>

          {wiki && (
            <CollapsibleSection
              title="In this chapter"
              className="editor-objects top glass-panel"
            >
              {content.meta.objects.length === 0 && !addingObject && (
                <p className="muted small">No linked objects yet.</p>
              )}
              <ul className="chapter-cast">
                {content.meta.objects.map((o) => {
                  const entry = entriesForKind(wiki, o.kind).find(
                    (e) => e.id === o.id,
                  );
                  if (!entry) return null;
                  const key = `${o.kind}-${o.id}`;
                  const editing = editingBlob === key;
                  return (
                    <li key={key} className="cast-item row">
                      <div className="cast-head">
                        <Link
                          to={`/project/${projectId}/wiki/${o.kind}/${o.id}`}
                        >
                          {entry.name}
                        </Link>
                        <span className={`kind-badge kind-${o.kind}`}>
                          {kindLabel(o.kind as WikiKind)}
                        </span>
                        {o.important && <span className="badge">★</span>}
                        {o.source === "auto" && (
                          <span className="badge muted-badge">auto</span>
                        )}
                        <div className="cast-actions">
                          <button
                            type="button"
                            title={
                              o.important ? "Demote" : "Promote important"
                            }
                            onClick={() => toggleImportant(o.kind, o.id)}
                          >
                            {o.important ? "★" : "☆"}
                          </button>
                          <button
                            type="button"
                            title="Remove from chapter"
                            onClick={() => removeObject(o.kind, o.id)}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      {editing ? (
                        <div className="inline-edit cast-note-edit">
                          <input
                            value={blobDraft}
                            onChange={(e) => setBlobDraft(e.target.value)}
                            placeholder="What are they doing in this chapter?"
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => saveBlobNote(o.kind, o.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn ghost small"
                            onClick={() => setEditingBlob(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="cast-note beside"
                          onClick={() => {
                            setEditingBlob(key);
                            setBlobDraft(o.blob_note || "");
                          }}
                        >
                          {o.blob_note
                            ? o.blob_note
                            : "Add what they’re doing here…"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="cast-add-wrap">
                {addingObject ? (
                  <div className="inline-edit cast-add">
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
                      {entriesForKind(wiki, addKind)
                        .filter(
                          (e) =>
                            !content.meta.objects.some(
                              (o) => o.kind === addKind && o.id === e.id,
                            ),
                        )
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="btn small"
                      onClick={addObject}
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => {
                        setAddingObject(false);
                        setAddObjectId("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => setAddingObject(true)}
                  >
                    + Tag object / theme
                  </button>
                )}
              </div>
            </CollapsibleSection>
          )}

          <TodoPanel
            projectId={projectId}
            compact
            title="Chapter todos"
            filter={{
              kind: "chapter",
              id: chapterId,
              label: content.meta.title,
            }}
          />

      <div className="toolbar glass-panel">
        <div
          className="mode-toggle"
          role="group"
          aria-label="Editor mode"
        >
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
        <span className="toolbar-sep" />
        <label className="toggle">
          <input
            type="checkbox"
            checked={showNotes}
            onChange={(e) => setShowNotes(e.target.checked)}
          />
          Notes
        </label>
        <span className="toolbar-sep" />
        <button
          type="button"
          className="btn ghost small"
          onMouseDown={toolMouseDown}
          onClick={openNotePrompt}
        >
          Add note
        </button>
        <button
          type="button"
          className="btn ghost small"
          onMouseDown={toolMouseDown}
          onClick={openCitePrompt}
        >
          Citation
        </button>
        <button
          type="button"
          className={`btn ghost small ${activeAlign === "left" ? "active" : ""}`}
          aria-pressed={activeAlign === "left"}
          onMouseDown={toolMouseDown}
          onClick={() => applyAlign("left")}
        >
          Left
        </button>
        <button
          type="button"
          className={`btn ghost small ${activeAlign === "center" ? "active" : ""}`}
          aria-pressed={activeAlign === "center"}
          onMouseDown={toolMouseDown}
          onClick={() => applyAlign("center")}
        >
          Center
        </button>
        <button
          type="button"
          className={`btn ghost small ${activeAlign === "right" ? "active" : ""}`}
          aria-pressed={activeAlign === "right"}
          onMouseDown={toolMouseDown}
          onClick={() => applyAlign("right")}
        >
          Right
        </button>
        <button
          type="button"
          className={`btn ghost small ${activeAlign === "justify" ? "active" : ""}`}
          aria-pressed={activeAlign === "justify"}
          onMouseDown={toolMouseDown}
          onClick={() => applyAlign("justify")}
        >
          Justify
        </button>
      </div>

      {toast && <p className="toast">{toast}</p>}

      <div className="editor-body-bar">
        <span
          className={`status ${savingBody ? "saving" : bodyDirty ? "dirty" : ""}`}
        >
          {savingBody
            ? "Saving body…"
            : bodyDirty
              ? "Body unsaved · autosave armed"
              : bodySavedAt
                ? `Body saved ${bodySavedAt}`
                : "Body synced"}
        </span>
        <span className="editor-body-stats muted small">
          {chapterWords.toLocaleString()} words
        </span>
        <PageEstimate
          wordCount={chapterWords}
          compact
          className="page-estimate inline"
        />
        <button
          type="button"
          className="btn small"
          disabled={savingBody || !bodyDirty}
          onClick={() => void saveBody()}
        >
          Save body
        </button>
      </div>

      <div className={`editor-stage ${showSideNotes ? "has-notes" : ""}`}>
        <div className="editor-main">
          {mode === "edit" ? (
            <textarea
              ref={taRef}
              className="md-editor glass-panel"
              value={markdown}
              onChange={(e) => setMarkdownDirty(e.target.value)}
              onBlur={() => {
                if (bodyDirtyRef.current) void saveBody();
              }}
              onSelect={captureSelection}
              onKeyUp={captureSelection}
              onMouseUp={captureSelection}
              onKeyDown={(e) => {
                if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  e.preventDefault();
                  const ta = e.currentTarget;
                  const start = ta.selectionStart;
                  const end = ta.selectionEnd;
                  const insert = "    ";
                  const next =
                    markdown.slice(0, start) + insert + markdown.slice(end);
                  setMarkdownDirty(next);
                  requestAnimationFrame(() => {
                    ta.selectionStart = ta.selectionEnd = start + insert.length;
                  });
                  return;
                }

                if (
                  (e.metaKey || e.ctrlKey) &&
                  !e.altKey &&
                  e.key.toLowerCase() === "i"
                ) {
                  e.preventDefault();
                  const ta = e.currentTarget;
                  const start = ta.selectionStart;
                  const end = ta.selectionEnd;
                  const { next, selectStart, selectEnd } = toggleItalics(
                    markdownRef.current,
                    start,
                    end,
                  );
                  setMarkdownDirty(next);
                  requestAnimationFrame(() => {
                    ta.focus();
                    ta.setSelectionRange(selectStart, selectEnd);
                    captureSelection();
                  });
                }
              }}
              spellCheck
            />
          ) : (
            <article
              className={`md-preview glass-panel ${showNotes ? "" : "hide-notes"}`}
              dangerouslySetInnerHTML={{ __html: html }}
              onClick={handleCiteLinkClick}
            />
          )}
        </div>

        {showSideNotes && (
          <aside className="note-rail" aria-label="Chapter notes">
            {orderedNotes.map((n, i) => {
              const inDoc = referencedIds.includes(n.id);
              const editing = editingNoteId === n.id;
              return (
                <div
                  key={n.id}
                  className={`note-bubble glass-panel ${activeNoteId === n.id ? "active" : ""} ${inDoc ? "" : "orphan"}`}
                  onClick={() => setActiveNoteId(n.id)}
                >
                  <div className="note-bubble-head">
                    <span className="note-bubble-index">{i + 1}</span>
                    <code className="note-bubble-id">[note-{n.id}]</code>
                    {!inDoc && (
                      <span className="note-orphan-tag">unlinked</span>
                    )}
                    <div className="note-bubble-actions">
                      <button
                        type="button"
                        className="btn ghost small"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingNoteId(n.id);
                          setNoteDraft(n.body);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn ghost small danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteNote(n.id);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {editing ? (
                    <div className="note-bubble-edit">
                      <textarea
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        rows={4}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="inline-edit">
                        <button
                          type="button"
                          className="btn small"
                          onClick={(e) => {
                            e.stopPropagation();
                            void saveNoteBody(n.id);
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingNoteId(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="note-bubble-body">
                      {n.body.trim() || (
                        <span className="muted">Empty note</span>
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </aside>
        )}
      </div>

      <TextPrompt
        open={promptKind === "note"}
        title="Chapter note"
        label="Note text is stored separately. A [note-…] marker is inserted at the cursor."
        initialValue={promptSeed}
        placeholder="e.g. Reminder: foreshadow the letter"
        confirmLabel="Add note"
        onConfirm={onPromptConfirm}
        onCancel={() => setPromptKind(null)}
      />

      <TextPrompt
        open={promptKind === "cite"}
        title="Citation"
        label="Source text for a numbered footnote. In preview, [1] links down to the footer."
        initialValue={promptSeed}
        placeholder="e.g. Author, Title, p. 12"
        confirmLabel="Insert citation"
        onConfirm={onPromptConfirm}
        onCancel={() => setPromptKind(null)}
      />
    </div>
  );
}
