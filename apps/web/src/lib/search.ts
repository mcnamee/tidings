/**
 * Search state that lives outside React (TID-080, docs/ux/screens/search.md): the URL shape, the query
 * rules, highlight and snippet splitting, and the recent-searches list.
 *
 * The URL carries `q`, `scope` and `topic` so Back from an article returns to the same results. `q` is
 * personal: it is a request body (POST), never in a query-cache key beyond this page's own memory (there
 * is no persisted cache), and the recent list lives only in `localStorage`, cleared on sign out.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  SEARCH_MIN_CHARS,
  type EntryListView,
  type SearchRequest,
  type SearchResponse,
} from '@tidings/shared';
import { normaliseQuery, searchWords } from '@tidings/shared/search';
import { apiPost } from '../api';

export { normaliseQuery, searchWords };

/** Where a search was opened from: the list's own path, `/all`, `/folders/:id` or `/feeds/:id`. */
export function searchBase(pathname: string): string {
  return pathname.replace(/\/search(\/a\/[^/]+)?$/, '');
}

export const isSearchPath = (pathname: string): boolean => /\/search(\/a\/[^/]+)?$/.test(pathname);

export function viewOfBase(base: string): { view: EntryListView; id: string | null } {
  const folder = /^\/folders\/([^/]+)$/.exec(base);
  if (folder) return { view: 'folder', id: decodeURIComponent(folder[1] as string) };
  const feed = /^\/feeds\/([^/]+)$/.exec(base);
  if (feed) return { view: 'feed', id: decodeURIComponent(feed[1] as string) };
  return { view: 'all', id: null };
}

export interface SearchUrl {
  q: string;
  /** `scope=all`: the search was widened to every article (the topic is dropped). */
  widened: boolean;
  /** `?topic=` as carried from the list; only meaningful on All articles and while not widened. */
  topic: string | null;
}

export function readSearchUrl(params: URLSearchParams): SearchUrl {
  return {
    q: params.get('q') ?? '',
    widened: params.get('scope') === 'all',
    topic: params.get('topic'),
  };
}

/** The search layer's URL for a list (`/folders/12/search?q=...`). */
export function searchPath(
  base: string,
  url: Partial<SearchUrl> & { state?: string | null },
): string {
  const p = new URLSearchParams();
  if (url.q) p.set('q', url.q);
  if (url.widened) p.set('scope', 'all');
  if (url.topic) p.set('topic', url.topic);
  if (url.state) p.set('state', url.state);
  const qs = p.toString();
  return `${base}/search${qs ? `?${qs}` : ''}`;
}

/** The request a search makes for the scope it is in. Widening is `view: 'all'` with no topic. */
export function searchRequest(
  q: string,
  list: { view: EntryListView; id: string | null },
  url: Pick<SearchUrl, 'widened'>,
  topic: string | null,
): SearchRequest {
  if (url.widened || list.view === 'all') {
    return { q, view: 'all', ...(!url.widened && topic ? { topic } : {}) };
  }
  return { q, view: list.view, ...(list.id === null ? {} : { id: list.id }) };
}

/** True when the normalised query is long enough to send (2 code points). */
export function isSearchable(q: string): boolean {
  return [...normaliseQuery(q)].length >= SEARCH_MIN_CHARS;
}

export const SEARCH_KEY = 'search';

/**
 * The results of one query. The key holds the query, so it exists only in memory (nothing persists the
 * cache) and is dropped on sign out. Offline the query pauses and a cached query still shows.
 */
export function useSearchResults(request: SearchRequest, enabled: boolean) {
  return useQuery({
    queryKey: [SEARCH_KEY, request.view, request.id ?? null, request.topic ?? null, request.q],
    queryFn: ({ signal }) => apiPost<SearchResponse>('/api/search', request, { signal }),
    enabled,
    // The old results stay while a new query is typed: no flash, no skeleton, no jump (UX 2.3).
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // No automatic retry: the results region has Try again, and a retry would repeat a search that read rows.
    retry: false,
  });
}

// ── Highlight ────────────────────────────────────────────────

