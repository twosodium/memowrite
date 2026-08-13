import type { ChapterMeta } from "./types";

/** Missing numbered defaults to true. */
export function isChapterNumbered(ch: Pick<ChapterMeta, "numbered">): boolean {
  return ch.numbered !== false;
}

/** Display numbers; null if unnumbered. */
export function chapterDisplayNumbers(
  chapters: Pick<ChapterMeta, "id" | "order" | "numbered">[],
): Map<string, number | null> {
  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  const map = new Map<string, number | null>();
  let n = 0;
  for (const ch of sorted) {
    if (isChapterNumbered(ch)) {
      n += 1;
      map.set(ch.id, n);
    } else {
      map.set(ch.id, null);
    }
  }
  return map;
}

/** "Ch. N: Title" or bare title. */
export function chapterLabel(
  ch: ChapterMeta,
  numbers?: Map<string, number | null>,
): string {
  if (numbers) {
    const num = numbers.get(ch.id);
    return num != null ? `Ch. ${num}: ${ch.title}` : ch.title;
  }
  if (!isChapterNumbered(ch)) return ch.title;
  return `Ch. ${ch.order}: ${ch.title}`;
}
