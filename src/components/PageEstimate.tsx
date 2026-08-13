import { useState } from "react";
import {
  estimatePages,
  getPagePreset,
  loadPagePresetId,
  PAGE_PRESETS,
  savePagePresetId,
  wordsPerPage,
} from "../pageEstimate";

interface Props {
  wordCount: number | null;
  className?: string;
  compact?: boolean;
}

export function PageEstimate({ wordCount, className, compact }: Props) {
  const [presetId, setPresetId] = useState(loadPagePresetId);

  function onPreset(id: string) {
    setPresetId(id);
    savePagePresetId(id);
  }

  const preset = getPagePreset(presetId);
  const pages =
    wordCount != null && wordCount > 0
      ? estimatePages(wordCount, preset.spec)
      : null;
  const wpp = wordsPerPage(preset.spec);

  return (
    <div className={className ?? "page-estimate"}>
      {compact ? (
        <span className="page-estimate-compact">
          {pages != null ? `~${pages.toLocaleString()} pages` : "—"}
        </span>
      ) : (
        <span className="page-estimate-stat">
          <strong>{pages != null ? `~${pages.toLocaleString()}` : "—"}</strong>
          <span>pages</span>
        </span>
      )}
      <label className="page-estimate-preset">
        <select
          value={presetId}
          onChange={(e) => onPreset(e.target.value)}
          title={`≈${wpp} words/page (${preset.spec.widthIn}×${preset.spec.heightIn}", ${preset.spec.fontSizePt}pt)`}
          aria-label="Page size for estimate"
        >
          {PAGE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
