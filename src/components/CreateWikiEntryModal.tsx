import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { WIKI_KINDS, kindLabel, type WikiKind } from "../types";

interface Props {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onCreated?: () => void;
}

/** Create a wiki entry (kind + name), then open it. */
export function CreateWikiEntryModal({
  open,
  projectId,
  onClose,
  onCreated,
}: Props) {
  const navigate = useNavigate();
  const [kind, setKind] = useState<WikiKind>("character");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setKind("character");
    setName("");
    setCreating(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [open]);

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const entry = await api.createWikiEntry(projectId, kind, trimmed);
      onClose();
      onCreated?.();
      navigate(`/project/${projectId}/wiki/${entry.kind}/${entry.id}`);
    } catch (err) {
      console.error(err);
      window.alert(String(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Add to wiki"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void onSubmit(e)}
      >
        <h3>Add to wiki</h3>
        <label className="block-label">
          Type
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as WikiKind)}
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
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`${kindLabel(kind)} name…`}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn"
            disabled={creating || !name.trim()}
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </div>
      </form>
    </div>
  );
}
