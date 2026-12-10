import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import arrivalsJson from './fixtures/arrivals-2026-12-09.json?raw';
import { sql } from '../src/db';
import type { Embedder } from '../src/recommend/embed';
import {
  TAG_DAILY_NEURON_CAP,
  TAG_SPEND_KEY,
  runTagPending,
  tagTrigger,
  type Tagger,
} from '../src/recommend/tag';
import { DIMS, encodeEmbedding } from '../src/recommend/vector';
import { db, resetData, seedFeed } from './support/refresh-harness';

// TID-087 AC10: a replay of a day of arrivals through the real gate and the real tag step, one dispatcher
// tick a minute for 1,440 minutes. The fixture is per-minute counts of new linked entries (counts only; see
// its `description`: shaped by the 2026-12-09 production figures in ADR 0025, not an export). The fake
// tagger charges `usage` of 830 + 48n input and 8n output tokens per call, as measured for the real prompt.

interface Arrivals {
  entries: number;
  minutes: [number, number][];
}
const arrivals = JSON.parse(arrivalsJson) as Arrivals;
const DAY0 = Date.UTC(2026, 11, 9) / 1000;
const unit = Array.from({ length: DIMS }, () => 1 / Math.sqrt(DIMS));
const vec = encodeEmbedding(unit);
const embedder: Embedder = async (texts) => texts.map(() => unit);

/** The per-minute counts scaled to `total` entries (running remainder, so the sum is exact). */
function scaled(total: number): Map<number, number> {
  const out = new Map<number, number>();
  const factor = total / arrivals.entries;
  let carried = 0;
  let given = 0;
  for (const [minute, count] of arrivals.minutes) {
    carried += count * factor;
    const n = Math.floor(carried) - given;
    if (n > 0) out.set(minute, n);
    given += n;
  }
  return out;
}

interface Replay {
  calls: number;
  callSizes: number[];
  spent: number;
  entries: number;
  tagModel: number;
  tagFallback: number;
  untagged: number;
  waits: number[];
  runs: Record<string, number>;
}

async function replay(total: number, dailyCap?: number): Promise<Replay> {
  const byMinute = scaled(total);
  const callSizes: number[] = [];
  const tagger: Tagger = async (p) => {
    const n = p.user.split('\n').length;
    callSizes.push(n);
    return {
      text: Array.from({ length: n }, (_, i) => `${i + 1}: 13`).join('\n'),
      usage: { prompt_tokens: 830 + 48 * n, completion_tokens: 8 * n },
    };
  };
  const out: Replay = {
    calls: 0,
    callSizes,
    spent: 0,
    entries: 0,
    tagModel: 0,
    tagFallback: 0,
    untagged: 0,
    waits: [],
    runs: { prompt: 0, sweep: 0, backlog: 0 },
  };
  // The day's 1,440 ticks, then 16 quiet ticks (the next day: nothing arrives) so the last arrivals are
  // tagged too. The day's figures are taken before those.
  let atMidnight: { spent: number; calls: number } | null = null;
  for (let minute = 0; minute < 1440 + 16; minute++) {
    if (minute === 1440) atMidnight = { spent: await spentNow(), calls: out.calls };
    const now = DAY0 + minute * 60;
    const n = byMinute.get(minute) ?? 0;
    if (n > 0) {
      const before =
        (await db.first<{ m: number | null }>(sql('SELECT MAX(id) AS m FROM entries')))?.m ?? 0;
      await db.run(
        sql(
          `INSERT INTO entries (feed_id, guid_hash, title, summary, published_at, fetched_at)
           SELECT 1, 'g-' || ?1 || '-' || j.value, 'Article ' || ?1 || ' ' || j.value, 'About it', ?1, ?1
             FROM json_each(?2) j`,
          now,
          JSON.stringify(Array.from({ length: n }, (_, i) => i)),
        ),
      );
      await db.run(
        sql(
          `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at)
           SELECT 'u1', e.id, e.feed_id, e.published_at FROM entries e WHERE e.id > ?`,
          before,
        ),
      );
      if (dailyCap !== undefined) {
        // The embed step has stored the vectors by now, so the fallback has something to use.
        await db.run(
          sql(
            'INSERT INTO entry_embeddings (entry_id, vec) SELECT id, ? FROM entries WHERE id > ?',
            vec,
            before,
          ),
        );
      }
    }
    const trigger = await tagTrigger(db, now * 1000);
    if (!trigger) continue;
    out.runs[trigger] = (out.runs[trigger] ?? 0) + 1;
    const summary = await runTagPending({
      db,
      tagger,
      embedder,
      clock: () => now * 1000,
      sleep: () => new Promise<void>(() => undefined),
      trigger,
      dailyCap,
    });
    out.entries += summary.entries;
    out.tagModel += summary.tagModel;
    out.tagFallback += summary.tagFallback;
    out.untagged += summary.untagged;
    out.calls += summary.calls;
    if (trigger === 'prompt' && summary.oldestWaitS !== null) out.waits.push(summary.oldestWaitS);
  }
  out.spent = atMidnight?.spent ?? 0;
  out.calls = atMidnight?.calls ?? out.calls;
  return out;
}

