import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import {
  kindLabel,
  type CoappearanceGraph,
  type GraphEdge,
  type WikiKind,
} from "../types";

const KIND_COLOR: Record<WikiKind, string> = {
  character: "#2f5d50",
  place: "#3d5a80",
  event: "#8a6a2f",
  item: "#6b4f3a",
  concept: "#5c4d7a",
  theme: "#8b3a3a",
  category: "#4a6b5c",
};

function nodeKey(kind: WikiKind, id: string) {
  return `${kind}:${id}`;
}

export function GraphPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const [graph, setGraph] = useState<CoappearanceGraph | null>(null);
  const [projectName, setProjectName] = useState("");
  const [hoverEdge, setHoverEdge] = useState<GraphEdge | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.getCoappearanceGraph(projectId),
      api.getProject(projectId),
    ])
      .then(([g, d]) => {
        setGraph(g);
        setProjectName(d.project.name);
      })
      .catch((e) => setError(String(e)));
  }, [projectId]);

  const layout = useMemo(() => {
    if (!graph) return { positions: new Map<string, { x: number; y: number }>(), size: 640 };
    const n = Math.max(graph.nodes.length, 1);
    const size = Math.max(560, Math.min(900, 120 + n * 36));
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.38;
    const positions = new Map<string, { x: number; y: number }>();
    graph.nodes.forEach((node, i) => {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      positions.set(nodeKey(node.kind, node.id), {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      });
    });
    return { positions, size };
  }, [graph]);

  if (error) return <p className="page error">{error}</p>;
  if (!graph) return <p className="page muted">Loading graph…</p>;

  const maxWeight = Math.max(1, ...graph.edges.map((e) => e.weight));

  return (
    <div className="page graph-page">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <Link to={`/project/${projectId}`}>{projectName || "Project"}</Link>
        <span>/</span>
        <span>Graph</span>
      </nav>

      <header className="page-header row">
        <div>
          <h1>Co-appearance graph</h1>
          <p className="lede">
            Nodes connect when they share a chapter.
          </p>
        </div>
        <Link className="btn ghost" to={`/project/${projectId}`}>
          Back to planning
        </Link>
      </header>

      {graph.nodes.length === 0 ? (
        <p className="muted">
          Tag objects on chapters first, then return here to see connections.
        </p>
      ) : (
        <div className="graph-layout">
          <svg
            className="coappear-svg"
            viewBox={`0 0 ${layout.size} ${layout.size}`}
            width="100%"
            role="img"
            aria-label="Co-appearance graph"
          >
            {graph.edges.map((edge) => {
              const a = layout.positions.get(nodeKey(edge.a_kind, edge.a_id));
              const b = layout.positions.get(nodeKey(edge.b_kind, edge.b_id));
              if (!a || !b) return null;
              const thickness = 1.5 + (edge.weight / maxWeight) * 8;
              const active =
                hoverEdge &&
                hoverEdge.a_id === edge.a_id &&
                hoverEdge.b_id === edge.b_id &&
                hoverEdge.a_kind === edge.a_kind &&
                hoverEdge.b_kind === edge.b_kind;
              return (
                <line
                  key={`${edge.a_kind}-${edge.a_id}-${edge.b_kind}-${edge.b_id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={active ? "#2f5d50" : "#a89f90"}
                  strokeWidth={thickness}
                  strokeOpacity={active ? 0.95 : 0.55}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoverEdge(edge)}
                  onMouseLeave={() => setHoverEdge(null)}
                >
                  <title>
                    {edge.chapters
                      .map((c) => `Ch. ${c.order}: ${c.title}`)
                      .join("\n")}
                  </title>
                </line>
              );
            })}
            {graph.nodes.map((node) => {
              const p = layout.positions.get(nodeKey(node.kind, node.id));
              if (!p) return null;
              return (
                <g
                  key={nodeKey(node.kind, node.id)}
                  style={{ cursor: "pointer" }}
                  onClick={() =>
                    navigate(
                      `/project/${projectId}/wiki/${node.kind}/${node.id}`,
                    )
                  }
                >
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={18}
                    fill={KIND_COLOR[node.kind]}
                    stroke="#f3f1eb"
                    strokeWidth={2}
                  />
                  <text
                    x={p.x}
                    y={p.y + 32}
                    textAnchor="middle"
                    className="graph-node-label"
                  >
                    {node.name.length > 16
                      ? node.name.slice(0, 15) + "…"
                      : node.name}
                  </text>
                </g>
              );
            })}
          </svg>

          <aside className="graph-legend panel">
            <strong>Legend</strong>
            <ul className="kind-legend">
              {(Object.keys(KIND_COLOR) as WikiKind[]).map((k) => (
                <li key={k}>
                  <span
                    className="swatch"
                    style={{ background: KIND_COLOR[k] }}
                  />
                  {kindLabel(k)}
                </li>
              ))}
            </ul>
            {hoverEdge ? (
              <div className="edge-detail">
                <p>
                  Shared in <strong>{hoverEdge.weight}</strong> chapter
                  {hoverEdge.weight === 1 ? "" : "s"}:
                </p>
                <ul>
                  {hoverEdge.chapters.map((c) => (
                    <li key={c.id}>
                      <Link to={`/project/${projectId}/chapter/${c.id}`}>
                        Ch. {c.order}: {c.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="muted small">Hover a connection to list chapters.</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
