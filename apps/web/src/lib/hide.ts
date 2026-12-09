import { useQuery, type QueryClient } from '@tanstack/react-query';
import {
  type EntryListView,
  type EntrySummary,
  type Folder,
  type HiddenCountResponse,
  type HideChanged,
  type HideDeleteResponse,
  type HidePreviewResponse,
  type HideRule,
  type HideRuleRequest,
  type HideRuleResponse,
  type HideRulesResponse,
  type HideScope,
  type Subscription,
  type Topic,
} from '@tidings/shared';
import { apiDelete, apiGet, apiPatch, apiPost, type RequestOptions } from '../api';
import { useFolders, useSubscriptions } from './queries';
import { topicName, useTopics } from './topics';

// TID-079 (spec 11.3, ux hide-rules.md). The code and API say "hide rule"; every word a person reads says "filter".

export const HIDE_RULES_KEY = ['hideRules'] as const;
export const hiddenCountKey = (view: EntryListView, id: string | null) =>
  ['counts', 'hidden', view, id] as const;

const MINUTE = 60_000;

export function useHideRules(enabled = true) {
  return useQuery({
    queryKey: HIDE_RULES_KEY,
    queryFn: async ({ signal }) =>
      (await apiGet<HideRulesResponse>('/api/hide-rules', { signal })).items,
    staleTime: 5 * MINUTE,
    enabled,
  });
}

/** The count behind the Filters panel's "Show hidden" line: asked when the panel opens, never polled. */
export function useHiddenCount(view: EntryListView, id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: hiddenCountKey(view, id),
    queryFn: ({ signal }) => {
      const q = new URLSearchParams({ view });
      if (id !== null) q.set('id', id);
      return apiGet<HiddenCountResponse>(`/api/counts/hidden?${q.toString()}`, { signal });
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
    enabled,
  });
}

/** A rule change reaches every list, count and topic count (spec 11.3). */
export function invalidateAfterRuleChange(client: QueryClient): void {
  for (const queryKey of [HIDE_RULES_KEY, ['entries'], ['counts'], ['counts', 'topics']]) {
    void client.invalidateQueries({ queryKey });
  }
}

export const createHideRule = (
  req: HideRuleRequest,
  opts?: RequestOptions & { restore?: boolean },
) =>
  apiPost<HideRuleResponse>(
    '/api/hide-rules',
    opts?.restore ? { ...req, restore: true } : req,
    opts ?? {},
  );
export const updateHideRule = (id: string, req: HideRuleRequest, opts?: RequestOptions) =>
  apiPatch<HideRuleResponse>(`/api/hide-rules/${encodeURIComponent(id)}`, req, opts ?? {});
export const previewHideRule = (req: HideRuleRequest, opts?: RequestOptions) =>
  apiPost<HidePreviewResponse>('/api/hide-rules/preview', req, opts ?? {});
export const deleteHideRule = (id: string, opts?: RequestOptions) =>
  apiDelete(`/api/hide-rules/${encodeURIComponent(id)}`, opts ?? {}) as Promise<
    HideDeleteResponse | undefined
  >;

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** Where the filters are looked up: the cached folders and subscriptions, and the topic names. */
export interface HideLookup {
  folders: readonly Folder[] | undefined;
  subscriptions: readonly Subscription[] | undefined;
  topics: readonly Topic[] | undefined;
}

export function scopeName(scope: HideScope, lookup: HideLookup): string {
  if (scope.kind === 'all') return 'All feeds';
  if (scope.kind === 'folder')
    return lookup.folders?.find((f) => f.id === scope.id)?.name ?? 'a folder';
  return lookup.subscriptions?.find((s) => s.id === scope.id)?.title ?? 'a feed';
}

/** Line 1 of a rule row: the topic's name, or the keyword in typographic quotes (shown as text). */
export function ruleTitle(rule: HideRule, lookup: HideLookup, maxKeyword = Infinity): string {
  if (rule.match.kind === 'topic') return topicName(rule.match.topic, lookup.topics);
  const t = rule.match.text;
  const text = t.length > maxKeyword ? `${t.slice(0, maxKeyword)}…` : t;
  return `“${text}”`;
}

