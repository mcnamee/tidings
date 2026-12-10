import { z } from 'zod';
import {
  DISPLAY_NAME_MAX,
  FOLDER_NAME_MAX,
  IMPORT_CHUNK_SIZE,
  PASSKEY_NAME_MAX,
  READ_STATE_MAX_IDS,
  SEARCH_MAX_CHARS,
  SEARCH_MIN_CHARS,
  SUBSCRIPTION_TITLE_MAX,
  TEXT_SIZES,
  ENTRY_SORTS,
  THEMES,
  TOPIC_CHIPS_MAX,
  isTopicSlug,
  HIDE_KEYWORD_MAX,
  HIDE_KEYWORD_MIN,
  hasControlChars,
} from './index';
import { cleanName, tidyText } from './text';

/** Request schemas for the auth routes (spec 8.3). Worker only: see the note in index.ts. */

export const displayNameSchema = z.string().trim().min(1).max(DISPLAY_NAME_MAX);

export const setupOptionsRequestSchema = z.object({
  setupToken: z.string().min(1).max(512),
  displayName: displayNameSchema,
});

/** The API envelope of the browser's `RegistrationResponseJSON`. The WebAuthn library does the rest. */
export const registrationResponseSchema = z.looseObject({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal('public-key'),
  response: z.looseObject({
    clientDataJSON: z.string().min(1).max(8192),
    attestationObject: z.string().min(1).max(65536),
    transports: z.array(z.string().max(32)).max(8).optional(),
  }),
  clientExtensionResults: z.looseObject({}).default({}),
  authenticatorAttachment: z.string().max(32).optional(),
});

/**
 * `passkeyName` is deliberately `unknown`: any junk (wrong type, empty, too long) is normalised
 * by the server, never rejected (ADR 0010 item 6).
 */
export const setupVerifyRequestSchema = z.object({
  setupToken: z.string().min(1).max(512),
  displayName: displayNameSchema,
  response: registrationResponseSchema,
  passkeyName: z.unknown().optional(),
});

/** `login/options` takes `{}`. Extra keys are ignored. */
export const loginOptionsRequestSchema = z.looseObject({});

/** The API envelope of the browser's `AuthenticationResponseJSON`. The WebAuthn library does the rest. */
export const authenticationResponseSchema = z.looseObject({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal('public-key'),
  response: z.looseObject({
    clientDataJSON: z.string().min(1).max(8192),
    authenticatorData: z.string().min(1).max(8192),
    signature: z.string().min(1).max(8192),
    userHandle: z.string().max(1024).optional(),
  }),
  clientExtensionResults: z.looseObject({}).default({}),
  authenticatorAttachment: z.string().max(32).optional(),
});

export const loginVerifyRequestSchema = z.object({
  response: authenticationResponseSchema,
});

/** `POST /api/auth/recover`. Any string is accepted (up to a cap) so a wrong code and a malformed one are answered alike. */
export const recoverRequestSchema = z.object({ code: z.string().max(256) });

/** `POST /api/auth/passkeys/options` takes `{}`. */
export const passkeyOptionsRequestSchema = z.looseObject({});

export const passkeyVerifyRequestSchema = z.object({
  response: registrationResponseSchema,
  name: z.string().trim().min(1).max(PASSKEY_NAME_MAX),
});

/** `POST /api/subscriptions` (spec 8.4). A blank title means "no custom title". */
export const subscribeRequestSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  folderId: z.string().min(1).max(64).nullish(),
  title: z
    .string()
    .transform(tidyText)
    .pipe(z.string().max(SUBSCRIPTION_TITLE_MAX))
    .transform((t) => (t === '' ? undefined : t))
    .optional(),
});

/** `POST /api/subscriptions/:id/url` (TID-068): same address rules as subscribe. */
export const changeFeedUrlRequestSchema = z.object({
  url: z.string().trim().min(1).max(2048),
});

/** `POST` and `PATCH /api/folders`: 1 to 64 characters after trimming (FR-FO-1). */
export const folderRequestSchema = z.object({
  name: z.string().transform(tidyText).pipe(z.string().min(1).max(FOLDER_NAME_MAX)),
});

/** `PATCH /api/subscriptions/:id`: at least one field; a blank title means "use the feed's". */
export const updateSubscriptionRequestSchema = z
  .object({
    title: z
      .string()
      .transform(tidyText)
      .pipe(z.string().max(SUBSCRIPTION_TITLE_MAX))
      .transform((t) => (t === '' ? null : t))
      .nullable()
      .optional(),
    folderId: z.string().min(1).max(64).nullable().optional(),
  })
  .refine((v) => v.title !== undefined || v.folderId !== undefined, {
    message: 'Provide title or folderId',
  });

