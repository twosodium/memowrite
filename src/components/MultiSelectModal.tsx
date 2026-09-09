import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

export interface MultiSelectItem {
  value: string;
  label: string;
  hint?: string;
}

interface Props {
  open: boolean;
  title: string;
  description?: string;
  items: MultiSelectItem[];
  /** Values checked when the modal opens. */
  selected: string[];
  applyLabel?: string;
  emptyHint?: string;
  onApply: (values: string[]) => void;
  onCancel: () => void;
  /**
   * Optional "create new" affordance. Returns the value to add to the
   * selection (or null to cancel the addition).
   */
  onCreate?: (raw: string) => Promise<string | null> | string | null;
  createPlaceholder?: string;
}

/** Modal with a checkbox list, a select-all toggle, and optional create. */
export function MultiSelectModal({
  open,
  title,
  description,
  items,
  selected,
  applyLabel = "Save",
  emptyHint = "Nothing to choose from.",
  onApply,
  onCancel,
  onCreate,
  createPlaceholder = "New name…",
}: Props) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState<MultiSelectItem[]>([]);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const firstBoxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setChecked(new Set(selected));
    setExtra([]);
    setNewName("");
    requestAnimationFrame(() => firstBoxRef.current?.focus());
  }, [open, selected]);

  const allItems = useMemo(() => {
    const seen = new Set(items.map((i) => i.value));
    return [...items, ...extra.filter((e) => !seen.has(e.value))];
  }, [items, extra]);

  if (!open) return null;

  const allChecked = allItems.length > 0 && allItems.every((i) => checked.has(i.value));

  function toggle(value: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  function toggleAll() {
    setChecked(allChecked ? new Set() : new Set(allItems.map((i) => i.value)));
  }

  async function create() {
    const raw = newName.trim();
    if (!raw || !onCreate) return;
    setCreating(true);
    try {
      const value = await onCreate(raw);
      if (value) {
        setExtra((prev) =>
          prev.some((e) => e.value === value)
            ? prev
            : [...prev, { value, label: value }],
        );
        setChecked((prev) => new Set(prev).add(value));
      }
      setNewName("");
    } finally {
      setCreating(false);
    }
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    onApply(allItems.filter((i) => checked.has(i.value)).map((i) => i.value));
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <form
        className="modal multiselect-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h3>{title}</h3>
        {description && <p className="muted small">{description}</p>}

        {allItems.length === 0 ? (
          <p className="muted small">{emptyHint}</p>
        ) : (
          <>
            <label className="multiselect-all">
              <input
                type="checkbox"
                checked={allChecked}
                onChange={toggleAll}
              />
              <span>Select all</span>
            </label>
            <div className="multiselect-list">
              {allItems.map((item, i) => (
                <label key={item.value} className="multiselect-option">
                  <input
                    ref={i === 0 ? firstBoxRef : undefined}
                    type="checkbox"
                    checked={checked.has(item.value)}
                    onChange={() => toggle(item.value)}
                  />
                  <span className="multiselect-label">{item.label}</span>
                  {item.hint && (
                    <span className="muted small"> {item.hint}</span>
                  )}
                </label>
              ))}
            </div>
          </>
        )}

        {onCreate && (
          <div className="multiselect-create">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={createPlaceholder}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void create();
                }
              }}
            />
            <button
              type="button"
              className="btn ghost small"
              onClick={() => void create()}
              disabled={creating || !newName.trim()}
            >
              Add new
            </button>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn">
            {applyLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
