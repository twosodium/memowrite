import type { MouseEvent } from "react";

/** Smooth-scroll #cite-N links in preview. */
export function handleCiteLinkClick(e: MouseEvent) {
  const target = e.target as HTMLElement | null;
  const anchor = target?.closest?.("a.md-cite-ref, a.md-cite-back") as
    | HTMLAnchorElement
    | null;
  if (!anchor) return;
  const href = anchor.getAttribute("href");
  if (!href || !href.startsWith("#")) return;
  const id = href.slice(1);
  if (!id) return;
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  el.classList.add("md-footnote-flash");
  window.setTimeout(() => el.classList.remove("md-footnote-flash"), 1200);
}
