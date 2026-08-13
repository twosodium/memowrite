interface PageDimensions {
  widthIn: number;
  heightIn: number;
  marginIn: number;
  fontSizePt: number;
  lineHeight: number;
}

export interface PagePreset {
  id: string;
  label: string;
  spec: PageDimensions;
}

export const PAGE_PRESETS: PagePreset[] = [
  {
    id: "trade-6x9",
    label: 'Trade 6×9"',
    spec: {
      widthIn: 6,
      heightIn: 9,
      marginIn: 0.75,
      fontSizePt: 11,
      lineHeight: 1.4,
    },
  },
  {
    id: "trade-5x8",
    label: 'Digest 5×8"',
    spec: {
      widthIn: 5,
      heightIn: 8,
      marginIn: 0.65,
      fontSizePt: 11,
      lineHeight: 1.35,
    },
  },
  {
    id: "a5",
    label: "A5",
    spec: {
      widthIn: 5.83,
      heightIn: 8.27,
      marginIn: 0.7,
      fontSizePt: 11,
      lineHeight: 1.4,
    },
  },
  {
    id: "letter-ms",
    label: 'Letter MS (dbl)',
    spec: {
      widthIn: 8.5,
      heightIn: 11,
      marginIn: 1,
      fontSizePt: 12,
      lineHeight: 2,
    },
  },
];

const STORAGE_KEY = "memowrite.pagePreset";

export function loadPagePresetId(): string {
  const v = localStorage.getItem(STORAGE_KEY);
  return PAGE_PRESETS.some((p) => p.id === v) ? (v as string) : PAGE_PRESETS[0].id;
}

export function savePagePresetId(id: string) {
  localStorage.setItem(STORAGE_KEY, id);
}

export function getPagePreset(id: string): PagePreset {
  return PAGE_PRESETS.find((p) => p.id === id) ?? PAGE_PRESETS[0];
}

const CHAR_WIDTH_EM = 0.48;
const CHARS_PER_WORD = 5.5;

export function wordsPerPage(spec: PageDimensions): number {
  const usableW = Math.max(0.5, spec.widthIn - 2 * spec.marginIn);
  const usableH = Math.max(0.5, spec.heightIn - 2 * spec.marginIn);
  const emIn = spec.fontSizePt / 72;
  const charsPerLine = Math.max(1, Math.floor(usableW / (emIn * CHAR_WIDTH_EM)));
  const linesPerPage = Math.max(
    1,
    Math.floor(usableH / (emIn * spec.lineHeight)),
  );
  return Math.max(1, Math.round((charsPerLine * linesPerPage) / CHARS_PER_WORD));
}

/** Estimated pages from word count. */
export function estimatePages(
  wordCount: number,
  spec: PageDimensions = PAGE_PRESETS[0].spec,
): number {
  if (wordCount <= 0) return 0;
  const wpp = wordsPerPage(spec);
  return Math.max(1, Math.ceil(wordCount / wpp));
}
