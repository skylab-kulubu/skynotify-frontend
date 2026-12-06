/**
 * The view of a management list — which records and which page — kept in the
 * page's address (`?lifecycle=inactive&page=2`), so a refresh, the back button
 * or a shared link shows the same rows.
 *
 * Records are archived, never deleted (ADR-0042). skynotify-backend's management
 * lists take `lifecycle=current|inactive|all` (default `current`) and page with
 * `_start`/`_end`, for Mail templates and mailing lists alike. A search
 * (`?q=`) narrows them by name: the API's `q` (skynotify-backend
 * GetTemplates, GetLists; at most 200 characters).
 */

export type Lifecycle = "current" | "inactive" | "all";

/** The Aktif · Arşivli · Tümü filter, in the order it is shown. */
export const LIFECYCLE_FILTERS: ReadonlyArray<{ value: Lifecycle; label: string }> = [
  { value: "current", label: "Aktif" },
  { value: "inactive", label: "Arşivli" },
  { value: "all", label: "Tümü" },
];

/** `q` is the search, left out while there is none. */
export type ListView = Readonly<{ lifecycle: Lifecycle; page: number; q?: string }>;

const DEFAULT_VIEW: ListView = { lifecycle: "current", page: 1 };

/** One of a filter's values from the address's `key`; `fallback` for anything else. */
export function readOption<T extends string>(
  params: URLSearchParams,
  key: string,
  options: ReadonlyArray<{ value: T }>,
  fallback: T,
): T {
  const raw = params.get(key);
  return options.find((option) => option.value === raw)?.value ?? fallback;
}

/** The longest search the API takes, in characters (skynotify-backend maxSearch). */
export const MAX_LIST_SEARCH = 200;

/** The address's search (`q`), trimmed and cut to what the API takes; "" for none. */
export function readSearch(params: URLSearchParams): string {
  return Array.from(params.get("q")?.trim() ?? "").slice(0, MAX_LIST_SEARCH).join("");
}

/** The address's positive whole page number; 1 for anything else. */
export function readPage(params: URLSearchParams): number {
  const raw = params.get("page");
  return raw !== null && /^\d+$/.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
}

/**
 * `pathname` with a view's parts as its query, each given as
 * `[value, default]` and left out while it is its default.
 */
export function viewHref(
  pathname: string,
  parts: Readonly<Record<string, readonly [value: string | number, fallback: string | number]>>,
): string {
  const params = new URLSearchParams();
  for (const [key, [value, fallback]] of Object.entries(parts)) {
    if (value !== fallback) params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

/** The view an address asks for; anything it does not recognise falls back to the default. */
export function readListView(params: URLSearchParams): ListView {
  const view = { lifecycle: readOption(params, "lifecycle", LIFECYCLE_FILTERS, DEFAULT_VIEW.lifecycle), page: readPage(params) };
  const q = readSearch(params);
  return q ? { ...view, q } : view;
}

/** The address of `view` on `pathname`, leaving the defaults out. */
export function listViewHref(pathname: string, view: ListView): string {
  return viewHref(pathname, {
    lifecycle: [view.lifecycle, DEFAULT_VIEW.lifecycle],
    q: [view.q?.trim() ?? "", ""],
    page: [view.page, DEFAULT_VIEW.page],
  });
}

/** The slice of the whole list a page covers, as `_start` (inclusive) and `_end` (exclusive). */
export function pageRange(page: number, pageSize: number): { _start: number; _end: number } {
  return { _start: (page - 1) * pageSize, _end: page * pageSize };
}

/** The API query for a view: its lifecycle filter, its search if any, and its page's slice. */
export function listViewQuery(
  view: ListView,
  pageSize: number,
): { lifecycle: Lifecycle; q?: string; _start: number; _end: number } {
  const q = view.q?.trim();
  return { lifecycle: view.lifecycle, ...(q ? { q } : {}), ...pageRange(view.page, pageSize) };
}

/** How many pages `total` rows fill; an empty list still has its one page. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * How many pages to offer. Without the API's total (X-Total-Count did not
 * reach the browser) a full page may have another after it.
 */
export function knownPageCount(
  loaded: { total: number | null; rows: number },
  page: number,
  pageSize: number,
): number {
  if (loaded.total !== null) return pageCount(loaded.total, pageSize);
  return loaded.rows >= pageSize ? page + 1 : page;
}

/**
 * Where a page past the end — its last row archived, or a stale link — moves
 * to: the last page there is. Null while it exists or the count is unknown.
 */
export function pageToMoveTo(page: number, lastPage: number | null): number | null {
  return lastPage !== null && page > lastPage ? lastPage : null;
}