/** TID-078: the slug of an active system topic; unknown and retired slugs are rejected. */
const topicSlugSchema = z.string().max(64).refine(isTopicSlug, { message: 'Unknown topic' });

/** `GET /api/entries` query (spec 8.5). `state` is absent when the user's setting decides. */
export const entriesQuerySchema = z
  .object({
    view: z.enum(['all', 'folder', 'feed']),
    id: z.string().min(1).max(64).optional(),
    state: z.enum(['unread', 'all']).optional(),
    sort: z.enum(ENTRY_SORTS).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).max(200).optional(),
    topic: topicSlugSchema.optional(),
    /** TID-079: `only` lists the view's hidden and held articles. */
    hidden: z.literal('only').optional(),
    /** TID-086: `stories` asks for cards on unread All and folder lists (spec 8.5). Any other value is 400. */
    group: z.literal('stories').optional(),
  })
  .refine((q) => q.view === 'all' || q.id !== undefined, {
    message: 'id is required unless view=all',
    path: ['id'],
  })
  .refine((q) => q.topic === undefined || q.view === 'all', {
    message: 'topic is only allowed with view=all',
    path: ['topic'],
  })
  .refine((q) => q.hidden === undefined || (q.sort === undefined && q.topic === undefined), {
    message: 'hidden=only cannot be combined with sort or topic',
    path: ['hidden'],
  });

/** `GET /api/counts/hidden` query (spec 8.10): the view and its folder or subscription ID. */
export const hiddenCountQuerySchema = z
  .object({
    view: z.enum(['all', 'folder', 'feed']),
    id: z.string().min(1).max(64).optional(),
  })
  .refine((q) => q.view === 'all' || q.id !== undefined, {
    message: 'id is required unless view=all',
    path: ['id'],
  });

const hideScopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('all') }),
  z.strictObject({ kind: z.literal('folder'), id: z.string().min(1).max(64) }),
  z.strictObject({ kind: z.literal('feed'), id: z.string().min(1).max(64) }),
]);

const hideMatchSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('topic'), topic: topicSlugSchema }),
  z.strictObject({
    kind: z.literal('keyword'),
    // Trimmed, then 2 to 100 characters (code points) and no control characters (spec 8.10).
    text: z
      .string()
      .max(HIDE_KEYWORD_MAX * 8)
      .transform((t) => t.trim())
      .refine((t) => [...t].length >= HIDE_KEYWORD_MIN && [...t].length <= HIDE_KEYWORD_MAX, {
        message: `text must be ${HIDE_KEYWORD_MIN} to ${HIDE_KEYWORD_MAX} characters`,
      })
      .refine((t) => !hasControlChars(t), { message: 'text must not contain control characters' }),
    in: z.enum(['title', 'title_summary']),
  }),
]);

/** `POST /api/hide-rules` and `POST /api/hide-rules/preview` (spec 8.10, strict). */
export const hideRuleRequestSchema = z.strictObject({
  scope: hideScopeSchema,
  match: hideMatchSchema,
});

/** `POST /api/hide-rules`: the preview's body plus `restore`, which Undo sets (exempt from the daily cap, FR-HR-8). */
export const hideRuleCreateSchema = hideRuleRequestSchema.extend({
  restore: z.boolean().optional(),
});

/** `PATCH /api/hide-rules/:id`: at least one of the two. */
export const hideRulePatchSchema = z
  .strictObject({ scope: hideScopeSchema.optional(), match: hideMatchSchema.optional() })
  .refine((v) => v.scope !== undefined || v.match !== undefined, { message: 'Nothing to change' });

/**
 * `POST /api/search` body (spec 8.9, strict). `q` is NFKC-normalised, trimmed and whitespace-collapsed
 * before its length is checked (2 to 100 characters).
 */
export const searchRequestSchema = z
  .strictObject({
    q: z
      .string()
      .max(SEARCH_MAX_CHARS * 8)
      .transform((t) => t.normalize('NFKC').replace(/\s+/gu, ' ').trim())
      .refine((t) => [...t].length >= SEARCH_MIN_CHARS && [...t].length <= SEARCH_MAX_CHARS, {
        message: `q must be ${SEARCH_MIN_CHARS} to ${SEARCH_MAX_CHARS} characters`,
      }),
    view: z.enum(['all', 'folder', 'feed']),
    id: z.string().min(1).max(64).optional(),
    topic: topicSlugSchema.optional(),
  })
  .refine((q) => q.view === 'all' || q.id !== undefined, {
    message: 'id is required unless view=all',
    path: ['id'],
  })
  .refine((q) => q.topic === undefined || q.view === 'all', {
    message: 'topic is only allowed with view=all',
    path: ['topic'],
  });

