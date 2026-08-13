import { useCallback, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";

/** Route in-preview wiki links via React Router. */
export function useWikiLinkClicks() {
  const navigate = useNavigate();
  return useCallback(
    (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a.wiki-link") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/project/")) return;
      e.preventDefault();
      navigate(href);
    },
    [navigate],
  );
}