beforeEach(async () => {
  await resetData();
  await env.DB.exec('DELETE FROM rate_limits');
  await env.DB.exec('DELETE FROM entry_embeddings');
  await env.DB.exec('DELETE FROM topic_vectors');
  await seedFeed({ id: 1 });
});

describe('AC10: neurons over a simulated day', () => {
  it('the fixture is a day of about 477 entries in 250 arrival minutes', () => {
    expect(arrivals.entries).toBe(477);
    expect(arrivals.minutes).toHaveLength(250);
    expect(arrivals.minutes.reduce((n, [, c]) => n + c, 0)).toBe(477);
    expect([...scaled(800).values()].reduce((a, b) => a + b, 0)).toBe(800);
  });

  it('477 entries: at most 110 model calls and at most 4,000 neurons, every entry tagged, each within 12 minutes', async () => {
    const r = await replay(477);
    console.log(
      `TID-087 AC10 (477 entries): ${r.calls} calls, ${r.spent} neurons (${((r.spent / TAG_DAILY_NEURON_CAP) * 100).toFixed(1)}% of cap), runs ${JSON.stringify(r.runs)}, mean call size ${(r.callSizes.reduce((a, b) => a + b, 0) / r.callSizes.length).toFixed(1)}, longest wait ${Math.max(...r.waits)} s`,
    );
    expect(r.entries).toBe(477);
    expect(r.tagModel).toBe(477);
    expect(r.untagged).toBe(0);
    expect(r.calls).toBeLessThanOrEqual(110);
    expect(r.spent).toBeLessThanOrEqual(4_000);
    expect(r.waits.length).toBeGreaterThan(0);
    expect(Math.max(...r.waits)).toBeLessThanOrEqual(720);
    expect(await untaggedCount()).toBe(0);
  }, 120_000);

  it('arrivals scaled to 800 entries: at most 5,500 neurons', async () => {
    const r = await replay(800);
    console.log(
      `TID-087 AC10 (800 entries): ${r.calls} calls, ${r.spent} neurons (${((r.spent / TAG_DAILY_NEURON_CAP) * 100).toFixed(1)}% of cap), runs ${JSON.stringify(r.runs)}, longest wait ${Math.max(...r.waits)} s`,
    );
    expect(r.entries).toBe(800);
    expect(r.spent).toBeLessThanOrEqual(5_500);
    expect(await untaggedCount()).toBe(0);
  }, 120_000);

  it('with the cap at 1,000, no call starts once spent + upper bound would pass it and the rest use the fallback', async () => {
    const r = await replay(477, 1_000);
    console.log(
      `TID-087 AC10 (cap 1,000): ${r.calls} calls, ${r.spent} neurons, ${r.tagModel} model tags, ${r.tagFallback} fallback tags`,
    );
    expect(r.spent).toBeLessThanOrEqual(1_000);
    expect(r.tagFallback).toBeGreaterThan(0);
    expect(r.tagModel + r.tagFallback).toBe(477);
    expect(r.untagged).toBe(0);
    expect(await untaggedCount()).toBe(0);
  }, 120_000);
});

async function spentNow(): Promise<number> {
  const row = await db.first<{ count: number }>(
    sql('SELECT count FROM rate_limits WHERE key = ?', TAG_SPEND_KEY),
  );
  return row?.count ?? 0;
}

async function untaggedCount(): Promise<number> {
  return (
    (await db.first<{ n: number }>(sql('SELECT COUNT(*) AS n FROM entries WHERE topics IS NULL')))
      ?.n ?? -1
  );
}
