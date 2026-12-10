/**
 * The tag step (TID-077, ADR 0021, spec 7.9): gives each recent untagged article up to 3 topics from
 * the system list, in its own invocation, outside any user request and outside the refresh.
 *
 * It is separate from the embed step on purpose (ADR 0021 amendment): embedding stays every minute, so
 * the Recommended order never waits for tagging, and tagging runs as an hourly batch that finds its
 * own work. The work list is "recent entries whose `topics` is NULL and that are linked to
 * someone (read or unread, so a filter with read articles shown still finds them)", read with a primary-key range scan, so no queue rows are written and the only write per
 * article is the one `UPDATE entries SET topics`. One model call tags up to 20 articles (the fixed
 * prompt part is the bulk of a call's cost). Past the daily neuron cap, or when the call fails, an
 * article with an embedding gets one topic by cosine against the topic vectors. Every statement is
 * parameterised, and model output is only ever parsed as integers.
 *
 * When it runs (TID-087, ADR 0025): a gate in every dispatcher tick starts a prompt run once the oldest
 * untagged article is {@link TAG_MIN_AGE_S} old and either {@link TAG_BATCH} are waiting or it has
 * waited {@link TAG_MAX_WAIT_S}; the hourly sweep and a backlog flag still run the full step.
 */
import { TOPICS, TOPICS_VERSION } from '@tidings/shared';
import type { AiBinding } from '../../env';
import { Db, sql, type Meta, type Statement } from '../db';
import { tagEvaluateStatement } from '../hide/rules';
import {
  addUsageStatements,
  readDailyUsage,
  DAILY_TOKEN_CAP,
  estimateTokens,
  type Embedder,
} from './embed';
import {
  buildTagPrompt,
  packTopics,
  parseTagAnswer,
  SOURCE_EMBEDDING,
  SOURCE_MODEL,
  type TagPrompt,
} from './topics';
import { DIMS, decodeEmbedding, encodeEmbedding } from './vector';

export const TAG_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
/** Articles per model call. Validated at 20 in docs/testing/topic-tagging-2026-11-26 (AC3). */
export const TAG_BATCH = 20;
/** Calls (and so batches of 20) one run may make: 200 articles. Keeps a run under the 50-query limit. */
export const TAG_MAX_BATCHES = 10;
/** Neurons that must be left under the cap before an upgrade pass starts (about one batch). */
export const TAG_UPGRADE_MIN_ROOM = 100;
/** How far back the work list looks: the newest this many entry IDs (IDs are dense: about 11 days at 450 a day, all of what the owner keeps unpurged at first, so a backlog or a day past the cap is caught up). */
export const TAG_LOOKBACK_IDS = 5_000;
/** UTC minute of the hourly run, clear of the :17 maintenance run. */
export const TAG_FLUSH_MINUTE = 41;
/** A prompt run waits until the oldest waiting article is this old (s): the embed step has stored its vector (TID-087, ADR 0025). */
export const TAG_MIN_AGE_S = 120;
/** ...and until either TAG_BATCH are waiting or the oldest has waited this long (s), so fetches share one call (Q27: 600). */
export const TAG_MAX_WAIT_S = 600;
/** How many entry IDs above the marker the gate and a prompt run look at (a primary-key range). */
export const TAG_GATE_IDS = 200;
/** Neurons per UTC day tagging may spend: 80% of the free 10,000 (owner decision 2026-11-26; measured use is about 2,000 on a normal day, the cap matters for catch-ups). With the embed cap (1,500) the two stay under the 10,000 free. */
export const TAG_DAILY_NEURON_CAP = 8_000;
/** Workers AI price for the model: neurons per million input and output tokens (spec 9.1). */
export const TAG_NEURONS_PER_M_INPUT = 26_668;
export const TAG_NEURONS_PER_M_OUTPUT = 204_805;
export const TAG_TIMEOUT_MS = 30_000;
/** `rate_limits` keys: the day's tag spend, and "more work is waiting" (so the next minute runs again). */
export const TAG_SPEND_KEY = 'ai:tag';
export const TAG_MORE_KEY = 'ai:tagmore';
/** `rate_limits` key whose `count` is the highest entry ID the last tag run covered (the gate's marker). */
export const TAG_SEEN_KEY = 'ai:tagseen';
const DAY = 86_400;

