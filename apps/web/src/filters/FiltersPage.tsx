import { useState } from 'react';
import { Folder as FolderIcon, Globe, Plus, Rss } from 'lucide-react';
import type { HideRule } from '@tidings/shared';
import { useOffline } from '../lib/connectivity';
import { HIDE_RULES_KEY, scopeName, useHideRules, type HideLookup } from '../lib/hide';
import { useFolders, useSubscriptions } from '../lib/queries';
import { toast } from '../lib/toast';
import { useTopics } from '../lib/topics';
import { RuleEditor } from './RuleEditor';
import { OFFLINE_TOAST, RuleRow, useDeleteRule } from './RuleRows';
import { useQueryClient } from '@tanstack/react-query';

interface Group {
  key: string;
  heading: string;
  icon: 'all' | 'folder' | 'feed';
  word: string;
  rules: HideRule[];
}

/** Every filter grouped by where it applies: All feeds, then folders A to Z, then feeds A to Z. */
export function groupRules(rules: readonly HideRule[], lookup: HideLookup): Group[] {
  const groups = new Map<string, Group>();
  for (const r of rules) {
    const key = r.scope.kind === 'all' ? 'all' : `${r.scope.kind}:${r.scope.id}`;
    const g = groups.get(key) ?? {
      key,
      heading: scopeName(r.scope, lookup),
      icon: r.scope.kind,
      word: r.scope.kind === 'folder' ? 'Folder' : r.scope.kind === 'feed' ? 'Feed' : '',
      rules: [],
    };
    g.rules.push(r);
    groups.set(key, g);
  }
  const rank = { all: 0, folder: 1, feed: 2 } as const;
  return [...groups.values()].sort(
    (a, b) => rank[a.icon] - rank[b.icon] || a.heading.localeCompare(b.heading, 'en'),
  );
}

const ICONS = { all: Globe, folder: FolderIcon, feed: Rss } as const;

/** `/settings/filters` (TID-079 ux B2). */
export function FiltersPage() {
  const rules = useHideRules();
  const folders = useFolders();
  const subscriptions = useSubscriptions();
  const topics = useTopics();
  const offline = useOffline();
  const client = useQueryClient();
  const remove = useDeleteRule(offline);
  const [editor, setEditor] = useState<{ rule?: HideRule } | null>(null);
  const lookup: HideLookup = {
    folders: folders.data,
    subscriptions: subscriptions.data,
    topics: topics.data,
  };
  const groups = groupRules(rules.data ?? [], lookup);
  const failed = rules.isError && !rules.data;
  const loading = rules.isPending && !rules.isError && rules.fetchStatus !== 'paused';
  const unavailable = rules.isPending && rules.fetchStatus === 'paused';

  function afterDelete(rule: HideRule) {
    // Focus moves to the next row's Delete, else the previous, else Add filter (ux B4).
    const flat = groups.flatMap((g) => g.rules);
    const i = flat.findIndex((r) => r.id === rule.id);
    const next = flat[i + 1] ?? flat[i - 1];
    void remove(rule);
    requestAnimationFrame(() => {
      const target = next
        ? document.querySelector<HTMLElement>(`[data-rule-delete="${next.id}"]`)
        : document.getElementById('add-filter');
      target?.focus();
    });
  }

  return (
    <div>
      <button
        id="add-filter"
        type="button"
        aria-disabled={offline || failed || unavailable ? true : undefined}
        onClick={() => {
          if (offline) toast.info(OFFLINE_TOAST);
          else if (!failed && !unavailable) setEditor({});
        }}
        className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-base font-medium text-accent-fg ${
          offline ? 'opacity-55' : ''
        }`}
      >
        <Plus aria-hidden="true" className="size-5" />
        Add filter
      </button>

      {loading && (
        <div aria-busy="true" aria-label="Loading filters" className="mt-4 space-y-3">
          {[0, 1].map((n) => (
            <div key={n} className="rounded-md border border-line bg-surface p-3">
              <div className="h-5 w-1/3 animate-skeleton rounded-sm bg-sunken" />
              <div className="mt-3 h-14 animate-skeleton rounded-sm bg-sunken" />
              <div className="mt-2 h-14 animate-skeleton rounded-sm bg-sunken" />
            </div>
          ))}
        </div>
      )}

      {(failed || unavailable) && (
        <div
          role="alert"
          className="mt-4 rounded-md bg-danger-subtle p-3 text-base text-danger-subtle-fg"
        >
          <p>
            {unavailable
              ? "Filters aren't available offline."
              : "Couldn't load your filters. Check your connection."}
          </p>
          {!unavailable && (
            <button
              type="button"
              onClick={() => void rules.refetch()}
              className="mt-2 inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {rules.data && rules.data.length === 0 && (
        <div className="px-2 py-10 text-center">
          <h2 className="text-lg font-semibold text-fg">No filters yet</h2>
          <p className="mt-2 text-base text-fg-muted">
            Hide Sport from a news folder, or a [QLD] tag from a deals feed. A filter applies to new
            articles too.
          </p>
        </div>
      )}

      {rules.data && rules.data.length > 0 && (
        <>
          <p className="mt-4 text-base text-fg-muted">
            Hide a topic or a word from your lists. Hidden articles stay out of All articles and
            your unread counts.
          </p>
          <div className="mt-4 space-y-4">
            {groups.map((g) => {
              const Icon = ICONS[g.icon];
              return (
                <section
                  key={g.key}
                  aria-labelledby={`g-${g.key}`}
                  className="rounded-md border border-line bg-surface"
                >
                  <div className="flex min-h-11 items-center gap-2 px-3">
                    <Icon aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
                    <h2
                      id={`g-${g.key}`}
                      className="min-w-0 flex-1 truncate text-base font-semibold text-fg"
                    >
                      {g.heading}
                    </h2>
                    {g.word && <span className="text-sm text-fg-muted">{g.word}</span>}
                  </div>
                  <ul className="divide-y divide-line border-t border-line">
                    {g.rules.map((r) => (
                      <RuleRow
                        key={r.id}
                        rule={r}
                        lookup={lookup}
                        offline={offline}
                        note={
                          r.scope.kind === 'all' && r.match.kind === 'topic' ? 'delay' : undefined
                        }
                        onEdit={() => setEditor({ rule: r })}
                        onDelete={() => afterDelete(r)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <section aria-labelledby="about-filters" className="mt-8">
            <h2 id="about-filters" className="text-lg font-semibold text-fg">
              About filters
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
              <li>
                Keywords match the exact text anywhere, even inside a word. A to Z ignore capitals;
                accents and symbols match as typed.
              </li>
              <li>
                Topic filters wait for each new article to be tagged, usually within 15 minutes.
                Keyword filters apply at once.
              </li>
              <li>
                Hidden articles aren&apos;t deleted. In any list, open Filters and turn on Show
                hidden.
              </li>
              <li>Deleting a filter brings its articles back.</li>
            </ul>
          </section>
        </>
      )}

      {editor && (
        <RuleEditor
          {...(editor.rule ? { rule: editor.rule } : {})}
          onClose={() => {
            setEditor(null);
            void client.invalidateQueries({ queryKey: HIDE_RULES_KEY });
          }}
        />
      )}
    </div>
  );
}
