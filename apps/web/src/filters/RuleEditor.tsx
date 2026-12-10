import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import {
  HIDE_DAILY_SAVES,
  HIDE_KEYWORD_MAX,
  HIDE_KEYWORD_MIN,
  hasControlChars,
  type HideCapDetails,
  type HideMatch,
  type HidePreviewResponse,
  type HideRule,
  type HideRuleRequest,
  type HideScope,
} from '@tidings/shared';
import { ApiRequestError } from '../api';
import { BannerSlot, TextField, type BannerContent } from '../auth/ui';
import { useOffline } from '../lib/connectivity';
import {
  createHideRule,
  invalidateAfterRuleChange,
  previewHideRule,
  retryTimeText,
  savedMessage,
  updateHideRule,
} from '../lib/hide';
import { FOLDERS_KEY, SUBSCRIPTIONS_KEY } from '../lib/queries';
import { useFolders, useSubscriptions } from '../lib/queries';
import { toast } from '../lib/toast';
import { useTopics } from '../lib/topics';
import { Sheet } from '../manage/Sheet';
import { Choice } from '../ui/Choice';

/** UX A3: how many previews one editor session may run, and how long to wait after the last change. */
export const PREVIEW_DEBOUNCE_MS = 800;
export const PREVIEW_SESSION_CAP = 6;
const SAVE_TIMEOUT_MS = 20_000;

type Kind = 'topic' | 'keyword';
type ScopeKind = 'all' | 'folder' | 'feed';
type Field = 'kind' | 'topic' | 'keyword' | 'scope' | 'folder' | 'feed';
type PreviewState =
  | { s: 'incomplete' }
  | { s: 'counting' }
  | { s: 'result'; matches: number; unread: number }
  | { s: 'failed' }
  | { s: 'paused' };

const KIND_LABELS: Record<Kind, string> = { topic: 'Topic', keyword: 'Keyword' };
const FIELD_LABELS: Record<'title' | 'title_summary', string> = {
  title: 'Title',
  title_summary: 'Title or summary',
};
const SCOPE_LABELS: Record<ScopeKind, string> = {
  all: 'All feeds',
  folder: 'A folder',
  feed: 'A feed',
};

const SELECT =
  'block min-h-12 w-full appearance-none rounded-md bg-sunken px-3 pr-10 text-base text-fg disabled:text-fg-muted';

function SelectField({
  label,
  value,
  onChange,
  error,
  disabled,
  field,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  disabled?: boolean;
  field: Field;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="mt-4">
      <label htmlFor={id} className="mb-1 block text-base font-medium text-fg">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          data-field={field}
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={`${SELECT} ${error ? 'border-2 border-danger' : 'border border-line-strong'}`}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-fg-muted"
        />
      </div>
      {error && <FieldError id={`${id}-error`} text={error} />}
    </div>
  );
}