export interface Part {
  text: string;
  match: boolean;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Cuts `text` into plain parts and matched parts for `words`, case and accent insensitive. Nothing here
 * is HTML: the parts are rendered as text and `<mark>` elements by React, so a title containing
 * `<script>` or `&amp;` shows as typed (spec 10.5). Words match at the start of a word of the text
 * (as the prefix rule does), so "ham" marks the start of "Hamilton" and not the middle of "Chamber".
 */
export function splitHighlight(text: string, words: readonly string[]): Part[] {
  const needles = words.map(fold).filter((w) => w.length > 0);
  if (needles.length === 0 || text === '') return [{ text, match: false }];
  // Fold per UTF-16 unit so indexes stay aligned with the original string.
  const units = Array.from(text);
  const folded = units.map((u) => fold(u) || '');
  const flat = folded.join('');
  const start: number[] = []; // flat index -> original unit index
  folded.forEach((f, i) => {
    for (let k = 0; k < f.length; k++) start.push(i);
  });
  const hit = new Array<boolean>(units.length).fill(false);
  for (const w of needles) {
    let from = 0;
    for (;;) {
      const at = flat.indexOf(w, from);
      if (at < 0) break;
      from = at + 1;
      const prev = at === 0 ? '' : (flat[at - 1] as string);
      if (/[\p{L}\p{N}]/u.test(prev)) continue; // inside a word: not a prefix hit
      const first = start[at] as number;
      const last = start[at + w.length - 1] as number;
      for (let i = first; i <= last; i++) hit[i] = true;
    }
  }
  const parts: Part[] = [];
  units.forEach((u, i) => {
    const last = parts[parts.length - 1];
    if (last && last.match === hit[i]) last.text += u;
    else parts.push({ text: u, match: hit[i] as boolean });
  });
  return parts;
}

/** True when any word is highlighted in the first `n` characters of `text`. */
export function matchesWithin(text: string, words: readonly string[], n: number): boolean {
  let seen = 0;
  for (const p of splitHighlight(text, words)) {
    if (p.match && seen < n) return true;
    seen += p.text.length;
    if (seen >= n) return false;
  }
  return false;
}

const SNIPPET_LEAD = 40;
const SNIPPET_MAX = 160;

/**
 * The part of the summary that explains the match (UX: a snippet only when no word is in the first 160
 * characters of the title): about 40 characters before the first match, with an ellipsis where it is cut.
 * Null when the summary has no match.
 */
export function snippetOf(summary: string, words: readonly string[]): string | null {
  const text = summary.replace(/\s+/g, ' ').trim();
  const first = splitHighlight(text, words).find((p) => p.match);
  if (!first) return null;
  const at = text.indexOf(first.text);
  const from = Math.max(0, at - SNIPPET_LEAD);
  let begin = from;
  if (from > 0) {
    const space = text.indexOf(' ', from);
    if (space >= 0 && space < at) begin = space + 1;
  }
  const end = Math.min(text.length, begin + SNIPPET_MAX);
  return `${begin > 0 ? '...' : ''}${text.slice(begin, end).trim()}${end < text.length ? '...' : ''}`;
}

// ── Recent searches ──────────────────────────────────────────

export const RECENT_KEY = 'tidings.recentSearches';
export const RECENT_MAX = 8;

export function readRecent(storage?: Storage): string[] {
  try {
    const raw = (storage ?? localStorage).getItem(RECENT_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list)
      ? list.filter((s): s is string => typeof s === 'string').slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[], storage?: Storage): void {
  try {
    (storage ?? localStorage).setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage blocked or full: the list simply does not persist.
  }
}

/** Newest first, case-insensitive de-duplication (a repeat moves to the top with its newest casing), at most 8. */
export function addRecent(q: string, storage?: Storage): string[] {
  const text = normaliseQuery(q);
  if (!isSearchable(text)) return readRecent(storage);
  const next = [text, ...readRecent(storage).filter((r) => r.toLowerCase() !== text.toLowerCase())];
  const list = next.slice(0, RECENT_MAX);
  writeRecent(list, storage);
  return list;
}

export function removeRecent(q: string, storage?: Storage): string[] {
  const list = readRecent(storage).filter((r) => r !== q);
  writeRecent(list, storage);
  return list;
}

export function clearRecent(storage?: Storage): void {
  try {
    (storage ?? localStorage).removeItem(RECENT_KEY);
  } catch {
    // nothing to clear
  }
}