const clip = (max: number) => (t: string) => cleanName(t, max);

const importFeedSchema = z.object({
  // Over-long or odd URLs are reported per feed as `invalid_url`, not by failing the request.
  xmlUrl: z.string().max(4096),
  title: z.string().transform(clip(SUBSCRIPTION_TITLE_MAX)).optional(),
  htmlUrl: z.string().max(4096).optional(),
});

/** `POST /api/import/opml` (spec 8.7): at most 100 feeds in total, folders given by name. */
export const importOpmlRequestSchema = z
  .object({
    folders: z
      .array(
        z.object({
          name: z.string().transform(clip(FOLDER_NAME_MAX)),
          feeds: z.array(importFeedSchema).max(IMPORT_CHUNK_SIZE),
        }),
      )
      .max(IMPORT_CHUNK_SIZE),
    feeds: z.array(importFeedSchema).max(IMPORT_CHUNK_SIZE),
  })
  .refine(
    (v) => v.feeds.length + v.folders.reduce((n, f) => n + f.feeds.length, 0) <= IMPORT_CHUNK_SIZE,
    {
      message: `At most ${IMPORT_CHUNK_SIZE} feeds per request`,
    },
  );

/** `PATCH /api/entries/:id` (spec 8.5). Unknown keys, including `isStarred` until M2, are rejected. */
export const patchEntryRequestSchema = z.object({ isRead: z.boolean() }).strict();

/** `POST /api/entries/:id/engagement` (spec 8.5, ADR 0018): one signal, strict. */
export const engagementRequestSchema = z.object({ kind: z.enum(['open', 'click']) }).strict();

/** `POST /api/entries/read-state` (spec 8.5): 1 to 1,000 IDs. */
export const readStateRequestSchema = z
  .object({
    entryIds: z.array(z.string().min(1).max(32)).min(1).max(READ_STATE_MAX_IDS),
    isRead: z.boolean(),
  })
  .strict();

/** `POST /api/entries/mark-all-read` (spec 8.5): `before` is an ISO timestamp, the list's `asOf`. */
export const markAllReadRequestSchema = z
  .object({
    view: z.enum(['all', 'folder', 'feed']),
    id: z.string().min(1).max(64).optional(),
    before: z
      .string()
      .max(40)
      .regex(/^[+-]?\d{4,6}-\d{2}-\d{2}T\d{2}:\d{2}/, 'before must be an ISO timestamp')
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'before must be an ISO timestamp' }),
    topic: topicSlugSchema.optional(),
  })
  .strict()
  .refine((q) => q.view === 'all' || q.id !== undefined, {
    message: 'id is required unless view=all',
    path: ['id'],
  })
  .refine((q) => q.topic === undefined || q.view === 'all', {
    message: 'topic is only allowed with view=all',
    path: ['topic'],
  });

/** TID-053. Any string up to 254 characters is well formed; the server trims and lower-cases before comparing. */
export const emailRequestSchema = z.object({ email: z.string().max(254) });
export const emailVerifyRequestSchema = z.object({ token: z.string().min(1).max(256) });

/** `PATCH /api/auth/passkeys/:id`: 1 to 64 characters after trimming. */
export const renamePasskeyRequestSchema = z.object({
  name: z.string().trim().min(1).max(PASSKEY_NAME_MAX),
});

/** `PATCH /api/me`: known settings keys only, so the stored document cannot grow junk (spec 6.2). */
export const userSettingsPatchSchema = z.strictObject({
  theme: z.enum(THEMES).optional(),
  unreadOnly: z.boolean().optional(),
  markReadOnOpen: z.boolean().optional(),
  markReadOnScroll: z.boolean().optional(),
  textSize: z.enum(TEXT_SIZES).optional(),
  hideReadFeeds: z.boolean().optional(),
  listSort: z.enum(ENTRY_SORTS).optional(),
  // TID-078: known active slugs, no repeats, at most one of each topic. The array replaces the stored one.
  topicChips: z
    .array(topicSlugSchema)
    .max(TOPIC_CHIPS_MAX)
    .refine((a) => new Set(a).size === a.length, { message: 'Topics must not repeat' })
    .optional(),
});

export const updateMeRequestSchema = z
  .strictObject({
    displayName: displayNameSchema.optional(),
    settings: userSettingsPatchSchema.optional(),
  })
  .refine((v) => v.displayName !== undefined || v.settings !== undefined, {
    message: 'Nothing to change',
  });
