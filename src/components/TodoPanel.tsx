import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { WikiImage } from "./WikiImage";
import { renderMarkdown } from "../markdown";
import {
  chapterDisplayNumbers,
  chapterLabel,
} from "../chapterNumbering";
import {
  TODO_TARGET_KINDS,
  entriesForKind,
  todoTargetLabel,
  type ChapterMeta,
  type TodoAssignment,
  type TodoItem,
  type TodoTargetKind,
  type WikiBundle,
  type WikiKind,
} from "../types";

interface Props {
  projectId: string;
  filter?: { kind: TodoTargetKind; id: string; label?: string };
  compact?: boolean;
  title?: string;
}

function assignmentLabel(
  a: TodoAssignment,
  chapters: ChapterMeta[],
  wiki: WikiBundle | null,
  numbers: Map<string, number | null>,
): string {
  if (a.kind === "chapter") {
    const ch = chapters.find((c) => c.id === a.id);
    return ch ? chapterLabel(ch, numbers) : "Chapter";
  }
  const entry = wiki
    ? entriesForKind(wiki, a.kind as WikiKind).find((e) => e.id === a.id)
    : undefined;
  return entry?.name || todoTargetLabel(a.kind);
}

export function TodoPanel({
  projectId,
  filter,
  compact = false,
  title = "Todos",
}: Props) {
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [wiki, setWiki] = useState<WikiBundle | null>(null);
  const [chapters, setChapters] = useState<ChapterMeta[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<TodoItem | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [assignKind, setAssignKind] = useState<TodoTargetKind>("character");
  const [assignId, setAssignId] = useState("");
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createNotes, setCreateNotes] = useState("");
  const [createAssignments, setCreateAssignments] = useState<TodoAssignment[]>(
    [],
  );
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    const [list, detail] = await Promise.all([
      filter
        ? api.listTodosFor(projectId, filter.kind, filter.id)
        : api.listTodos(projectId),
      api.getProject(projectId),
    ]);
    setTodos(list);
    setWiki(detail.wiki);
    setChapters(
      [...detail.project.chapters].sort((a, b) => a.order - b.order),
    );
  }, [projectId, filter]);

  useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  const active = useMemo(() => todos.filter((t) => !t.done), [todos]);
  const completed = useMemo(() => todos.filter((t) => t.done), [todos]);
  const chapterNumbers = useMemo(
    () => chapterDisplayNumbers(chapters),
    [chapters],
  );

  function openAdd() {
    setCreateTitle("");
    setCreateNotes("");
    setCreateAssignments(
      filter ? [{ kind: filter.kind, id: filter.id }] : [],
    );
    setAssignKind(filter?.kind ?? "character");
    setAssignId("");
    setAddOpen(true);
  }

  function closeAdd() {
    setAddOpen(false);
    setCreating(false);
  }

  async function submitCreate(e?: FormEvent) {
    e?.preventDefault();
    if (!createTitle.trim() || creating) return;
    setCreating(true);
    try {
      const created = await api.createTodo(projectId, createTitle.trim());
      await api.updateTodo(projectId, {
        ...created,
        title: createTitle.trim(),
        notes: createNotes,
        assignments: createAssignments,
      });
      closeAdd();
      await refresh();
    } finally {
      setCreating(false);
    }
  }

  function startEdit(todo: TodoItem) {
    setEditingId(todo.id);
    setDraft({ ...todo });
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(null);
  }

  async function saveDraft() {
    if (!draft) return;
    setSaving(true);
    try {
      await api.updateTodo(projectId, draft);
      await refresh();
      setEditingId(null);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  async function toggleDone(todo: TodoItem) {
    await api.updateTodo(projectId, {
      ...todo,
      done: !todo.done,
    });
    if (editingId === todo.id) cancelEdit();
    await refresh();
  }

  async function removeTodo(id: string) {
    if (!confirm("Permanently delete this todo?")) return;
    await api.deleteTodo(projectId, id);
    if (editingId === id) cancelEdit();
    await refresh();
  }

  function assignOptions(kind: TodoTargetKind): { id: string; label: string }[] {
    if (kind === "chapter") {
      return chapters.map((c) => {
        const num = chapterNumbers.get(c.id);
        return {
          id: c.id,
          label: num != null ? `${num}. ${c.title}` : c.title,
        };
      });
    }
    if (!wiki) return [];
    return entriesForKind(wiki, kind as WikiKind).map((e) => ({
      id: e.id,
      label: e.name,
    }));
  }

  function AssignmentEditor({
    assignments,
    onChange,
  }: {
    assignments: TodoAssignment[];
    onChange: (next: TodoAssignment[]) => void;
  }) {
    return (
      <>
        <p className="muted small">Assigned to</p>
        <ul className="todo-assign-list">
          {assignments.map((a) => (
            <li key={`${a.kind}-${a.id}`}>
              <span className="todo-assign-label">
                {a.kind !== "chapter" && (
                  <WikiImage
                    projectId={projectId}
                    filename={
                      wiki
                        ? entriesForKind(wiki, a.kind as WikiKind).find(
                            (e) => e.id === a.id,
                          )?.profile_image
                        : null
                    }
                    className="todo-avatar-img sm"
                    alt=""
                    fallbackLabel={assignmentLabel(
                      a,
                      chapters,
                      wiki,
                      chapterNumbers,
                    )}
                  />
                )}
                {assignmentLabel(a, chapters, wiki, chapterNumbers)}
              </span>
              <button
                type="button"
                className="btn ghost small"
                onClick={() =>
                  onChange(
                    assignments.filter(
                      (y) => !(y.kind === a.kind && y.id === a.id),
                    ),
                  )
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <div className="inline-edit">
          <select
            value={assignKind}
            onChange={(e) => {
              setAssignKind(e.target.value as TodoTargetKind);
              setAssignId("");
            }}
          >
            {TODO_TARGET_KINDS.map((k) => (
              <option key={k} value={k}>
                {todoTargetLabel(k)}
              </option>
            ))}
          </select>
          <select
            value={assignId}
            onChange={(e) => setAssignId(e.target.value)}
          >
            <option value="">Select…</option>
            {assignOptions(assignKind)
              .filter(
                (o) =>
                  !assignments.some(
                    (a) => a.kind === assignKind && a.id === o.id,
                  ),
              )
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              if (!assignId) return;
              onChange([
                ...assignments,
                { kind: assignKind, id: assignId },
              ]);
              setAssignId("");
            }}
          >
            Assign
          </button>
        </div>
      </>
    );
  }

  function AssignmentAvatars({ todo }: { todo: TodoItem }) {
    if (todo.assignments.length === 0) return null;
    return (
      <div
        className="todo-avatars"
        title={todo.assignments
          .map((a) => assignmentLabel(a, chapters, wiki, chapterNumbers))
          .join(", ")}
      >
        {todo.assignments.map((a) => {
          if (a.kind === "chapter") {
            const ch = chapters.find((c) => c.id === a.id);
            const num = ch ? chapterNumbers.get(ch.id) : null;
            return (
              <Link
                key={`chapter-${a.id}`}
                to={`/project/${projectId}/chapter/${a.id}`}
                className="todo-avatar chapter-avatar"
                title={ch ? chapterLabel(ch, chapterNumbers) : "Chapter"}
              >
                {num != null ? num : "§"}
              </Link>
            );
          }
          const entry = wiki
            ? entriesForKind(wiki, a.kind as WikiKind).find((e) => e.id === a.id)
            : undefined;
          return (
            <Link
              key={`${a.kind}-${a.id}`}
              to={`/project/${projectId}/wiki/${a.kind}/${a.id}`}
              className="todo-avatar"
              title={entry?.name || a.kind}
            >
              <WikiImage
                projectId={projectId}
                filename={entry?.profile_image}
                className="todo-avatar-img"
                alt={entry?.name || ""}
                fallbackLabel={entry?.name || a.kind}
              />
            </Link>
          );
        })}
      </div>
    );
  }

  function renderTodoList(list: TodoItem[], emptyLabel: string) {
    if (list.length === 0) {
      return <p className="muted small">{emptyLabel}</p>;
    }
    return (
      <ul className="todo-list">
        {list.map((todo) => {
          const isEditing = editingId === todo.id && draft?.id === todo.id;
          return (
            <li
              key={todo.id}
              className={`todo-item ${todo.done ? "done" : ""} ${isEditing ? "editing" : ""}`}
            >
              <div className="todo-row">
                <input
                  type="checkbox"
                  checked={todo.done}
                  onChange={() => toggleDone(todo)}
                  aria-label={todo.done ? "Mark incomplete" : "Mark complete"}
                />
                {isEditing ? (
                  <input
                    className="todo-title-input"
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                  />
                ) : (
                  <button
                    type="button"
                    className="todo-title-btn"
                    onClick={() => startEdit(todo)}
                  >
                    {todo.title}
                  </button>
                )}
                <AssignmentAvatars todo={isEditing ? draft : todo} />
              </div>

              {isEditing ? (
                <div className="todo-detail">
                  <label className="block-label">
                    Notes
                    <textarea
                      rows={4}
                      value={draft.notes}
                      onChange={(e) =>
                        setDraft({ ...draft, notes: e.target.value })
                      }
                      placeholder="Markdown notes…"
                    />
                  </label>

                  <AssignmentEditor
                    assignments={draft.assignments}
                    onChange={(assignments) =>
                      setDraft({ ...draft, assignments })
                    }
                  />

                  <div className="create-row">
                    <button
                      type="button"
                      className="btn small"
                      disabled={saving}
                      onClick={() => void saveDraft()}
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={cancelEdit}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn ghost small danger"
                      onClick={() => removeTodo(todo.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="todo-view">
                  {todo.notes.trim() ? (
                    <div
                      className="todo-notes-md"
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdown(todo.notes, {
                          showNotes: true,
                        }),
                      }}
                    />
                  ) : (
                    <p className="muted small">No notes yet.</p>
                  )}
                  <button
                    type="button"
                    className="btn ghost small"
                    onClick={() => startEdit(todo)}
                  >
                    Edit
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section
      className={`todo-panel ${compact ? "compact" : ""} ${collapsed ? "is-collapsed" : ""}`}
    >
      <div className="panel-head">
        <strong>
          {title}
          {filter?.label ? ` · ${filter.label}` : ""}
        </strong>
        <div className="collapsible-actions">
          {!collapsed && (
            <button
              type="button"
              className="btn small"
              onClick={openAdd}
            >
              Add
            </button>
          )}
          {!compact && !collapsed && filter && (
            <Link className="btn ghost small" to={`/project/${projectId}/plot`}>
              All todos
            </Link>
          )}
          <button
            type="button"
            className="btn ghost small collapse-btn"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand todos" : "Collapse todos"}
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? "+" : "−"}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <h4 className="todo-section-title">Active</h4>
          {renderTodoList(active, "No active todos.")}

          <div className="todo-completed-bin">
            <button
              type="button"
              className="todo-bin-toggle"
              onClick={() => setShowCompleted((v) => !v)}
            >
              <span className="chev">{showCompleted ? "▾" : "▸"}</span>
              Completed ({completed.length})
            </button>
            {showCompleted && (
              <div className="todo-bin-body">
                {renderTodoList(
                  completed,
                  "Completed bin is empty. Checking off a todo moves it here.",
                )}
              </div>
            )}
          </div>
        </>
      )}

      {addOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={closeAdd}
        >
          <form
            className="modal todo-create-modal"
            role="dialog"
            aria-modal="true"
            aria-label="New todo"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void submitCreate(e)}
          >
            <h3>New todo</h3>
            <label className="block-label">
              Title
              <input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="What needs doing?"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    closeAdd();
                  }
                }}
              />
            </label>
            <label className="block-label">
              Notes
              <textarea
                rows={4}
                value={createNotes}
                onChange={(e) => setCreateNotes(e.target.value)}
                placeholder="Markdown notes…"
              />
            </label>
            <AssignmentEditor
              assignments={createAssignments}
              onChange={setCreateAssignments}
            />
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={closeAdd}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn"
                disabled={creating || !createTitle.trim()}
              >
                {creating ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
