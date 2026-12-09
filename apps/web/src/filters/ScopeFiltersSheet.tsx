import { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import type { HideRule, HideScope } from '@tidings/shared';
import { useOffline } from '../lib/connectivity';
import { sameScope, scopeName, useHideRules, type HideLookup } from '../lib/hide';
import { useFolders, useSubscriptions } from '../lib/queries';
import { toast } from '../lib/toast';
import { useTopics } from '../lib/topics';
import { isStandalone } from '../lib/useSwipe';
import { SHEET_BUTTON, Sheet } from '../manage/Sheet';
import { RuleEditor } from './RuleEditor';
import { OFFLINE_TOAST, RuleRow, useDeleteRule } from './RuleRows';

/**
 * "Filters for {name}" (ux B3): this folder's or feed's own filters, and a read-only "Also applies here" list of
 * the ones that reach it from its folder or from All feeds. Add and Edit open the editor in place of this sheet.
 */
export function ScopeFiltersSheet({
  scope,
  name,
  onClose,
}: {
  scope: Exclude<HideScope, { kind: 'all' }>;
  name: string;
  onClose: () => void;
}) {
  const rules = useHideRules();
  const folders = useFolders();
  const subscriptions = useSubscriptions();
  const topics = useTopics();
  const offline = useOffline();
  const remove = useDeleteRule(offline);
  const [editor, setEditor] = useState<{ rule?: HideRule } | null>(null);
  const lookup: HideLookup = {
    folders: folders.data,
    subscriptions: subscriptions.data,
    topics: topics.data,
  };
  const word = scope.kind === 'folder' ? 'folder' : 'feed';

  function closeEditor(focus: string) {
    setEditor(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(focus)?.focus());
  }
  if (editor) {
    return (
      <RuleEditor
        {...(editor.rule ? { rule: editor.rule } : { initialScope: scope })}
        onClose={() =>
          closeEditor(editor.rule ? `[data-rule-edit="${editor.rule.id}"]` : '#scope-add-filter')
        }
      />
    );
  }

  const own = (rules.data ?? []).filter((r) => sameScope(r.scope, scope));
  const feedFolder =
    scope.kind === 'feed'
      ? (subscriptions.data?.find((s) => s.id === scope.id)?.folderId ?? null)
      : null;
  const inherited = (rules.data ?? []).filter(
    (r) =>
      r.scope.kind === 'all' ||
      (scope.kind === 'feed' && r.scope.kind === 'folder' && r.scope.id === feedFolder),
  );
  const loading = rules.isPending && rules.fetchStatus !== 'paused';
  const failed =
    (rules.isError && !rules.data) || (rules.isPending && rules.fetchStatus === 'paused');

  return (
    <Sheet title={`Filters for ${name}`} onClose={onClose}>
      <p className="mt-2 text-sm text-fg-muted">
        These hide articles from {name}. They also leave All articles and your unread counts.
      </p>
      {loading && (
        <div aria-busy="true" aria-label="Loading filters" className="mt-3 space-y-2">
          <div className="h-14 animate-skeleton rounded-md bg-sunken" />
          <div className="h-14 animate-skeleton rounded-md bg-sunken" />
        </div>
      )}
      {failed && (
        <div
          role="alert"
          className="mt-3 rounded-md bg-danger-subtle p-3 text-base text-danger-subtle-fg"
        >
          <p>Couldn&apos;t load your filters. Check your connection.</p>
          <button
            type="button"
            onClick={() => void rules.refetch()}
            className="mt-2 inline-flex min-h-11 items-center font-medium underline"
          >
            Try again
          </button>
        </div>
      )}
      {rules.data && (
        <>
          {own.length === 0 ? (
            <p className="mt-3 text-base text-fg-muted">No filters on this {word} yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
              {own.map((r) => (
                <RuleRow
                  key={r.id}
                  rule={r}
                  lookup={lookup}
                  offline={offline}
                  onEdit={() => setEditor({ rule: r })}
                  onDelete={() => void remove(r)}
                />
              ))}
            </ul>
          )}
          {inherited.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-semibold text-fg-muted">Also applies here</h3>
              <ul className="mt-1 divide-y divide-line rounded-md border border-line bg-surface">
                {inherited.map((r) => (
                  <RuleRow
                    key={r.id}
                    rule={r}
                    lookup={lookup}
                    offline={offline}
                    note={
                      r.scope.kind === 'all'
                        ? 'from All feeds'
                        : `from the ${scopeName(r.scope, lookup)} folder`
                    }
                  />
                ))}
              </ul>
            </>
          )}
          <Link
            to="/settings/filters"
            replace={isStandalone()}
            onClick={onClose}
            className="mt-2 inline-flex min-h-11 items-center text-base font-medium text-accent underline"
          >
            Edit these in Settings
          </Link>
        </>
      )}
      <div className="mt-2 flex flex-col gap-3">
        <button
          id="scope-add-filter"
          type="button"
          data-autofocus
          aria-disabled={offline || failed ? true : undefined}
          onClick={() => {
            if (offline) toast.info(OFFLINE_TOAST);
            else if (!failed) setEditor({});
          }}
          className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-base font-medium text-accent-fg ${
            offline ? 'opacity-55' : ''
          }`}
        >
          <Plus aria-hidden="true" className="size-5" />
          Add filter
        </button>
        <button type="button" className={SHEET_BUTTON} onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  );
}
