import { useState } from "react";
import type { AppearanceNode } from "../types";

interface Props {
  nodes: AppearanceNode[];
  onSelectChapter?: (projectId: string, chapterId: string) => void;
  onEditNote?: (node: AppearanceNode, note: string) => void;
}

export function AppearanceGraph({ nodes, onSelectChapter, onEditNote }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  if (nodes.length === 0) {
    return <p className="muted">No chapter appearances yet.</p>;
  }

  const width = Math.max(320, nodes.length * 88 + 40);
  const height = 140;
  const cy = 56;
  const r = 22;

  return (
    <div className="appearance-graph">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="img"
        aria-label="Chapter appearance graph"
      >
        {nodes.slice(1).map((n, i) => {
          const x1 = 40 + i * 88;
          const x2 = 40 + (i + 1) * 88;
          return (
            <line
              key={`l-${n.chapter_id}`}
              x1={x1}
              y1={cy}
              x2={x2}
              y2={cy}
              className="graph-edge"
            />
          );
        })}
        {nodes.map((n, i) => {
          const cx = 40 + i * 88;
          return (
            <g
              key={n.chapter_id}
              className="graph-node"
              onClick={() => onSelectChapter?.(n.project_id, n.chapter_id)}
              style={{ cursor: onSelectChapter ? "pointer" : "default" }}
            >
              <circle
                cx={cx}
                cy={cy}
                r={r}
                className={
                  n.important ? "graph-circle important" : "graph-circle"
                }
              />
              <text
                x={cx}
                y={cy + 4}
                textAnchor="middle"
                className="graph-label"
              >
                {n.chapter_number != null ? n.chapter_number : "·"}
              </text>
              <text
                x={cx}
                y={cy + r + 16}
                textAnchor="middle"
                className="graph-title"
              >
                {n.chapter_title.length > 12
                  ? n.chapter_title.slice(0, 11) + "…"
                  : n.chapter_title}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="blob-notes">
        {nodes.map((n) => (
          <li key={n.chapter_id}>
            <strong>
              {n.chapter_number != null
                ? `Ch. ${n.chapter_number} · ${n.chapter_title}`
                : n.chapter_title}
            </strong>
            {n.important && <span className="badge">important</span>}
            {n.source === "auto" && <span className="badge muted-badge">auto</span>}
            {editing === n.chapter_id ? (
              <div className="inline-edit">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Short note for this chapter blob"
                  autoFocus
                />
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    onEditNote?.(n, draft);
                    setEditing(null);
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  setEditing(n.chapter_id);
                  setDraft(n.blob_note || "");
                }}
              >
                {n.blob_note ? n.blob_note : "Add blob note…"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
