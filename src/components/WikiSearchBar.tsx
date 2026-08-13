import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeCategoryPath, type WikiEntry } from "../types";

const FILTER_STORAGE_KEY = "memowrite.wikiCategoryFilter";

export function loadWikiCategoryFilter(): string[] {
  try {
    const raw = localStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string")
      .map(normalizeCategoryPath)
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function saveWikiCategoryFilter(names: string[]) {
  localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(names));
}

/** Empty selected = all categories. Otherwise entry must match any selected. */
export function entryMatchesCategoryFilter(
  e: WikiEntry,
  selected: string[],
): boolean {
  if (selected.length === 0) return true;
  const set = new Set(selected.map((s) => s.toLowerCase()));
  if (set.has(normalizeCategoryPath(e.name).toLowerCase())) return true;
  return (e.categories || []).some((c) =>
    set.has(normalizeCategoryPath(c).toLowerCase()),
  );
}

interface Props {
  query: string;
  onQueryChange: (query: string) => void;
  /** All category names available to filter by. */
  categoryOptions: string[];
  selectedCategories: string[];
  onSelectedCategoriesChange: (names: string[]) => void;
  placeholder?: string;
  compact?: boolean;
}

/** Search field + multi-select category filter dropdown. */
export function WikiSearchBar({
  query,
  onQueryChange,
  categoryOptions,
  selectedCategories,
  onSelectedCategoriesChange,
  placeholder = "Search…",
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const options = useMemo(
    () =>
      [...categoryOptions]
        .map(normalizeCategoryPath)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    [categoryOptions],
  );

  const selectedSet = useMemo(
    () => new Set(selectedCategories.map((s) => s.toLowerCase())),
    [selectedCategories],
  );

  const allSelected = selectedCategories.length === 0;

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggleAll() {
    onSelectedCategoriesChange([]);
  }

  function toggleOne(name: string) {
    const key = name.toLowerCase();
    if (selectedSet.has(key)) {
      onSelectedCategoriesChange(
        selectedCategories.filter((s) => s.toLowerCase() !== key),
      );
    } else {
      onSelectedCategoriesChange([...selectedCategories, name]);
    }
  }

  const summary = allSelected
    ? "All categories"
    : selectedCategories.length === 1
      ? selectedCategories[0]
      : `${selectedCategories.length} categories`;

  return (
    <div
      className={`wiki-search-bar ${compact ? "compact" : ""}`}
      ref={rootRef}
    >
      <div className="wiki-category-filter">
        <button
          type="button"
          className="wiki-category-filter-btn"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="wiki-category-filter-label">{summary}</span>
          <span className="wiki-category-filter-chev" aria-hidden>
            {open ? "▴" : "▾"}
          </span>
        </button>
        {open && (
          <div className="wiki-category-filter-menu" role="listbox">
            <label className="wiki-category-filter-option">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
              />
              <span>All categories</span>
            </label>
            {options.length === 0 ? (
              <p className="muted small wiki-category-filter-empty">
                No categories yet.
              </p>
            ) : (
              options.map((name) => (
                <label key={name} className="wiki-category-filter-option">
                  <input
                    type="checkbox"
                    checked={selectedSet.has(name.toLowerCase())}
                    onChange={() => toggleOne(name)}
                  />
                  <span>{name}</span>
                </label>
              ))
            )}
          </div>
        )}
      </div>
      <label className="wiki-search-field">
        {!compact && <span className="muted small">Search</span>}
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          aria-label="Search"
        />
      </label>
    </div>
  );
}
