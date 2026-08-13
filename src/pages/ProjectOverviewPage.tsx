import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { BackupPanel } from "../components/BackupPanel";
import { PageEstimate } from "../components/PageEstimate";
import type { ProjectOutletContext } from "../components/ProjectLayout";
import { WikiImage } from "../components/WikiImage";
import { isChapterNumbered } from "../chapterNumbering";
import { countWordsInMarkdown } from "../markdown";
import type { Project } from "../types";


export function ProjectOverviewPage() {
  const { projectId = "" } = useParams();
  const { refreshExplorer } = useOutletContext<ProjectOutletContext>();
  const [project, setProject] = useState<Project | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [uploading, setUploading] = useState<"front" | "back" | null>(null);
  const [wordCount, setWordCount] = useState<number | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const d = await api.getProject(projectId);
      setProject(d.project);
      setTitle(d.project.name);
      setError(null);
      void refreshExplorer();

      setStatsLoading(true);
      try {
        const bodies = await Promise.all(
          d.project.chapters.map((ch) => api.getChapter(projectId, ch.id)),
        );
        setWordCount(
          bodies.reduce((sum, ch) => sum + countWordsInMarkdown(ch.markdown), 0),
        );
      } catch {
        setWordCount(null);
      } finally {
        setStatsLoading(false);
      }
    } catch (e) {
      setError(String(e));
    }
  }, [projectId, refreshExplorer]);

  useEffect(() => {
    refresh().catch(console.error);
  }, [refresh]);

  async function saveTitle() {
    if (!project || !title.trim() || title.trim() === project.name) return;
    setSavingTitle(true);
    try {
      const updated = await api.renameProject(projectId, title.trim());
      setProject(updated);
      setTitle(updated.name);
      void refreshExplorer();
    } catch (e) {
      setError(String(e));
    } finally {
      setSavingTitle(false);
    }
  }

  async function pickCover(side: "front" | "back") {
    const selected = await open({
      multiple: false,
      filters: [
        { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] },
      ],
      title: side === "front" ? "Choose front cover" : "Choose back cover",
    });
    if (typeof selected !== "string") return;
    setUploading(side);
    setError(null);
    try {
      const updated = await api.setProjectCover(projectId, side, selected);
      setProject(updated);
    } catch (e) {
      setError(String(e));
    } finally {
      setUploading(null);
    }
  }

  async function clearCover(side: "front" | "back") {
    setUploading(side);
    try {
      const updated = await api.setProjectCover(projectId, side, null);
      setProject(updated);
    } catch (e) {
      setError(String(e));
    } finally {
      setUploading(null);
    }
  }

  if (!project && !error) {
    return <p className="page muted">Loading…</p>;
  }
  if (!project) {
    return <p className="page error">{error}</p>;
  }

  const titleDirty = title.trim() !== project.name;
  const chapterCount = project.chapters.length;
  const numberedCount = project.chapters.filter(isChapterNumbered).length;

  return (
    <div className="page project-overview">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <span>{project.name}</span>
      </nav>

      <header className="overview-hero">
        <input
          className="overview-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => void saveTitle()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
            }
          }}
          aria-label="Novel title"
        />
        {titleDirty && (
          <span className="unsaved small">
            {savingTitle ? "Saving…" : "Unsaved changes"}
          </span>
        )}
        <ul className="overview-stats" aria-label="Novel stats">
          <li>
            <strong>{chapterCount}</strong>
            <span>
              {chapterCount === 1 ? "chapter" : "chapters"}
              {numberedCount !== chapterCount
                ? ` (${numberedCount} numbered)`
                : ""}
            </span>
          </li>
          <li>
            <strong>
              {statsLoading
                ? "…"
                : wordCount != null
                  ? wordCount.toLocaleString()
                  : "—"}
            </strong>
            <span>words</span>
          </li>
          <li className="overview-stat-pages">
            <PageEstimate
              wordCount={statsLoading ? null : wordCount}
            />
          </li>
        </ul>
      </header>

      {error && <p className="error">{error}</p>}

      <section className="overview-covers" aria-label="Cover images">
        <div className="overview-cover-slot">
          <div className="overview-cover-frame">
            {project.cover_front ? (
              <WikiImage
                projectId={projectId}
                filename={project.cover_front}
                className="overview-cover-img"
                alt="Front cover"
              />
            ) : (
              <div className="overview-cover-empty">
                <span>Front cover</span>
              </div>
            )}
          </div>
          <div className="overview-cover-actions">
            <button
              type="button"
              className="btn small"
              disabled={uploading !== null}
              onClick={() => void pickCover("front")}
            >
              {uploading === "front" ? "Uploading…" : "Upload front"}
            </button>
            {project.cover_front && (
              <button
                type="button"
                className="btn ghost small danger"
                disabled={uploading !== null}
                onClick={() => void clearCover("front")}
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="overview-cover-slot">
          <div className="overview-cover-frame">
            {project.cover_back ? (
              <WikiImage
                projectId={projectId}
                filename={project.cover_back}
                className="overview-cover-img"
                alt="Back cover"
              />
            ) : (
              <div className="overview-cover-empty">
                <span>Back cover</span>
              </div>
            )}
          </div>
          <div className="overview-cover-actions">
            <button
              type="button"
              className="btn small"
              disabled={uploading !== null}
              onClick={() => void pickCover("back")}
            >
              {uploading === "back" ? "Uploading…" : "Upload back"}
            </button>
            {project.cover_back && (
              <button
                type="button"
                className="btn ghost small danger"
                disabled={uploading !== null}
                onClick={() => void clearCover("back")}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </section>

      <BackupPanel project={project} onUpdated={() => void refresh()} />
    </div>
  );
}
