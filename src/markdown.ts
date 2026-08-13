import { marked } from "marked";
import DOMPurify from "dompurify";
import { chapterDisplayNumbers } from "./chapterNumbering";
import type { WikiKind } from "./types";
import { WIKI_KINDS } from "./types";

marked.setOptions({ gfm: true, breaks: true });

// Disable indented code; keep fenced ``` only.
marked.use({
  tokenizer: {
    code() {
      return undefined;
    },
  },
});

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function noteMarker(id: string): string {
  return `[note-${id}]`;
}

/** Note ids referenced in markdown. */
export function extractNoteIds(md: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const m of md.matchAll(/\[note-([a-zA-Z0-9]+)\]/g)) {
    const id = m[1];
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function removeNoteMarker(md: string, noteId: string): string {
  return md.split(`[note-${noteId}]`).join("");
}

interface WikiLinkEntry {
  kind: WikiKind;
  id: string;
  name: string;
  aliases?: string[];
}

interface ChapterLinkEntry {
  id: string;
  title: string;
  order: number;
  numbered?: boolean;
}

interface RenderMarkdownOpts {
  showNotes?: boolean;
  projectId?: string;
  wikiEntries?: WikiLinkEntry[];
  chapters?: ChapterLinkEntry[];
  citeIdPrefix?: string;
}

function parseWikiKind(raw: string): WikiKind | null {
  const key = raw.trim().toLowerCase();
  return (WIKI_KINDS as string[]).includes(key) ? (key as WikiKind) : null;
}

function isChapterPrefix(raw: string): boolean {
  const key = raw.trim().toLowerCase();
  return key === "chapter" || key === "chapters" || key === "ch";
}

/** Strip optional chapter:/ch: prefix; return the lookup key. */
function chapterLinkKey(target: string): string {
  let name = target.trim();
  const colon = name.indexOf(":");
  if (colon > 0 && isChapterPrefix(name.slice(0, colon))) {
    name = name.slice(colon + 1).trim();
  }
  return name;
}

function resolveWikiLink(
  target: string,
  entries: WikiLinkEntry[],
): WikiLinkEntry | null {
  let kindFilter: WikiKind | null = null;
  let name = target.trim();
  const colon = name.indexOf(":");
  if (colon > 0) {
    const maybeKind = parseWikiKind(name.slice(0, colon));
    if (maybeKind) {
      kindFilter = maybeKind;
      name = name.slice(colon + 1).trim();
    }
  }
  if (!name) return null;
  const needle = name.toLowerCase();
  const pool = kindFilter
    ? entries.filter((e) => e.kind === kindFilter)
    : entries;
  return (
    pool.find((e) => e.name.toLowerCase() === needle) ||
    pool.find((e) =>
      (e.aliases || []).some((a) => a.trim().toLowerCase() === needle),
    ) ||
    null
  );
}

/**
 * Numbered chapters: [[chapter:1]] matches display number.
 * Named/unnumbered: [[chapter:prologue]] matches title.
 */
function resolveChapterLink(
  target: string,
  chapters: ChapterLinkEntry[],
  numbers: Map<string, number | null>,
  byNumber: boolean,
): ChapterLinkEntry | null {
  const key = chapterLinkKey(target);
  if (!key) return null;

  if (byNumber && /^\d+$/.test(key)) {
    const num = Number.parseInt(key, 10);
    return chapters.find((c) => numbers.get(c.id) === num) || null;
  }

  if (/^\d+$/.test(key)) return null;

  const needle = key.toLowerCase();
  return chapters.find((c) => c.title.trim().toLowerCase() === needle) || null;
}

function linkDisplay(target: string, label?: string): string {
  return (label || target.replace(/^[^:]+:/, "")).trim();
}

function chapterLinkDisplay(
  target: string,
  ch: ChapterLinkEntry,
  label: string | undefined,
  displayNum: number | null | undefined,
): string {
  if (label?.trim()) return label.trim();
  const key = chapterLinkKey(target);
  if (/^\d+$/.test(key) && displayNum != null) {
    return `Ch. ${displayNum}`;
  }
  return ch.title;
}

function preprocessMarkdown(md: string, opts: RenderMarkdownOpts): string {
  let out = md;
  const showNotes = opts.showNotes !== false;

  out = out.replace(
    /:::align-(left|center|right|justify)\s*\n([\s\S]*?)\n:::/g,
    (_m, align, body) =>
      `<div class="md-align md-align-${align}">\n\n${body}\n\n</div>`,
  );
  out = out.replace(
    /:::header\s*\n([\s\S]*?)\n:::/g,
    (_m, body) => `<header class="md-header">\n\n${body}\n\n</header>`,
  );
  out = out.replace(
    /:::footer\s*\n([\s\S]*?)\n:::/g,
    (_m, body) => `<footer class="md-footer">\n\n${body}\n\n</footer>`,
  );

  // Legacy [[theme:…]] → plain text
  out = out.replace(/\[\[theme:[^\]|]+\|([^\]]+)\]\]/g, (_m, text) =>
    escapeHtml(text),
  );

  out = out.replace(/\[note-([a-zA-Z0-9]+)\]/g, (_m, id) => {
    if (!showNotes) return "";
    return `<sup class="md-note-ref" data-note-id="${escapeHtml(id)}" title="Note">◊</sup>`;
  });

  // Legacy [[note:…]] inline
  out = out.replace(/\[\[note:([^\]]+)\]\]/g, (_m, text) => {
    if (!showNotes) return "";
    return `<span class="md-note-legacy" title="Legacy note">${escapeHtml(text.trim())}</span>`;
  });

  if (opts.wikiEntries || opts.chapters) {
    const chapterNumbers = opts.chapters
      ? chapterDisplayNumbers(opts.chapters)
      : new Map<string, number | null>();
    out = out.replace(
      /\[\[(?!note:|cite:|theme:)([^\]|#]+?)(?:\|([^\]]+))?\]\]/g,
      (_m, target: string, label?: string) => {
        const display = linkDisplay(target, label);
        const colon = target.indexOf(":");
        const wantsChapter =
          colon > 0 && isChapterPrefix(target.slice(0, colon));

        if (wantsChapter && opts.chapters && opts.projectId) {
          const ch = resolveChapterLink(
            target,
            opts.chapters,
            chapterNumbers,
            true,
          );
          if (ch) {
            const href = `/project/${opts.projectId}/chapter/${ch.id}`;
            const text = chapterLinkDisplay(
              target,
              ch,
              label,
              chapterNumbers.get(ch.id),
            );
            return `<a class="wiki-link" href="${escapeHtml(href)}" data-chapter-id="${escapeHtml(ch.id)}">${escapeHtml(text)}</a>`;
          }
          return `<span class="wiki-link missing" title="No chapter matched">${escapeHtml(display || target.trim())}</span>`;
        }

        if (opts.wikiEntries) {
          const hit = resolveWikiLink(target, opts.wikiEntries);
          if (hit && opts.projectId) {
            const href = `/project/${opts.projectId}/wiki/${hit.kind}/${hit.id}`;
            return `<a class="wiki-link" href="${escapeHtml(href)}" data-wiki-kind="${escapeHtml(hit.kind)}" data-wiki-id="${escapeHtml(hit.id)}">${escapeHtml(display || hit.name)}</a>`;
          }
        }

        if (opts.chapters && opts.projectId) {
          const ch = resolveChapterLink(
            target,
            opts.chapters,
            chapterNumbers,
            false,
          );
          if (ch) {
            const href = `/project/${opts.projectId}/chapter/${ch.id}`;
            const text = chapterLinkDisplay(target, ch, label, null);
            return `<a class="wiki-link" href="${escapeHtml(href)}" data-chapter-id="${escapeHtml(ch.id)}">${escapeHtml(text)}</a>`;
          }
        }

        return `<span class="wiki-link missing" title="No match">${escapeHtml(display || target.trim())}</span>`;
      },
    );
  }

  return out;
}

interface CiteFootnote {
  n: number;
  text: string;
  id: string;
  refId: string;
}

/** Number [[cite:]] markers; reuse identical sources. */
function numberCitations(
  md: string,
  idPrefix = "",
): {
  markdown: string;
  footnotes: CiteFootnote[];
} {
  const footnotes: CiteFootnote[] = [];
  const byText = new Map<string, number>();
  const prefix = idPrefix ? `${idPrefix}-` : "";

  const markdown = md.replace(/\[\[cite:([^\]]+)\]\]/g, (_m, raw: string) => {
    const text = raw.trim();
    if (!text) return "";
    const key = text.toLowerCase();
    let n = byText.get(key);
    if (n == null) {
      n = footnotes.length + 1;
      byText.set(key, n);
      footnotes.push({
        n,
        text,
        id: `${prefix}cite-${n}`,
        refId: `${prefix}cite-ref-${n}`,
      });
    }
    return `⟦cite:${n}⟧`;
  });

  return { markdown, footnotes };
}

function citationsToHtml(md: string, footnotes: CiteFootnote[]): string {
  let out = md.replace(/⟦cite:(\d+)⟧/g, (_m, num: string) => {
    const n = Number(num);
    const fn = footnotes.find((f) => f.n === n);
    if (!fn) return `[${n}]`;
    return `<sup class="md-cite"><a class="md-cite-ref" href="#${fn.id}" id="${fn.refId}">[${n}]</a></sup>`;
  });
  return out;
}

function footnotesHtml(footnotes: CiteFootnote[]): string {
  if (footnotes.length === 0) return "";
  const items = footnotes
    .map(
      (fn) =>
        `<div class="md-footnote" id="${escapeHtml(fn.id)}"><span class="md-cite-label">[${fn.n}]:</span> ${escapeHtml(fn.text)} <a class="md-cite-back" href="#${escapeHtml(fn.refId)}" title="Back to text">↩</a></div>`,
    )
    .join("");
  return `<footer class="md-footer md-footnotes">${items}</footer>`;
}

export function renderMarkdown(
  md: string,
  opts: RenderMarkdownOpts = { showNotes: true },
): string {
  const { markdown: withCiteMarks, footnotes } = numberCitations(
    md,
    opts.citeIdPrefix,
  );
  const preprocessed = preprocessMarkdown(withCiteMarks, opts);
  const withCiteHtml = citationsToHtml(preprocessed, footnotes);
  let html = marked.parse(withCiteHtml, {
    async: false,
  }) as string;
  html = DOMPurify.sanitize(html, {
    ADD_TAGS: ["mark", "header", "footer", "sup"],
    ADD_ATTR: [
      "class",
      "title",
      "id",
      "href",
      "data-note-id",
      "data-wiki-kind",
      "data-wiki-id",
    ],
  });
  if (footnotes.length > 0) {
    const fn = DOMPurify.sanitize(footnotesHtml(footnotes), {
      ADD_TAGS: ["footer", "div", "span", "a", "sup"],
      ADD_ATTR: ["class", "title", "id", "href"],
    });
    const lastFooter = html.lastIndexOf("</footer>");
    if (lastFooter !== -1) {
      const inner = fn
        .replace(/^<footer[^>]*>/, "")
        .replace(/<\/footer>$/, "");
      html = html.slice(0, lastFooter) + inner + html.slice(lastFooter);
    } else {
      html += fn;
    }
  }
  return html;
}

export function stripLeadingH1(md: string): string {
  let out = md.replace(/^#\s+[^\n]+\n*/, "");
  out = out.replace(
    /^(:::align-(?:left|center|right|justify)[^\n]*\n)#\s+[^\n]+\n*/,
    "$1",
  );
  return out;
}

export function countWordsInMarkdown(md: string): number {
  const text = stripLeadingH1(md)
    .replace(/\[note-[a-zA-Z0-9]+\]/g, "")
    .replace(/\[\[note:[^\]]*\]\]/g, "")
    .replace(/\[\[cite:[^\]]*\]\]/g, "")
    .replace(/\[\[(?!note:|cite:|theme:)[^\]]+\]\]/g, "")
    .replace(/:::[\w-]*\n?/g, "")
    .trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

