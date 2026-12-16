import { useEffect } from "react";

/** "Page — View" for a page whose tab or view lives in the URL; the page alone otherwise. */
export function pageTitle(page: string | undefined, view?: string): string | undefined {
  if (!page) return undefined;
  return view ? `${page} — ${view}` : page;
}

/** Titles follow loaded data and URL state without remounting private drafts. */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} | SDKDue`;
  }, [title]);
}

/** "Page — View | SDKDue", the default tab or view included, through the one helper. */
export function usePageTitle(page: string | undefined, view?: string) {
  useDocumentTitle(pageTitle(page, view));
}