/** Line 2 of a rule row. */
export function ruleKind(rule: HideRule): string {
  if (rule.match.kind === 'topic') return 'Topic';
  return rule.match.in === 'title' ? 'Keyword in title' : 'Keyword in title or summary';
}

export const sameScope = (a: HideScope, b: HideScope) =>
  a.kind === b.kind && (a.kind === 'all' || (b.kind !== 'all' && a.id === b.id));

/** Name for the Edit and Delete buttons: "hide Sport in World news". */
export function ruleActionName(rule: HideRule, lookup: HideLookup): string {
  return `hide ${ruleTitle(rule, lookup)} in ${scopeName(rule.scope, lookup)}`;
}

/**
 * The reason line under a hidden or held row (ux C2). `hiddenBy` is the ID of the oldest matching filter; a
 * held article has none. A filter that is not in the cache (just deleted, or not loaded yet) is "a filter".
 */
export function hiddenReason(
  entry: Pick<EntrySummary, 'hidden' | 'hiddenBy'>,
  rules: readonly HideRule[] | undefined,
  lookup: HideLookup,
): { kind: 'hidden' | 'held'; text: string } | null {
  if (!entry.hidden) return null;
  if (entry.hiddenBy === null) return { kind: 'held', text: 'Waiting for topics' };
  const rule = rules?.find((r) => r.id === entry.hiddenBy);
  if (!rule) return { kind: 'hidden', text: 'Hidden by a filter' };
  const where =
    rule.scope.kind === 'all'
      ? 'All feeds'
      : rule.scope.kind === 'folder'
        ? `${scopeName(rule.scope, lookup)} folder`
        : 'this feed';
  return { kind: 'hidden', text: `Hidden by ${ruleTitle(rule, lookup, 30)} · ${where}` };
}

/** "38 articles hidden" parts of the toast after a save (ux A6). */
export function savedMessage(verb: 'added' | 'saved', changed: HideChanged): string {
  const parts: string[] = [];
  if (changed.hidden > 0) parts.push(`${plural(changed.hidden, 'article')} hidden`);
  if (changed.shown > 0) parts.push(`${changed.shown.toLocaleString('en')} back`);
  return parts.length === 0 ? `Filter ${verb}.` : `Filter ${verb}. ${parts.join(', ')}.`;
}

export function deletedMessage(changed: HideChanged | undefined): string {
  const n = changed?.shown ?? 0;
  if (n === 0) return 'Filter deleted.';
  return `Filter deleted. ${n.toLocaleString('en')} ${n === 1 ? 'article is' : 'articles are'} back.`;
}

/** The local time a daily cap lifts, from `Retry-After` seconds ("11:00 am", or "tomorrow after 10:00 am"). */
export function retryTimeText(retryAfterS: number | null, now = Date.now()): string {
  if (retryAfterS === null) return 'tomorrow';
  const at = new Date(now + retryAfterS * 1000);
  const time = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })
    .format(at)
    .toLowerCase()
    .replace(/\s/g, ' ');
  const sameDay = at.toDateString() === new Date(now).toDateString();
  return sameDay ? `after ${time}` : `tomorrow after ${time}`;
}

export const scopeOf = (view: EntryListView, id: string | null): HideScope | null =>
  view === 'all' ? { kind: 'all' } : id === null ? null : { kind: view, id };

/**
 * The reason line for rows of a list or of search results (ux C2, C5). The filters, folders and feeds are fetched
 * only once a hidden row is shown, and the same cached copies serve every row.
 */
export function useHiddenReasons(items: readonly Pick<EntrySummary, 'hidden' | 'hiddenBy'>[]) {
  const any = items.some((i) => i.hidden);
  const rules = useHideRules(any);
  const folders = useFolders(any);
  const subscriptions = useSubscriptions(any);
  const topics = useTopics();
  const lookup: HideLookup = {
    folders: folders.data,
    subscriptions: subscriptions.data,
    topics: topics.data,
  };
  return (entry: Pick<EntrySummary, 'hidden' | 'hiddenBy'>) =>
    hiddenReason(entry, rules.data, lookup);
}
