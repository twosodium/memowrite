import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import {
  countWordsInMarkdown,
  renderMarkdown,
  stripLeadingH1,
} from "../markdown";
import { chapterDisplayNumbers } from "../chapterNumbering";
import { handleCiteLinkClick } from "../citeLinks";
import { PageEstimate } from "../components/PageEstimate";
import { type ChapterContent, type ChapterNote } from "../types";

interface ChapterBundle {
  content: ChapterContent;
  notes: ChapterNote[];
}

function renderChapterBody(
  chapterId: string,
  markdown: string,
  notes: ChapterNote[],
  showNotes: boolean,
): { html: string; footnotes: { n: number; id: string; body: string }[] } {
  const body = stripLeadingH1(markdown);
  const mdOpts = {
    showNotes: false as const,
    citeIdPrefix: chapterId,
  };
  if (!showNotes) {
    return {
      html: renderMarkdown(body, mdOpts),
      footnotes: [],
    };
  }

  const byId = new Map(notes.map((n) => [n.id, n.body]));
  const footnotes: { n: number; id: string; body: string }[] = [];
  const seen = new Map<string, number>();

  const withMarkers = body.replace(
    /\[note-([a-zA-Z0-9]+)\]/g,
    (_m, id: string) => {
      let n = seen.get(id);
      if (n == null) {
        n = footnotes.length + 1;
        seen.set(id, n);
        footnotes.push({
          n,
          id: `fn-${chapterId}-${n}`,
          body: (byId.get(id) || "").trim() || "(empty note)",
        });
      }
      const fnId = `fn-${chapterId}-${n}`;
      return `⟦fn:${fnId}:${n}⟧`;
    },
  );

  const cleaned = withMarkers.replace(/\[\[note:[^\]]*\]\]/g, "");
  let html = renderMarkdown(cleaned, mdOpts);
  html = html.replace(
    /⟦fn:([^:]+):(\d+)⟧/g,
    (_m, fnId: string, n: string) =>
      `<sup class="novel-fn-ref"><a href="#${fnId}">${n}</a></sup>`,
  );

  return { html, footnotes };
}

export function NovelPreviewPage() {
  const { projectId = "" } = useParams();
  const [projectName, setProjectName] = useState("");
  const [chapters, setChapters] = useState<ChapterBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await api.getProject(projectId);
      setProjectName(detail.project.name);
      const ordered = [...detail.project.chapters].sort(
        (a, b) => a.order - b.order,
      );
      const bundles = await Promise.all(
        ordered.map(async (meta) => {
          const [content, notes] = await Promise.all([
            api.getChapter(projectId, meta.id),
            api.listChapterNotes(projectId, meta.id),
          ]);
          return { content, notes };
        }),
      );
      setChapters(bundles);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  const chapterNumbers = useMemo(
    () =>
      chapterDisplayNumbers(chapters.map((c) => c.content.meta)),
    [chapters],
  );

  const rendered = useMemo(
    () =>
      chapters.map(({ content, notes }) => {
        const { html, footnotes } = renderChapterBody(
          content.meta.id,
          content.markdown,
          notes,
          showNotes,
        );
        return {
          meta: content.meta,
          html,
          footnotes,
          displayNum: chapterNumbers.get(content.meta.id) ?? null,
        };
      }),
    [chapters, showNotes, chapterNumbers],
  );

  const totalWords = useMemo(
    () =>
      chapters.reduce(
        (sum, { content }) => sum + countWordsInMarkdown(content.markdown),
        0,
      ),
    [chapters],
  );

  return (
    <div className="page novel-preview-page">
      <nav className="crumbs">
        <Link to="/">Projects</Link>
        <span>/</span>
        <Link to={`/project/${projectId}/chapters`}>
          {projectName || "Project"}
        </Link>
        <span>/</span>
        <span>Manuscript</span>
      </nav>

      <header className="page-header novel-preview-header">
        <div>
          <h1>{projectName || "Manuscript"}</h1>
          <p className="lede">
            {chapters.length > 0
              ? `${chapters.length} chapter${chapters.length === 1 ? "" : "s"}, ~${totalWords.toLocaleString()} words`
              : ""}
          </p>
          {chapters.length > 0 && (
            <PageEstimate wordCount={totalWords} compact className="page-estimate inline" />
          )}
        </div>
        <div className="novel-preview-controls">
          <label className="toggle">
            <input
              type="checkbox"
              checked={showNotes}
              onChange={(e) => setShowNotes(e.target.checked)}
            />
            Show notes
          </label>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void load()}
            disabled={loading}
          >
            Refresh
          </button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading manuscript…</p>}

      {!loading && chapters.length === 0 && (
        <p className="muted empty">No chapters yet.</p>
      )}

      {!loading && chapters.length > 0 && (
        <>
          <nav className="novel-toc" aria-label="Chapter list">
            <strong>Contents</strong>
            <ol>
              {rendered.map(({ meta, displayNum }) => (
                <li
                  key={meta.id}
                  value={displayNum ?? undefined}
                  className={displayNum == null ? "unnumbered" : undefined}
                >
                  <a href={`#chapter-${meta.id}`}>{meta.title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <article
            className="novel-manuscript md-preview"
            onClick={handleCiteLinkClick}
          >
            {rendered.map(({ meta, html, footnotes, displayNum }) => (
              <section
                key={meta.id}
                id={`chapter-${meta.id}`}
                className="novel-chapter"
              >
                <header className="novel-chapter-head">
                  {displayNum != null && (
                    <p className="novel-chapter-num muted small">
                      Chapter {displayNum}
                    </p>
                  )}
                  <h2>{meta.title}</h2>
                  {meta.summary.trim() && (
                    <p className="novel-chapter-summary">{meta.summary}</p>
                  )}
                  <Link
                    className="novel-chapter-edit muted small"
                    to={`/project/${projectId}/chapter/${meta.id}`}
                  >
                    Edit chapter →
                  </Link>
                </header>
                <div
                  className="novel-chapter-body"
                  dangerouslySetInnerHTML={{ __html: html }}
                />
                {footnotes.length > 0 && (
                  <aside className="novel-chapter-footnotes">
                    <h3>Notes</h3>
                    <ol>
                      {footnotes.map((fn) => (
                        <li key={fn.id} id={fn.id}>
                          {fn.body}
                        </li>
                      ))}
                    </ol>
                  </aside>
                )}
              </section>
            ))}
          </article>
        </>
      )}
    </div>
  );
}
