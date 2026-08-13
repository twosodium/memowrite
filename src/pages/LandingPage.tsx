import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import type { ProjectSummary } from "../types";

export function LandingPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [name, setName] = useState("");
  const [libraryPath, setLibraryPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const [list, path] = await Promise.all([
        api.listProjects(),
        api.libraryPath(),
      ]);
      setProjects(list);
      setLibraryPath(path);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Choose a folder for this project",
      });
      if (typeof selected !== "string") {
        return;
      }
      await api.createProject(name.trim(), selected);
      setName("");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onOpenProject() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Open a memowrite project",
      });
      if (typeof selected !== "string") {
        return;
      }
      await api.openProject(selected);
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string, projectName: string, projectPath: string) {
    if (
      !confirm(
        `Delete project “${projectName}”?\n\nThis removes the folder and all its files:\n${projectPath || "(path unknown)"}`,
      )
    ) {
      return;
    }
    await api.deleteProject(id);
    await refresh();
  }

  return (
    <div className="page landing">
      <header className="page-header">
        <div>
          <p className="brand">memowrite</p>
          <h1>Projects</h1>
          <p className="lede">
            Open an existing project or create a new folder
          </p>
        </div>
      </header>

      <form className="create-row" onSubmit={onCreate}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New novel title…"
          aria-label="New project name"
          disabled={busy}
        />
        <button type="submit" className="btn" disabled={busy || !name.trim()}>
          Create project…
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={onOpenProject}
          disabled={busy}
        >
          Open project…
        </button>
      </form>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading…</p>}

      {!loading && projects.length === 0 && (
        <p className="muted empty">
          No projects yet. Create one or open a folder above.
        </p>
      )}

      <ul className="project-list">
        {projects.map((p) => (
          <li key={p.id}>
            <Link to={`/project/${p.id}`} className="project-card">
              <span className="project-name">{p.name}</span>
              <span className="muted small">
                {p.path ? p.path : "Path unknown"}
              </span>
              <span className="muted small">
                Updated {new Date(p.updated_at).toLocaleString()}
              </span>
            </Link>
            <button
              type="button"
              className="btn ghost small danger"
              onClick={() => onDelete(p.id, p.name, p.path)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>

      {libraryPath && (
        <p className="muted small library-path">
          Library index: {libraryPath}
        </p>
      )}
    </div>
  );
}
