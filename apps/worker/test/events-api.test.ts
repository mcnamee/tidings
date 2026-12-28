import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import type { EventResponse } from '@tidings/shared';
import {
  addEntry,
  call,
  EVENT,
  putInEvent,
  putInStory,
  reset,
  run,
  story,
  U1,
  U2,
} from './support/events-harness';
import { Db } from '../src/db';
import { loadEventMembers } from '../src/stories/events';
import { NOW } from './support/events-harness';

// TID-089 AC9: GET /api/events/:id.
beforeEach(reset);

const get = (user: string, id: number | string) =>
  call<EventResponse>(user, 'GET', `/api/events/${id}`);

describe('AC9: the developing-story API', () => {
  it('lists the caller’s visible articles newest first with a story’s reports adjacent, whether or not it is breaking', async () => {
    const ids = [];
    for (let i = 0; i < 6; i++) {
      ids.push(await addEntry({ feed: i % 2 ? 'aus' : 'world', title: `t${i}`, age: 100 + i }));
    }
    await putInEvent(EVENT, ids, { heading: 'Cuba' });
    await putInStory(900_001, ids[1]!, ids[4]!);
    await run(`UPDATE user_entries SET hidden = 1 WHERE entry_id = ${ids[5]}`);
    await run(`UPDATE user_entries SET is_read = 1 WHERE entry_id = ${ids[2]}`);
    const r = await get(U1, EVENT);
    expect(r.res.status).toBe(200);
    expect(r.json).toMatchObject({
      id: String(EVENT),
      heading: 'Cuba',
      unread: 4,
      total: 5,
      sources: 2,
    });
    expect(r.json.items.map((i) => i.id)).toEqual(
      [ids[0], ids[1], ids[4], ids[2], ids[3]].map(String),
    );
    expect(r.json.storyKeys).toEqual([null, 's1', 's1', null, null]);
  });

  it('caps at 200 and still reports the total', async () => {
    const ids = [];
    for (let i = 0; i < 205; i++) ids.push(await addEntry({ feed: 'world', title: `t${i}` }));
    await putInEvent(EVENT, ids);
    const r = await get(U1, EVENT);
    expect(r.json.items).toHaveLength(200);
    expect(r.json.total).toBe(205);
  });

  it('B asking for a developing story with no article of their own gets the same 404 as a missing one', async () => {
    await story(EVENT, 3, { seed: { users: [U1] } });
    const theirs = await get(U2, EVENT);
    const missing = await get(U2, 12345);
    const junk = await get(U2, 'abc');
    const float = await get(U2, '1.5');
    for (const r of [theirs, missing, junk, float]) expect(r.res.status).toBe(404);
    expect(theirs.json).toEqual(missing.json);
    expect(theirs.json).toEqual(junk.json);
  });

  it('reads at most 10 + 4 rows per member (66 members)', async () => {
    const ids = await story(EVENT, 66);
    const members = await loadEventMembers(new Db(env.DB), U1, [EVENT], NOW);
    console.log(`TID-089 AC9: ${ids.length} members read ${members.rowsRead} rows`);
    expect(members.rowsRead).toBeLessThanOrEqual(10 + 4 * ids.length);
  });
});