function FieldError({ id, text }: { id?: string; text: string }) {
  return (
    <p id={id} className="mt-1 flex gap-1.5 text-sm text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/**
 * The filter editor (TID-079, ux hide-rules.md part A): one sheet for add and edit, with a fixed foot holding the
 * preview line and the buttons. Save waits for the server (it can refuse), and errors show in the sheet.
 */
export function RuleEditor({
  rule,
  initialScope,
  onClose,
}: {
  rule?: HideRule;
  initialScope?: HideScope;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const offline = useOffline();
  const topics = useTopics();
  const folders = useFolders();
  const subscriptions = useSubscriptions();
  const formId = useId();
  const body = useRef<HTMLDivElement>(null);

  const start = rule?.scope ?? initialScope ?? null;
  const [kind, setKind] = useState<Kind>(rule?.match.kind ?? 'topic');
  const [topic, setTopic] = useState(rule?.match.kind === 'topic' ? rule.match.topic : '');
  const [keyword, setKeyword] = useState(rule?.match.kind === 'keyword' ? rule.match.text : '');
  const [field, setField] = useState<'title' | 'title_summary'>(
    rule?.match.kind === 'keyword' ? rule.match.in : 'title',
  );
  const [scopeKind, setScopeKind] = useState<ScopeKind | null>(start?.kind ?? null);
  const [folderId, setFolderId] = useState(start?.kind === 'folder' ? start.id : '');
  const [feedId, setFeedId] = useState(start?.kind === 'feed' ? start.id : '');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [banner, setBanner] = useState<BannerContent | null>(null);
  const [saving, setSaving] = useState(false);
  // After a daily-cap refusal Save stays blocked until any control changes (ux A6).
  const [capped, setCapped] = useState(false);

  const touch = (f?: Field) => {
    setCapped(false);
    setBanner(null);
    if (f) setErrors((e) => ({ ...e, [f]: undefined }));
  };

  const sortedTopics = useMemo(
    () => [...(topics.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [topics.data],
  );
  const sortedFolders = useMemo(
    () => [...(folders.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [folders.data],
  );
  const feedGroups = useMemo(() => {
    const names = new Map((folders.data ?? []).map((f) => [f.id, f.name]));
    const groups = new Map<string, { title: string; id: string }[]>();
    for (const s of subscriptions.data ?? []) {
      const g = s.folderId ? (names.get(s.folderId) ?? 'No folder') : 'No folder';
      groups.set(g, [...(groups.get(g) ?? []), { title: s.title, id: s.id }]);
    }
    const order = [...groups.keys()].sort((a, b) =>
      a === 'No folder' ? 1 : b === 'No folder' ? -1 : a.localeCompare(b, 'en'),
    );
    return order.map((name) => ({
      name,
      items: groups.get(name)!.sort((a, b) => a.title.localeCompare(b.title, 'en')),
    }));
  }, [folders.data, subscriptions.data]);

  const scope: HideScope | null =
    scopeKind === 'all'
      ? { kind: 'all' }
      : scopeKind === 'folder' && folderId
        ? { kind: 'folder', id: folderId }
        : scopeKind === 'feed' && feedId
          ? { kind: 'feed', id: feedId }
          : null;
  const text = keyword.trim();
  const match: HideMatch | null =
    kind === 'topic'
      ? topic
        ? { kind: 'topic', topic }
        : null
      : text.length >= HIDE_KEYWORD_MIN && text.length <= HIDE_KEYWORD_MAX && !hasControlChars(text)
        ? { kind: 'keyword', text, in: field }
        : null;
  const request: HideRuleRequest | null = scope && match ? { scope, match } : null;
  const definition = request ? JSON.stringify(request) : null;

  // The preview (ux A3): 800 ms after the last change, cached by definition, at most 6 a session.
  const [preview, setPreview] = useState<PreviewState>({ s: 'incomplete' });
  const cache = useRef(new Map<string, HidePreviewResponse>());
  const used = useRef(0);
  const extra = useRef(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!request || !definition) {
      setPreview({ s: 'incomplete' });
      return;
    }
    const hit = cache.current.get(definition);
    if (hit) {
      setPreview({ s: 'result', ...hit });
      return;
    }
    if (offline) return;
    if (used.current >= PREVIEW_SESSION_CAP && !extra.current) {
      setPreview({ s: 'paused' });
      return;
    }
    setPreview({ s: 'counting' });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      used.current += 1;
      extra.current = false;
      previewHideRule(request, { signal: controller.signal })
        .then((r) => {
          cache.current.set(definition, r);
          setPreview({ s: 'result', ...r });
        })
        .catch(() => {
          if (!controller.signal.aborted) setPreview({ s: 'failed' });
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `request` is derived from `definition`; the definition is the dependency.
  }, [definition, offline, again]);

  function validate(): Partial<Record<Field, string>> {
    const e: Partial<Record<Field, string>> = {};
    if (kind === 'topic') {
      if (!topic) e.topic = 'Choose a topic to continue.';
    } else if (text === '') e.keyword = 'Enter a keyword to continue.';
    else if (hasControlChars(keyword.trim())) e.keyword = 'Use plain text, with no line breaks.';
    else if (text.length < HIDE_KEYWORD_MIN) e.keyword = 'Use at least 2 characters.';
    else if (text.length > HIDE_KEYWORD_MAX) e.keyword = 'Use 100 characters or fewer.';
    if (scopeKind === null) e.scope = 'Choose where this applies.';
    else if (scopeKind === 'folder' && !folderId) e.folder = 'Choose a folder to continue.';
    else if (scopeKind === 'feed' && !feedId) e.feed = 'Choose a feed to continue.';
    return e;
  }

  function focusFirst(e: Partial<Record<Field, string>>) {
    const first = (['topic', 'keyword', 'scope', 'folder', 'feed'] as const).find((f) => e[f]);
    if (!first) return;
    requestAnimationFrame(() => {
      const el = body.current?.querySelector<HTMLElement>(
        first === 'scope' ? 'fieldset[data-field="scope"] input' : `[data-field="${first}"]`,
      );
      el?.focus();
      el?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  const toTop = () => body.current?.parentElement?.scrollTo?.({ top: 0 });

  async function save(ev?: FormEvent) {
    ev?.preventDefault();
    if (saving || offline || capped) return;
    const problems = validate();
    setErrors(problems);
    if (Object.keys(problems).length > 0 || !request) {
      focusFirst(problems);
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const res = rule
        ? await updateHideRule(rule.id, request, { timeoutMs: SAVE_TIMEOUT_MS })
        : await createHideRule(request, { timeoutMs: SAVE_TIMEOUT_MS });
      invalidateAfterRuleChange(client);
      toast.success(savedMessage(rule ? 'saved' : 'added', res.changed));
      onClose();
    } catch (err) {
      setSaving(false);
      showError(err);
    }
  }

  function showError(err: unknown) {
    const error = (text: string, title?: string): BannerContent => ({
      tone: 'error',
      live: 'alert',
      text,
      ...(title ? { title } : {}),
    });
    let next: BannerContent | null;
    if (err instanceof ApiRequestError) {
      if (err.status === 429 && (err.details as HideCapDetails | undefined)?.limit === 'saves') {
        setCapped(true);
        next = error(
          `You've changed filters ${HIDE_DAILY_SAVES} times today, which is the most Tidings can update in one day. Try again ${retryTimeText(err.retryAfterSeconds)}.`,
          'Too many changes today.',
        );
      } else if (
        err.status === 429 &&
        typeof (err.details as { wouldChange?: unknown } | undefined)?.wouldChange === 'number'
      ) {
        const n = (err.details as { wouldChange: number }).wouldChange;
        setCapped(true);
        next = error(
          `This filter would change about ${n.toLocaleString('en')} articles, more than Tidings can update in one day. Try again ${retryTimeText(err.retryAfterSeconds)}, or choose a single feed or folder. You can still delete filters.`,
          'Too many changes today.',
        );
      } else if (err.status === 429) {
        toast.error('Too many requests. Try again in a minute.');
        next = null;
      } else if (err.status === 400) {
        next = error("That filter isn't valid. Check it and try again.");
      } else if (err.status === 404) {
        next = error('That folder or feed no longer exists. Choose another.');
        void client.invalidateQueries({ queryKey: FOLDERS_KEY });
        void client.invalidateQueries({ queryKey: SUBSCRIPTIONS_KEY });
        if (scopeKind === 'folder') setFolderId('');
        if (scopeKind === 'feed') setFeedId('');
      } else if (err.status === 409) {
        next = error('You already have this filter.');
      } else if (err.status === 422 && err.code === 'limit_reached') {
        next = error('You have 100 filters, which is the limit. Delete one to add another.');
      } else {
        next = error("Couldn't save the filter. Check your connection and try again.");
      }
    } else {
      next = error("Couldn't save the filter. Check your connection and try again.");
    }
    setBanner(next);
    toTop();
  }

  const scopeName =
    scopeKind === 'folder'
      ? folders.data?.find((f) => f.id === folderId)?.name
      : scopeKind === 'feed'
        ? subscriptions.data?.find((s) => s.id === feedId)?.title
        : undefined;
  const waitNote =
    kind !== 'topic' ? null : scopeKind === 'all' ? (
      <div className="mt-4 flex gap-3 rounded-md bg-warning-subtle p-3 text-sm text-warning-subtle-fg">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>
          <strong className="font-semibold">Every new article will wait.</strong> Tidings works out
          each article&apos;s topic before this filter can apply, usually within 15 minutes.
          Everything you follow will arrive up to 15 minutes late. A keyword filter has no delay.
        </p>
      </div>
    ) : (
      <div className="mt-4 flex gap-3 rounded-md border border-line bg-sunken p-3 text-sm text-fg">
        <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>
          {scopeName
            ? `New articles in ${truncate(scopeName, 40)} show up to 15 minutes late, while Tidings works out their topic.`
            : 'New articles show up to 15 minutes late, while Tidings works out their topic.'}
        </p>
      </div>
    );

  const bold = (n: number) => <strong className="font-semibold">{n.toLocaleString('en')}</strong>;
  let previewLine: ReactNode;
  if (offline) previewLine = "You're offline. Filters can't be saved.";
  else if (preview.s === 'incomplete')
    previewLine = (
      <span className="text-fg-muted">Fill this in to see how many articles it would hide.</span>
    );
  else if (preview.s === 'counting')
    previewLine = (
      <>
        <span
          aria-hidden="true"
          className="block h-3.5 w-3/5 animate-skeleton rounded-sm bg-sunken"
        />
        <span className="sr-only">Counting your articles</span>
      </>
    );
  else if (preview.s === 'failed')
    previewLine = (
      <span className="text-fg-muted">Couldn&apos;t count your articles. You can still save.</span>
    );
  else if (preview.s === 'paused')
    previewLine = (
      <>
        <span className="text-fg-muted">Preview paused. </span>
        <button
          type="button"
          onClick={() => {
            extra.current = true;
            setAgain((n) => n + 1);
          }}
          className="inline-flex min-h-11 items-center font-medium text-accent underline"
        >
          Check again
        </button>
      </>
    );
  else if (preview.matches === 0)
    previewLine = 'No current articles match. New ones that do will be hidden.';
  else
    previewLine = (
      <>
        Would hide {bold(preview.matches)} {preview.matches === 1 ? 'article' : 'articles'} now (
        {preview.unread === 0 ? 'none unread' : <>{bold(preview.unread)} unread</>}).
      </>
    );

  const blocked = saving || offline || capped;
  return (
    <Sheet
      title={rule ? 'Edit filter' : 'Add filter'}
      onClose={onClose}
      footer={
        <>
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-testid="rule-preview"
            className="min-h-10 text-sm text-fg"
          >
            {previewLine}
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-disabled={saving ? true : undefined}
              className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              aria-disabled={blocked ? true : undefined}
              aria-busy={saving ? true : undefined}
              onClick={(e) => {
                if (blocked) e.preventDefault();
              }}
              className={`flex min-h-12 flex-[1.5] items-center justify-center rounded-md bg-accent px-4 text-base font-medium text-accent-fg ${
                blocked ? 'cursor-not-allowed opacity-60' : ''
              }`}
            >
              {saving ? 'Saving...' : 'Save filter'}
            </button>
          </div>
        </>
      }
    >
      <form id={formId} onSubmit={(e) => void save(e)} noValidate>
        <div ref={body} inert={saving || undefined}>
          <div className="mt-3">
            <BannerSlot banner={banner} />
          </div>
          <Choice<Kind>
            legend="Hide articles by"
            name="rule-kind"
            value={kind}
            options={['topic', 'keyword']}
            labels={KIND_LABELS}
            columns={2}
            className="mt-1"
            autoFocusChecked
            onChange={(k) => {
              touch();
              setKind(k);
            }}
          />
          {kind === 'topic' ? (
            <SelectField
              label="Topic"
              field="topic"
              value={topic}
              disabled={topics.isPending || topics.isError}
              error={errors.topic}
              onChange={(v) => {
                touch('topic');
                setTopic(v);
              }}
            >
              <option value="">
                {topics.isPending
                  ? 'Loading topics...'
                  : topics.isError
                    ? "Couldn't load topics"
                    : 'Choose a topic'}
              </option>
              {sortedTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
          ) : (
            <>
              <div className="mt-4" data-field-wrap="keyword">
                <TextField
                  label="Keyword"
                  helper="Matches this exact text anywhere, even inside a word. Capitals don't matter."
                  error={errors.keyword ?? null}
                  inputProps={{
                    type: 'text',
                    value: keyword,
                    ...({ 'data-field': 'keyword' } as object),
                    autoComplete: 'off',
                    autoCapitalize: 'none',
                    autoCorrect: 'off',
                    spellCheck: false,
                    onChange: (e) => {
                      touch('keyword');
                      setKeyword(e.target.value.replace(/[\r\n]+/g, ''));
                    },
                  }}
                />
              </div>
              <Choice<'title' | 'title_summary'>
                legend="Look in"
                hint="The summary is the start of the article, about 300 characters."
                name="rule-field"
                value={field}
                options={['title', 'title_summary']}
                labels={FIELD_LABELS}
                columns={2}
                className="mt-0"
                onChange={(f) => {
                  touch();
                  setField(f);
                }}
              />
            </>
          )}
          {kind === 'topic' && topics.isError && (
            <button
              type="button"
              onClick={() => void topics.refetch()}
              className="mt-1 inline-flex min-h-11 items-center text-base font-medium text-accent underline"
            >
              Try again
            </button>
          )}
          <fieldset data-field="scope" className="mt-4">
            <legend className="text-base font-medium text-fg">Where</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(['all', 'folder', 'feed'] as const).map((o) => {
                const off =
                  (o === 'folder' && (folders.data?.length ?? 0) === 0 && !folders.isPending) ||
                  (o === 'feed' &&
                    (subscriptions.data?.length ?? 0) === 0 &&
                    !subscriptions.isPending);
                return (
                  <label key={o} className={`relative block ${off ? 'opacity-55' : ''}`}>
                    <input
                      type="radio"
                      name="rule-scope"
                      value={o}
                      checked={scopeKind === o}
                      aria-disabled={off ? true : undefined}
                      onChange={() => {
                        if (off) return;
                        touch('scope');
                        setScopeKind(o);
                      }}
                      className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                    <span className="flex min-h-11 items-center justify-center rounded-md border border-line-strong bg-surface px-2 text-center text-base text-fg peer-checked:border-2 peer-checked:border-accent peer-checked:bg-accent-subtle peer-checked:font-semibold peer-checked:text-accent-subtle-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
                      {SCOPE_LABELS[o]}
                    </span>
                  </label>
                );
              })}
            </div>
            {(folders.data?.length ?? 1) === 0 && !folders.isPending && (
              <p className="mt-1 text-sm text-fg-muted">You have no folders yet.</p>
            )}
            {(subscriptions.data?.length ?? 1) === 0 && !subscriptions.isPending && (
              <p className="mt-1 text-sm text-fg-muted">You aren&apos;t following any feeds yet.</p>
            )}
            {errors.scope && <FieldError text={errors.scope} />}
          </fieldset>
          {scopeKind === 'folder' && (
            <SelectField
              label="Folder"
              field="folder"
              value={folderId}
              error={errors.folder}
              onChange={(v) => {
                touch('folder');
                setFolderId(v);
              }}
            >
              <option value="">Choose a folder</option>
              {sortedFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </SelectField>
          )}
          {scopeKind === 'feed' && (
            <SelectField
              label="Feed"
              field="feed"
              value={feedId}
              error={errors.feed}
              onChange={(v) => {
                touch('feed');
                setFeedId(v);
              }}
            >
              <option value="">Choose a feed</option>
              {feedGroups.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.items.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </SelectField>
          )}
          <div aria-live="polite">{waitNote}</div>
          <div role="alert" className="sr-only">
            {Object.values(errors).filter(Boolean).join(' ')}
          </div>
        </div>
      </form>
    </Sheet>
  );
}
