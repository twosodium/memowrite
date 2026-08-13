import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { normalizeCategoryPath } from "../types";

interface Props {
  open: boolean;
  /** Category names available to add (already filtered). */
  options: string[];
  onPick: (value: string) => void;
  onCancel: () => void;
}

const CREATE_NEW = "__create_new__";

/** Pick an existing category or create a new one. */
export function CategoryPicker({ open, options, onPick, onCancel }: Props) {
  const [selected, setSelected] = useState("");
  const [newName, setNewName] = useState("");
  const selectRef = useRef<HTMLSelectElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const creating = selected === CREATE_NEW;

  const displayOptions = useMemo(
    () =>
      [...options]
        .map((name) => ({
          value: name,
          label: normalizeCategoryPath(name) || name,
        }))
        .sort((a, b) =>
          a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
        ),
    [options],
  );

  useEffect(() => {
    if (!open) return;
    setSelected("");
    setNewName("");
    requestAnimationFrame(() => {
      selectRef.current?.focus();
    });
  }, [open]);

  useEffect(() => {
    if (open && creating) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open, creating]);

  if (!open) return null;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (creating) {
      const trimmed = newName.trim();
      if (!trimmed) return;
      onPick(trimmed);
      return;
    }
    if (!selected) return;
    onPick(selected);
  }

  const canSubmit = creating ? newName.trim().length > 0 : selected.length > 0;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Add category"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h3>Add category</h3>
        <p className="muted small">
          Choose an existing category, or create a new one.
        </p>
        <label className="block-label">
          Category
          <select
            ref={selectRef}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onCancel();
              }
            }}
          >
            <option value="">Select…</option>
            {displayOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value={CREATE_NEW}>Create new…</option>
          </select>
        </label>
        {creating && (
          <label className="block-label">
            New category name
            <input
              ref={inputRef}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Category name…"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onCancel();
                }
              }}
            />
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={!canSubmit}>
            Add
          </button>
        </div>
      </form>
    </div>
  );
}