export interface TagResult {
  /** The model's raw text answer. Parsed, never stored or logged. */
  text: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}
export type Tagger = (prompt: TagPrompt) => Promise<TagResult>;

/** Production tagger over the Workers AI binding. Throws on a malformed answer. */
export function workersAiTagger(ai: AiBinding): Tagger {
  return async (p) => {
    const out = (await ai.run(TAG_MODEL, {
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user },
      ],
      max_tokens: p.maxTokens,
      temperature: 0,
    })) as { response?: unknown; usage?: TagResult['usage'] } | null;
    if (typeof out?.response !== 'string') throw new Error('unexpected Workers AI tag response');
    return { text: out.response, usage: out.usage };
  };
}

/** Neurons for a number of input and output tokens, at the model's price. */
export const tagNeurons = (inputTokens: number, outputTokens: number): number =>
  (inputTokens * TAG_NEURONS_PER_M_INPUT + outputTokens * TAG_NEURONS_PER_M_OUTPUT) / 1_000_000;

/**
 * The most a call can cost: prompt characters divided by 3 as input tokens (an over-estimate) plus
 * `max_tokens` as output tokens.
 */
export const tagUpperBound = (p: TagPrompt): number =>
  tagNeurons(Math.ceil((p.system.length + p.user.length) / 3), p.maxTokens);

/** What a finished call is charged: its `usage` when both counts are present, else the upper bound. */
export function tagCharge(result: TagResult | null, p: TagPrompt): number {
  const u = result?.usage;
  if (
    u &&
    Number.isFinite(u.prompt_tokens) &&
    Number.isFinite(u.completion_tokens) &&
    (u.prompt_tokens as number) >= 0 &&
    (u.completion_tokens as number) >= 0
  ) {
    return tagNeurons(u.prompt_tokens as number, u.completion_tokens as number);
  }
  return tagUpperBound(p);
}

const dayStart = (now: number): number => now - (now % DAY);

