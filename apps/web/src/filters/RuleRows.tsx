import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2, TriangleAlert } from 'lucide-react';
import type { HideRule } from '@tidings/shared';
import { ApiRequestError } from '../api';
import {
  HIDE_RULES_KEY,
  createHideRule,
  deleteHideRule,
  deletedMessage,
  invalidateAfterRuleChange,
  retryTimeText,
  ruleActionName,
  ruleKind,
  ruleTitle,
  type HideLookup,
} from '../lib/hide';
import { toast } from '../lib/toast';

export const OFFLINE_TOAST = "You're offline. That change wasn't saved.";

/**
 * Delete with Undo (ux B4): the row goes at once, the request is sent, and the toast says what came back.
 * Undo creates the same filter again with `restore: true`, which the daily cap exempts for ten minutes.
 */
export function useDeleteRule(offline: boolean) {
  const client = useQueryClient();
  return async function remove(rule: HideRule): Promise<void> {
    if (offline) {
      toast.info(OFFLINE_TOAST);
      return;
    }
    const before = client.getQueryData<HideRule[]>(HIDE_RULES_KEY);
    client.setQueryData<HideRule[]>(HIDE_RULES_KEY, (old) => old?.filter((r) => r.id !== rule.id));
    try {
      const res = await deleteHideRule(rule.id);
      invalidateAfterRuleChange(client);
      toast.undo(deletedMessage(res?.changed), () => void restore(rule));
    } catch (err) {
      // A rule that was already gone is gone: nothing to bring back.
      if (err instanceof ApiRequestError && err.status === 404) {
        invalidateAfterRuleChange(client);
        return;
      }
      client.setQueryData(HIDE_RULES_KEY, before);
      if (err instanceof ApiRequestError && err.status === 429) {
        toast.error(
          `Too many filter changes today. Try again ${retryTimeText(err.retryAfterSeconds)}.`,
        );
        return;
      }
      toast.error("Couldn't delete the filter. Try again.");
    }
  };

  async function restore(rule: HideRule): Promise<void> {
    try {
      await createHideRule({ scope: rule.scope, match: rule.match }, { restore: true });
      invalidateAfterRuleChange(client);
      toast.success('Filter restored.');
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 429) {
        toast.error(
          `Can't restore it today: too many changes. Add it again ${retryTimeText(err.retryAfterSeconds)}.`,
        );
      } else {
        toast.error("Couldn't restore the filter. Add it again.");
      }
    }
  }
}

const ICON_BUTTON =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg active:bg-sunken';

/** One filter: the topic or keyword, its kind, and Edit and Delete (read-only when `onEdit` is absent). */
export function RuleRow({
  rule,
  lookup,
  offline,
  onEdit,
  onDelete,
  note,
}: {
  rule: HideRule;
  lookup: HideLookup;
  offline: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  /** A third line (the All-feeds topic warning) or, for inherited rows, where it comes from. */
  note?: 'delay' | string;
}) {
  const name = ruleActionName(rule, lookup);
  const dim = offline ? 'opacity-55' : '';
  return (
    <li className="flex min-h-14 items-center gap-2 px-3 py-1">
      <div className="min-w-0 flex-1">
        <p className="break-words text-base font-medium text-fg">{ruleTitle(rule, lookup)}</p>
        <p className="break-words text-sm text-fg-muted">
          {ruleKind(rule)}
          {note && note !== 'delay' ? ` · ${note}` : ''}
        </p>
        {note === 'delay' && (
          <p className="mt-0.5 flex gap-1.5 text-sm text-warning-subtle-fg">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Delays all new articles by up to an hour.</span>
          </p>
        )}
      </div>
      {onEdit && (
        <button
          type="button"
          aria-label={`Edit filter: ${name}`}
          aria-disabled={offline ? true : undefined}
          data-rule-edit={rule.id}
          onClick={() => (offline ? toast.info(OFFLINE_TOAST) : onEdit())}
          className={`${ICON_BUTTON} ${dim}`}
        >
          <Pencil aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete filter: ${name}`}
          aria-disabled={offline ? true : undefined}
          data-rule-delete={rule.id}
          onClick={() => (offline ? toast.info(OFFLINE_TOAST) : onDelete())}
          className={`${ICON_BUTTON} ${dim}`}
        >
          <Trash2 aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </button>
      )}
    </li>
  );
}