export function wrapCite(selected: string): string {
  return `[[cite: ${selected}]]`;
}

function wrapAlign(
  selected: string,
  align: "left" | "center" | "right" | "justify",
): string {
  return `:::align-${align}\n${selected}\n:::`;
}

export type TextAlign = "left" | "center" | "right" | "justify";

interface AlignBlockRange {
  align: TextAlign;
  start: number;
  end: number;
  body: string;
  bodyStart: number;
  bodyEnd: number;
}

/** Innermost align fence at selection. */
export function findAlignBlockAt(
  md: string,
  pos: number,
  endPos = pos,
): AlignBlockRange | null {
  const re = /:::align-(left|center|right|justify)[^\n]*\n([\s\S]*?)\n:::/g;
  let found: AlignBlockRange | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (pos < end && endPos > start) {
      const openLineEnd = md.indexOf("\n", start) + 1;
      const body = m[2];
      const bodyStart = openLineEnd;
      const bodyEnd = bodyStart + body.length;
      found = {
        align: m[1] as TextAlign,
        start,
        end,
        body,
        bodyStart,
        bodyEnd,
      };
    }
  }
  return found;
}

/** Apply text-align fence; null if no-op. */
export function applyTextAlign(
  md: string,
  start: number,
  end: number,
  align: TextAlign,
): { next: string; selectStart: number; selectEnd: number } | null {
  if (start === end) return null;

  const block = findAlignBlockAt(md, start, end);

  if (align === "left") {
    if (!block || block.align === "left") return null;
    const next = md.slice(0, block.start) + block.body + md.slice(block.end);
    return {
      next,
      selectStart: block.start,
      selectEnd: block.start + block.body.length,
    };
  }

  if (block) {
    if (block.align === align) return null;
    const replacement = `:::align-${align}\n${block.body}\n:::`;
    const next = md.slice(0, block.start) + replacement + md.slice(block.end);
    const openLen = `:::align-${align}\n`.length;
    return {
      next,
      selectStart: block.start + openLen,
      selectEnd: block.start + openLen + block.body.length,
    };
  }

  const selected = md.slice(start, end);
  const replacement = wrapAlign(selected, align);
  const next = md.slice(0, start) + replacement + md.slice(end);
  const openLen = `:::align-${align}\n`.length;
  return {
    next,
    selectStart: start + openLen,
    selectEnd: start + openLen + selected.length,
  };
}

