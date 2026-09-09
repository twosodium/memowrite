import { useEffect, useMemo, useRef, useState } from "react";
import {
  chapterDisplayNumbers,
  chapterLabel,
  isChapterNumbered,
} from "../chapterNumbering";
import {
  allWikiEntries,
  kindLabel,
  type ChapterMeta,
  type WikiBundle,
  type WikiEntry,
  type WikiKind,
} from "../types";

type RefKind = "wiki" | "chapter";

interface Props {
  open: boolean;
  wiki: WikiBundle | null;
  chapters: Pick<ChapterMeta, "id" | "title" | "order" | "numbered">[];
  onInsert: (syntax: string) => void;
  onCancel: () => void;
}

/** Strip characters that would break the [[…|label]] syntax. */
function cleanLabel(raw: string): string | undefined {
  const label = raw.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
  return label || undefined;
}

function wikiSyntax(entry: WikiEntry, all: WikiEntry[], label?: string): string {
  const name = entry.name.trim();
  const sameName = all.filter(
    (e) => e.name.trim().toLowerCase() === name.toLowerCase(),
  );
  const target = sameName.length > 1 ? `${entry.kind}:${name}` : name;
  return `[[${target}${label ? `|${label}` : ""}]]`;
}

function chapterSyntax(
  ch: Pick<ChapterMeta, "id" | "title" | "order" | "numbered">,
  numbers: Map<string, number | null>,
  label?: string,
): string {
  const num = numbers.get(ch.id);
  const target =
    num != null && isChapterNumbered(ch)
      ? `chapter:${num}`
      : `chapter:${ch.title.trim()}`;
  return `[[${target}${label ? `|${label}` : ""}]]`;
}

function matchesQuery(haystack: string, query: string): boolean {
  if (!query) return true;
  return haystack.toLowerCase().includes(query.toLowerCase());
}

/** Pick a wiki page or chapter and insert [[…]] / [[chapter:…]] syntax. */
export function InsertReferenceModal({
  open,
  wiki,
  chapters,
  onInsert,
  onCancel,
}: Props) {
  const [step, setStep] = useState<"kind" | "search">("kind");
  const [refKind, setRefKind] = useState<RefKind | null>(null);
  const [query, setQuery] = useState("");
  const [display, setDisplay] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep("kind");
    setRefKind(null);
    setQuery("");
    setDisplay("");
  }, [open]);

  useEffect(() => {
    if (open && step === "search") {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, step]);

  const chapterNumbers = useMemo(
    () => chapterDisplayNumbers(chapters),
    [chapters],
  );

  const wikiEntries = useMemo(
    () => (wiki ? allWikiEntries(wiki) : []),
    [wiki],
  );

  const wikiResults = useMemo(() => {
    const q = query.trim();
    return wikiEntries
      .filter((e) => {
        if (matchesQuery(e.name, q)) return true;
        return (e.aliases || []).some((a) => matchesQuery(a, q));
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
      .slice(0, 40);
  }, [wikiEntries, query]);

  const chapterResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...chapters].sort((a, b) => a.order - b.order);
    if (!q) return sorted;
    return sorted.filter((ch) => {
      const num = chapterNumbers.get(ch.id);
      const label = chapterLabel(ch as ChapterMeta, chapterNumbers);
      if (label.toLowerCase().includes(q)) return true;
      if (ch.title.toLowerCase().includes(q)) return true;
      if (num != null && String(num) === q) return true;
      return false;
    });
  }, [chapters, chapterNumbers, query]);

  if (!open) return null;

  function chooseKind(kind: RefKind) {
    setRefKind(kind);
    setQuery("");
    setDisplay("");
    setStep("search");
  }

  function pickWiki(entry: WikiEntry) {
    onInsert(wikiSyntax(entry, wikiEntries, cleanLabel(display)));
  }

  function pickChapter(
    ch: Pick<ChapterMeta, "id" | "title" | "order" | "numbered">,
  ) {
    onInsert(chapterSyntax(ch, chapterNumbers, cleanLabel(display)));
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="modal insert-ref-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Insert reference"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h3>Insert reference</h3>

        {step === "kind" ? (
          <>
            <p className="muted small">What do you want to link to?</p>
            <div className="insert-ref-kind-row">
              <button
                type="button"
                className="btn"
                onClick={() => chooseKind("wiki")}
              >
                Wiki page
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => chooseKind("chapter")}
              >
                Chapter
              </button>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="insert-ref-search-head">
              <button
                type="button"
                className="btn ghost small"
                onClick={() => {
                  setStep("kind");
                  setRefKind(null);
                  setQuery("");
                  setDisplay("");
                }}
              >
                ← Back
              </button>
              <span className="muted small">
                {refKind === "wiki" ? "Wiki page" : "Chapter"}
              </span>
            </div>
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                refKind === "wiki"
                  ? "Search wiki pages…"
                  : "Search chapters…"
              }
            />
            <input
              value={display}
              onChange={(e) => setDisplay(e.target.value)}
              placeholder="Display text (optional)…"
              aria-label="Display text"
            />
            <p className="muted small">
              Leave blank to show the page title. Otherwise the link shows this
              text instead.
            </p>
            <ul className="insert-ref-results" role="listbox">
              {refKind === "wiki" &&
                (wikiResults.length === 0 ? (
                  <li className="muted small">No matching pages.</li>
                ) : (
                  wikiResults.map((e) => (
                    <li key={`${e.kind}:${e.id}`}>
                      <button
                        type="button"
                        className="insert-ref-result"
                        onClick={() => pickWiki(e)}
                      >
                        <span className="insert-ref-result-name">{e.name}</span>
                        <span className="muted small">
                          {kindLabel(e.kind as WikiKind)}
                          {(e.aliases || []).length > 0
                            ? ` · also ${e.aliases.slice(0, 2).join(", ")}`
                            : ""}
                        </span>
                      </button>
                    </li>
                  ))
                ))}
              {refKind === "chapter" &&
                (chapterResults.length === 0 ? (
                  <li className="muted small">No matching chapters.</li>
                ) : (
                  chapterResults.map((ch) => (
                    <li key={ch.id}>
                      <button
                        type="button"
                        className="insert-ref-result"
                        onClick={() => pickChapter(ch)}
                      >
                        <span className="insert-ref-result-name">
                          {chapterLabel(ch as ChapterMeta, chapterNumbers)}
                        </span>
                        <span className="muted small">
                          {chapterSyntax(ch, chapterNumbers)}
                        </span>
                      </button>
                    </li>
                  ))
                ))}
            </ul>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