/** Upsert that adds to a per-UTC-day counter and resets it on a new day (as the embed counters do). */
function addToCounter(key: string, now: number, n: number): Statement {
  return sql(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start = excluded.window_start
                    THEN rate_limits.count + excluded.count ELSE excluded.count END,
       window_start = excluded.window_start`,
    key,
    dayStart(now),
    Math.ceil(n),
  );
}

/** Why a run started: the gate (`prompt`), the hourly minute (`sweep`) or a flagged backlog (`backlog`). */
export type TagTrigger = 'prompt' | 'sweep' | 'backlog';

export interface TagSummary {
  trigger: TagTrigger;
  /** Entries found waiting this run. */
  entries: number;
  /** Model calls made. */
  calls: number;
  tagModel: number;
  tagFallback: number;
  /** Entries left NULL (no valid answer and no embedding, or the fallback was unavailable). */
  untagged: number;
  /** Neurons added to `ai:tag` this run, rounded up per call. */
  neuronsCharged: number;
  /** True when the run stopped at its limit with more waiting, so the next minute runs again. */
  more: boolean;
  rowsWritten: number;
  rowsRead: number;
  /** Fallback tags replaced by the model's in the upgrade pass. */
  upgraded: number;
  /** Seconds from the oldest newly tagged entry's `fetched_at` to the start of the run; null when none was tagged. */
  oldestWaitS: number | null;
}

export interface TagDeps {
  db: Db;
  tagger: Tagger;
  /** For the topic vectors only. Null when the fallback can't embed. */
  embedder: Embedder | null;
  /** Milliseconds, like `Date.now`. */
  clock: () => number;
  /** Resolves after `ms`; tests pass a fake. Default `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  /** False turns the upgrade pass off (tests of the new-entry path). Default on. */
  upgrade?: boolean;
  /** Why this run started. A prompt run reads only entries above the marker and never upgrades. Default `sweep`. */
  trigger?: TagTrigger;
  /** Neurons per UTC day the step may spend. Default {@link TAG_DAILY_NEURON_CAP}; tests lower it. */
  dailyCap?: number;
}

const written = (m: Meta): number => Number(m.rows_written ?? 0);
const readRows = (m: Meta): number => Number(m.rows_read ?? 0);

class TagTimeout extends Error {}

async function withTimeout<T>(p: Promise<T>, ms: number, sleep: (ms: number) => Promise<void>) {
  let done = false;
  const timer = sleep(ms).then(() => {
    if (!done) throw new TagTimeout('tag call timed out');
    return undefined as never;
  });
  try {
    return await Promise.race([p, timer]);
  } finally {
    done = true;
  }
}

interface Candidate {
  id: number;
  title: string | null;
  summary: string | null;
  fetched_at: number;
}

/** The part of the work list that is read: IDs above `afterId` and within `range` of the newest. */
export interface TagRange {
  afterId?: number;
  range?: number;
}

/** The untagged, linked, non-purged, not-empty entries above the marker: shared by the work list and the gate probe. */
const UNTAGGED_IN_RANGE = `e.id > MAX(?1, (SELECT MAX(id) FROM entries) - ?2)
          AND e.topics IS NULL AND e.purged_at IS NULL
          AND (COALESCE(e.title, '') <> '' OR COALESCE(e.summary, '') <> '')
          AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id)`;

/**
 * Recent entries that are untagged, linked to some user (read or not), not purged and have text, newest
 * first. A primary-key range over the newest {@link TAG_LOOKBACK_IDS} IDs: bounded reads, no index.
 */
export async function findUntagged(db: Db, limit: number, r: TagRange = {}) {
  return db.all<Candidate>(
    sql(
      `SELECT e.id, e.title, e.summary, e.fetched_at FROM entries e
        WHERE ${UNTAGGED_IN_RANGE}
        ORDER BY e.id DESC LIMIT ?3`,
      r.afterId ?? 0,
      r.range ?? TAG_LOOKBACK_IDS,
      limit,
    ),
  );
}

/**
 * Recent entries tagged only by the embedding fallback (source 2), newest first: the upgrade pass
 * re-tags them with the model when the day's cap has room left after new entries. Same bounded
 * primary-key range as {@link findUntagged}.
 */
export async function findFallbackTagged(db: Db, limit: number) {
  return db.all<Candidate>(
    sql(
      `SELECT e.id, e.title, e.summary, e.fetched_at FROM entries e
        WHERE e.id > (SELECT MAX(id) FROM entries) - ?1
          AND e.topics IS NOT NULL AND ((e.topics >> 24) & 3) = ?3 AND e.purged_at IS NULL
          AND (COALESCE(e.title, '') <> '' OR COALESCE(e.summary, '') <> '')
          AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id)
        ORDER BY e.id DESC LIMIT ?2`,
      TAG_LOOKBACK_IDS,
      limit,
      SOURCE_EMBEDDING,
    ),
  );
}

export type TopicVectors = { id: number; vec: Float32Array }[];

/**
 * The topic vectors, recomputed (one embed call of the plain descriptions) when a row is missing or
 * older than {@link TOPICS_VERSION}. Null when they are not available (embed budget spent, no
 * embedder, or the call failed): the fallback is then skipped and those entries stay untagged.
 */
async function loadTopicVectors(
  deps: TagDeps,
  now: number,
  out: TagSummary,
): Promise<TopicVectors | null> {
  const { db } = deps;
  const read = await db.all<{ topic_id: number; version: number; vec: string }>(
    sql('SELECT topic_id, version, vec FROM topic_vectors'),
  );
  out.rowsRead += readRows(read.meta);
  const byId = new Map(read.rows.map((r) => [r.topic_id, r]));
  const current = () => TOPICS.every((t) => (byId.get(t.id)?.version ?? 0) >= TOPICS_VERSION);

  if (!current() && deps.embedder) {
    const usage = await readDailyUsage(db, now);
    if (usage.tokens < DAILY_TOKEN_CAP) {
      try {
        const texts = TOPICS.map((t) => t.description);
        const vectors = await deps.embedder(texts);
        if (vectors.length !== texts.length || vectors.some((v) => v.length !== DIMS)) {
          throw new Error('wrong embeddings');
        }
        const rows = TOPICS.map((t, i) => [
          t.id,
          TOPICS_VERSION,
          encodeEmbedding(vectors[i] as number[]),
        ]);
        const results = await db.batch([
          sql(
            `INSERT OR REPLACE INTO topic_vectors (topic_id, version, vec)
             SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]')
               FROM json_each(?) j`,
            JSON.stringify(rows),
          ),
          // The embed budget pays for these (about 2 neurons); no entries are counted.
          ...addUsageStatements(now, estimateTokens(texts), 0),
        ]);
        out.rowsWritten += results.reduce((n, r) => n + written(r.meta), 0);
        for (const r of rows) {
          byId.set(r[0] as number, {
            topic_id: r[0] as number,
            version: TOPICS_VERSION,
            vec: r[2] as string,
          });
        }
      } catch {
        // Keep whatever is stored; this run just has no fallback.
      }
    }
  }
  const vectors: TopicVectors = [];
  for (const t of TOPICS) {
    const row = byId.get(t.id);
    const v = row && row.version >= TOPICS_VERSION ? decodeEmbedding(row.vec) : null;
    if (v) vectors.push({ id: t.id, vec: v });
  }
  return vectors.length === TOPICS.length ? vectors : null;
}

/** The topic with the highest cosine (both are unit length, so a dot product; 4 accumulators for speed). */
export function nearestTopic(entry: Float32Array, topics: TopicVectors): number {
  let best = topics[0]?.id ?? 0;
  let bestScore = -Infinity;
  for (const t of topics) {
    const v = t.vec;
    let a = 0;
    let b = 0;
    let c = 0;
    let d = 0;
    for (let i = 0; i < DIMS; i += 4) {
      a += (entry[i] as number) * (v[i] as number);
      b += (entry[i + 1] as number) * (v[i + 1] as number);
      c += (entry[i + 2] as number) * (v[i + 2] as number);
      d += (entry[i + 3] as number) * (v[i + 3] as number);
    }
    const dot = a + b + c + d;
    if (dot > bestScore) {
      bestScore = dot;
      best = t.id;
    }
  }
  return best;
}

async function readMoreFlag(db: Db): Promise<boolean> {
  const row = await db.first<{ count: number }>(
    sql('SELECT count FROM rate_limits WHERE key = ?', TAG_MORE_KEY),
  );
  return (row?.count ?? 0) > 0;
}

/**
 * One bounded run: up to {@link TAG_MAX_BATCHES} batches of {@link TAG_BATCH}, newest first. Each batch
 * is one model call when today's tag budget covers its upper bound (else, or when the call fails or
 * times out, the embedding fallback) and one D1 batch holding one `UPDATE` for the batch and the
 * `ai:tag` counter.
 */
export async function runTagPending(deps: TagDeps): Promise<TagSummary> {
  const { db } = deps;
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = Math.floor(deps.clock() / 1000);
  const trigger = deps.trigger ?? 'sweep';
  const prompt = trigger === 'prompt';
  const cap = deps.dailyCap ?? TAG_DAILY_NEURON_CAP;
  const out: TagSummary = {
    trigger,
    entries: 0,
    calls: 0,
    tagModel: 0,
    tagFallback: 0,
    untagged: 0,
    neuronsCharged: 0,
    more: false,
    rowsWritten: 0,
    rowsRead: 0,
    upgraded: 0,
    oldestWaitS: null,
  };

  // Mark the entries this run covers before any model call (ADR 0025): the gate then finds nothing due,
  // so an overlapping tick can't send the same articles in a second call, and an article the run can't
  // tag never makes the gate fire again (the hourly sweep retries it).
  const claim = await claimMarker(db, now, prompt, out);
  if (claim === null) return out;

  const limit = TAG_BATCH * TAG_MAX_BATCHES;
  const found = await findUntagged(
    db,
    limit + 1,
    prompt ? { afterId: claim.previous, range: TAG_GATE_IDS } : {},
  );
  out.rowsRead += readRows(found.meta);
  const candidates = found.rows.slice(0, limit);
  out.entries = candidates.length;
  // A prompt run can't see IDs further back than its range: more may be waiting then too (as at the limit).
  out.more = found.rows.length > limit || (prompt && claim.previous < claim.newest - TAG_GATE_IDS);
  let oldestFetched: number | null = null;

  const spentRow =
    candidates.length > 0 || deps.upgrade !== false
      ? await db.first<{ count: number; window_start: number }>(
          sql('SELECT count, window_start FROM rate_limits WHERE key = ?', TAG_SPEND_KEY),
        )
      : null;
  let spent = spentRow && spentRow.window_start === dayStart(now) ? spentRow.count : 0;
  let modelWorks = true;
  let vectors: TopicVectors | null | undefined;

  /**
   * Tags `list` in batches of TAG_BATCH. New entries (`upgrade` false) fall back to the embedding
   * when the model is unavailable; an upgrade only ever replaces a fallback tag with the model's,
   * and stops at the first batch the cap can't cover.
   */
  async function tagChunks(list: Candidate[], upgrade: boolean): Promise<void> {
    for (let b = 0; b < list.length; b += TAG_BATCH) {
      const chunk = list.slice(b, b + TAG_BATCH);
      const prompt = buildTagPrompt(chunk);
      let answers = new Map<number, number[]>();
      let charge = 0;
      let called = false;

      if (modelWorks && spent + tagUpperBound(prompt) <= cap) {
        called = true;
        out.calls++;
        try {
          const result = await withTimeout(deps.tagger(prompt), TAG_TIMEOUT_MS, sleep);
          answers = parseTagAnswer(result.text, chunk.length);
          charge = tagCharge(result, prompt);
        } catch (err) {
          // No later call this run. A timeout may still have cost the upper bound; a thrown error not.
          modelWorks = false;
          charge = err instanceof TagTimeout ? tagUpperBound(prompt) : 0;
        }
      } else if (upgrade) {
        return;
      }

      // Entries with no valid line (or no call at all) get one topic from the embedding, if any.
      const updates: [number, number][] = [];
      const needFallback: Candidate[] = [];
      chunk.forEach((c, i) => {
        const ids = answers.get(i + 1);
        if (ids === undefined) {
          if (!upgrade) needFallback.push(c);
        } else {
          updates.push([c.id, packTopics(ids, SOURCE_MODEL)]);
          if (upgrade) out.upgraded++;
          else {
            out.tagModel++;
            oldestFetched = Math.min(oldestFetched ?? c.fetched_at, c.fetched_at);
          }
        }
      });
      if (needFallback.length > 0) {
        if (vectors === undefined) vectors = await loadTopicVectors(deps, now, out);
        const embeddings = vectors
          ? await db.all<{ entry_id: number; vec: string }>(
              sql(
                'SELECT entry_id, vec FROM entry_embeddings WHERE entry_id IN (SELECT value FROM json_each(?))',
                JSON.stringify(needFallback.map((c) => c.id)),
              ),
            )
          : null;
        if (embeddings) out.rowsRead += readRows(embeddings.meta);
        const vecById = new Map((embeddings?.rows ?? []).map((r) => [r.entry_id, r.vec]));
        for (const c of needFallback) {
          const e = vectors ? decodeEmbedding(vecById.get(c.id)) : null;
          if (vectors && e) {
            updates.push([c.id, packTopics([nearestTopic(e, vectors)], SOURCE_EMBEDDING)]);
            out.tagFallback++;
            oldestFetched = Math.min(oldestFetched ?? c.fetched_at, c.fetched_at);
          } else {
            out.untagged++;
          }
        }
      }

      const statements: Statement[] = [];
      if (updates.length > 0) {
        // The guard makes an overlapping run harmless: a new entry is only written while it is
        // still untagged, and an upgrade only while it still holds a fallback tag.
        statements.push(
          sql(
            `UPDATE entries SET topics = j.v
               FROM (SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS v
                       FROM json_each(?)) j
              WHERE entries.id = j.id AND ${
                upgrade
                  ? `entries.topics IS NOT NULL AND ((entries.topics >> 24) & 3) = ${SOURCE_EMBEDDING}`
                  : 'entries.topics IS NULL'
              }`,
            JSON.stringify(updates),
          ),
          // TID-079 (spec 7.10 path 2): the same batch re-evaluates every user's row of these entries, so
          // held articles are released and an upgraded fallback tag is applied.
          tagEvaluateStatement(updates.map((u) => u[0])),
        );
      }
      if (called && charge > 0) {
        statements.push(addToCounter(TAG_SPEND_KEY, now, charge));
        spent += Math.ceil(charge);
        out.neuronsCharged += Math.ceil(charge);
      }
      if (statements.length > 0) {
        const results = await db.batch(statements);
        out.rowsWritten += results.reduce((n, r) => n + written(r.meta), 0);
      }
    }
  }

  await tagChunks(candidates, false);

  // Upgrade pass: with no backlog of new entries and room under the cap for at least one batch,
  // replace recent fallback tags with the model's, newest first, up to one run's worth.
  if (
    deps.upgrade !== false &&
    !prompt &&
    !out.more &&
    out.tagFallback === 0 &&
    modelWorks &&
    spent + TAG_UPGRADE_MIN_ROOM <= cap
  ) {
    const fallback = await findFallbackTagged(db, limit);
    out.rowsRead += readRows(fallback.meta);
    await tagChunks(fallback.rows, true);
  }

  out.oldestWaitS = oldestFetched === null ? null : Math.max(0, now - oldestFetched);

  // Remember whether work is waiting, so the next minute's tick runs again (written only on a change).
  // Only when this run made progress: entries that can't be tagged (no valid answer, no embedding)
  // must not keep a backlog flag, and so a run every minute, alive.
  out.more = out.more && out.tagModel + out.tagFallback > 0;
  const was = await readMoreFlag(db);
  if (was !== out.more) {
    out.rowsWritten += written(
      await db.run(
        sql(
          `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
           ON CONFLICT (key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start`,
          TAG_MORE_KEY,
          now,
          out.more ? 1 : 0,
        ),
      ),
    );
  }
  return out;
}

/**
 * Moves the `ai:tagseen` marker to the newest entry ID and returns the marker it replaced (0 when
 * there was none) with the newest ID, or null when the run has nothing to do: no entries, a prompt run
 * with nothing above the marker, or another run moved the marker first. A prompt run claims with a
 * compare-and-set, so two overlapping ticks can't both take the same articles; a sweep or backlog run
 * reads the whole range anyway and just sets it.
 */
async function claimMarker(
  db: Db,
  now: number,
  prompt: boolean,
  out: TagSummary,
): Promise<{ previous: number; newest: number } | null> {
  const read = await db.all<{ newest: number | null; seen: number | null }>(
    sql(
      'SELECT (SELECT MAX(id) FROM entries) AS newest, (SELECT count FROM rate_limits WHERE key = ?) AS seen',
      TAG_SEEN_KEY,
    ),
  );
  out.rowsRead += readRows(read.meta);
  const row = read.rows[0];
  const newest = row?.newest ?? null;
  if (newest === null) return null;
  const seen = row?.seen ?? null;
  const previous = seen ?? 0;
  if (prompt && newest <= previous) return null;
  // A sweep or backlog run that finds the marker already there writes nothing.
  if (!prompt && seen === newest) return { previous, newest };
  let meta: Meta;
  if (!prompt) {
    meta = await db.run(
      sql(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
         ON CONFLICT (key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start`,
        TAG_SEEN_KEY,
        now,
        newest,
      ),
    );
  } else if (seen === null) {
    meta = await db.run(
      sql(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
         ON CONFLICT (key) DO NOTHING`,
        TAG_SEEN_KEY,
        now,
        newest,
      ),
    );
  } else {
    meta = await db.run(
      sql(
        'UPDATE rate_limits SET count = ?1, window_start = ?2 WHERE key = ?3 AND count = ?4',
        newest,
        now,
        TAG_SEEN_KEY,
        seen,
      ),
    );
  }
  out.rowsWritten += written(meta);
  if (prompt && Number(meta.changes ?? 0) === 0) return null;
  return { previous, newest };
}

/**
 * Whether the dispatcher should run the tag step now, and why (ADR 0025). Minute 41 is the hourly sweep
 * and reads nothing. Otherwise one statement reads the backlog flag and the marker, and when there is no
 * backlog one probe counts the untagged linked entries above the marker (a primary-key range of at
 * most {@link TAG_GATE_IDS} IDs) and finds the oldest. A prompt run is due when the oldest is at least
 * {@link TAG_MIN_AGE_S} old and either {@link TAG_BATCH} are waiting or it has waited
 * {@link TAG_MAX_WAIT_S}. Null when nothing is due. The caller checks the `AI` binding first. `meter`, when
 * given, collects the rows read and written (D1 meta), for tests.
 */
export async function tagTrigger(
  db: Db,
  nowMs: number,
  meter?: { rowsRead: number; rowsWritten: number },
): Promise<TagTrigger | null> {
  if (new Date(nowMs).getUTCMinutes() === TAG_FLUSH_MINUTE) return 'sweep';
  const { rows, meta } = await db.all<{ key: string; count: number }>(
    sql('SELECT key, count FROM rate_limits WHERE key IN (?, ?)', TAG_MORE_KEY, TAG_SEEN_KEY),
  );
  if (meter) {
    meter.rowsRead += readRows(meta);
    meter.rowsWritten += written(meta);
  }
  const count = (key: string) => rows.find((r) => r.key === key)?.count ?? 0;
  if (count(TAG_MORE_KEY) > 0) return 'backlog';
  const probed = await db.all<{ n: number; oldest: number | null }>(
    sql(
      `SELECT COUNT(*) AS n, MIN(e.fetched_at) AS oldest FROM entries e WHERE ${UNTAGGED_IN_RANGE}`,
      count(TAG_SEEN_KEY),
      TAG_GATE_IDS,
    ),
  );
  if (meter) {
    meter.rowsRead += readRows(probed.meta);
    meter.rowsWritten += written(probed.meta);
  }
  const probe = probed.rows[0];
  if (!probe || probe.n < 1 || probe.oldest === null) return null;
  const age = Math.floor(nowMs / 1000) - probe.oldest;
  if (age < TAG_MIN_AGE_S) return null;
  return probe.n >= TAG_BATCH || age >= TAG_MAX_WAIT_S ? 'prompt' : null;
}