/** Toggle *italics* on selection. */
export function toggleItalics(
  md: string,
  start: number,
  end: number,
): { next: string; selectStart: number; selectEnd: number } {
  const selected = md.slice(start, end);

  const unwrapMarker = (marker: "*" | "_") => {
    if (
      selected.length >= 2 &&
      selected.startsWith(marker) &&
      selected.endsWith(marker) &&
      !selected.startsWith(marker + marker)
    ) {
      const inner = selected.slice(1, -1);
      return {
        next: md.slice(0, start) + inner + md.slice(end),
        selectStart: start,
        selectEnd: start + inner.length,
      };
    }
    return null;
  };

  const unwrapped = unwrapMarker("*") || unwrapMarker("_");
  if (unwrapped) return unwrapped;

  if (start > 0 && end < md.length) {
    const before = md[start - 1];
    const after = md[end];
    const before2 = start > 1 ? md[start - 2] : "";
    const after2 = end + 1 < md.length ? md[end + 1] : "";
    if (
      (before === "*" && after === "*" && before2 !== "*" && after2 !== "*") ||
      (before === "_" && after === "_" && before2 !== "_" && after2 !== "_")
    ) {
      return {
        next: md.slice(0, start - 1) + selected + md.slice(end + 1),
        selectStart: start - 1,
        selectEnd: start - 1 + selected.length,
      };
    }
  }

  const wrapped = `*${selected}*`;
  return {
    next: md.slice(0, start) + wrapped + md.slice(end),
    selectStart: start + 1,
    selectEnd: start + 1 + selected.length,
  };
}
