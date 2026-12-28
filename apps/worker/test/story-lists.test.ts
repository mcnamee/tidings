import { beforeEach, describe, expect, it } from 'vitest';
import { decodeGroupedCursor } from '../src/db/cursor';
import { listRecommended } from '../src/recommend/rank';
import { encodeProfile, normalise } from '../src/recommend/vector';
import type { GroupedPage } from '../src/stories/lists';
import {
  addEntry,
  all,
  angle,
  articleIds,
  call,
  db,
  NOW,
  embed,
  entries,
  LABEL,
  pageAll,
  profileOn,
  putInStory,
  reset,
  run,
  shape,
  topic,
  U1,
  U2,
} from './support/story-harness';

const decodeGroupedCursorSafe = (c: string): boolean => {
  try {
    decodeGroupedCursor(c);
    return true;
  } catch {
    return false;
  }
};

// TID-086 AC6 to AC10 (ADR 0024 section 4, spec 8.5 and 8.6): grouped unread lists through the API.
// Seeded straight into D1 with story labels set by hand. The fixed clock is `NOW`, so `asOf` is `NOW`.
beforeEach(reset);

const ALL = 'view=all&state=unread&group=stories';

describe('AC6: the list API', () => {
  it('group accepts only "stories": anything else is 400 validation_failed', async () => {
    for (const bad of ['group=other', 'group=', 'group=stories,x', 'group=1']) {
      const r = await entries(U1, `view=all&state=unread&${bad}`);
      expect(r.status).toBe(400);
    }
  });

  it('is grouped on an unread All, topic and folder list, in both sorts', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100, topics: topic('sport') });
    const b = await addEntry({ feed: 'tech', title: 'b', age: 200, topics: topic('sport') });
    await putInStory(LABEL, a, b);
    await profileOn(U1);
    await embed(a, angle(0));
    await embed(b, angle(5));
    const cases = [
      'view=all',
      'view=all&topic=sport',
      'view=folder&id=f-world',
      'view=all&sort=recommended',
      'view=all&topic=sport&sort=recommended',
    ];
    for (const c of cases) {
      const r = await entries(U1, `${c}&state=unread&group=stories`);
      expect(r.status, c).toBe(200);
      expect(r.body.grouped, c).toBe(true);
    }
    // The tech feed is in no folder, so the folder list holds only the world article: a plain row.
    const folder = await entries(U1, 'view=folder&id=f-world&state=unread&group=stories');
    expect(shape(folder.body.items)).toEqual([`P${a}`]);
  });

  it('is not grouped on a feed view, on All articles (state=all) or in the hidden list, and then equals the ungrouped list', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'tech', title: 'b', age: 200 });
    await addEntry({ feed: 'world', title: 'c', age: 300, hidden: 1 });
    await putInStory(LABEL, a, b);
    for (const q of [
      'view=feed&id=sub-1&state=unread',
      'view=all&state=all',
      'view=all&hidden=only',
    ]) {
      const grouped = await entries(U1, `${q}&group=stories`);
      const plain = await entries(U1, q);
      expect(grouped.status, q).toBe(200);
      expect(grouped.body.grouped, q).toBe(false);
      expect(grouped.body.items, q).toEqual(plain.body.items);
      expect(grouped.body.items.every((i) => i.story === null)).toBe(true);
    }
  });

  it('without the parameter the response is unchanged apart from grouped: false and story: null', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'tech', title: 'b', age: 200 });
    await putInStory(LABEL, a, b);
    const r = await entries(U1, 'view=all&state=unread');
    expect(r.body.grouped).toBe(false);
    expect(shape(r.body.items)).toEqual([`P${a}`, `P${b}`]);
    for (const i of r.body.items) expect(i.story).toBeNull();
    expect(Object.keys(r.body).sort()).toEqual([
      'asOf',
      'breaking',
      'grouped',
      'items',
      'nextCursor',
      'sort',
    ]);
  });

  it('returns no story label and no other user’s entry ID anywhere in the JSON', async () => {
    const mine = await addEntry({ feed: 'world', title: 'mine', age: 100 });
    const mine2 = await addEntry({ feed: 'tech', title: 'mine 2', age: 200 });
    // A feed only B follows: B's own article joins the same story.
    const theirs = await addEntry({ feed: 'oz', title: 'theirs', age: 150, users: ['u2'] });
    await putInStory(LABEL, mine, mine2, theirs);
    const r = await entries(U1, ALL);
    expect(shape(r.body.items)).toEqual([`L${mine}[${mine2}]`]);
    const text = r.text;
    expect(text).not.toContain(String(LABEL));
    expect(text).not.toContain(`"${theirs}"`);
    expect(text).not.toMatch(/story_?id/i);
    // The only key with "story" in it is the card's own.
    expect([...text.matchAll(/"(\w*[Ss]tory\w*)"/g)].map((m) => m[1])).toEqual(['story', 'story']);
  });
});

describe('AC7: cards', () => {
  it('a story with 3 qualifying members is one item: the newest as lead, the others newest first', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const d = await addEntry({ feed: 'f1', title: 'd', age: 150 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 200 });
    const c = await addEntry({ feed: 'tech', title: 'c', age: 300 });
    await putInStory(LABEL, a, b, c);
    const r = await entries(U1, ALL);
    expect(shape(r.body.items)).toEqual([`L${a}[${b},${c}]`, `P${d}`]);
    const lead = r.body.items[0]!;
    expect(lead.story?.members.every((m) => m.story === null)).toBe(true);
    expect(lead.feedTitle).toBe('BBC World');
    expect(lead.story?.members.map((m) => m.feedTitle)).toEqual(['ABC Australia', 'Tech']);
    expect(lead.story?.members.map((m) => m.isRead)).toEqual([false, false]);
  });

  it('with Recommended the lead is the best-scored member and the others follow in score order', async () => {
    await profileOn(U1);
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 }); // newest, weakest match
    const b = await addEntry({ feed: 'aus', title: 'b', age: 200 }); // best match
    const c = await addEntry({ feed: 'tech', title: 'c', age: 300 });
    const d = await addEntry({ feed: 'f1', title: 'd', age: 150 }); // alone, unrelated
    await putInStory(LABEL, a, b, c);
    await embed(a, angle(40));
    await embed(b, angle(0));
    await embed(c, angle(10));
    await embed(d, angle(80));
    const r = await entries(U1, `${ALL}&sort=recommended`);
    expect(r.body.sort).toBe('recommended');
    expect(r.body.grouped).toBe(true);
    expect(shape(r.body.items)).toEqual([`L${b}[${c},${a}]`, `P${d}`]);
  });

  it('in a folder, members from feeds outside the folder are not panels', async () => {
    await run("UPDATE subscriptions SET folder_id = 'f-world' WHERE id = 'sub-5'");
    const w = await addEntry({ feed: 'world', title: 'w', age: 100 });
    const o = await addEntry({ feed: 'other', title: 'o', age: 200 });
    const outside = await addEntry({ feed: 'aus', title: 'x', age: 300 });
    await putInStory(LABEL, w, o, outside);
    const folder = await entries(U1, 'view=folder&id=f-world&state=unread&group=stories');
    expect(shape(folder.body.items)).toEqual([`L${w}[${o}]`]);
    // In All the same story is one card of three.
    const all3 = await entries(U1, ALL);
    expect(shape(all3.body.items)).toEqual([`L${w}[${o},${outside}]`]);
  });

  it('with a topic chip, members without that topic are not panels', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100, topics: topic('sport') });
    const b = await addEntry({
      feed: 'aus',
      title: 'b',
      age: 200,
      topics: topic('sport', 'world-news'),
    });
    const c = await addEntry({ feed: 'tech', title: 'c', age: 300, topics: topic('world-news') });
    await putInStory(LABEL, a, b, c);
    const sport = await entries(U1, `${ALL}&topic=sport`);
    expect(shape(sport.body.items)).toEqual([`L${a}[${b}]`]);
    const news = await entries(U1, `${ALL}&topic=world-news`);
    expect(shape(news.body.items)).toEqual([`L${b}[${c}]`]);
  });

  it('a story with one qualifying member is a plain row with story: null', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'tech', title: 'b', age: 200, read: true });
    await putInStory(LABEL, a, b);
    const r = await entries(U1, ALL);
    expect(shape(r.body.items)).toEqual([`P${a}`]);
    expect(r.body.items[0]?.story).toBeNull();
  });

  it('a story seeded past the cap with 12 qualifying members gives a card of 10 and 2 plain rows', async () => {
    const feeds = ['world', 'aus', 'f1', 'oz', 'other', 'tech'] as const;
    const ids: number[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await addEntry({ feed: feeds[i % feeds.length]!, title: `m${i}`, age: 100 + i }));
    }
    await putInStory(LABEL, ...ids);
    const r = await entries(U1, ALL);
    expect(r.body.items).toHaveLength(3);
    expect(shape(r.body.items)).toEqual([
      `L${ids[0]}[${ids.slice(1, 10).join(',')}]`,
      `P${ids[10]}`,
      `P${ids[11]}`,
    ]);
  });

  it('a page of limit=50 returns at most 50 items, each card counting once', async () => {
    const stories: number[][] = [];
    for (let s = 0; s < 30; s++) {
      const x = await addEntry({ feed: 'world', title: `s${s}a`, age: 1000 + s * 10 });
      const y = await addEntry({ feed: 'tech', title: `s${s}b`, age: 1005 + s * 10 });
      await putInStory(LABEL + s, x, y);
      stories.push([x, y]);
    }
    for (let i = 0; i < 60; i++) await addEntry({ feed: 'aus', title: `p${i}`, age: 5000 + i });
    const r = await entries(U1, `${ALL}&limit=50`);
    expect(r.body.items).toHaveLength(50);
    expect(r.body.items.filter((i) => i.story).length).toBe(30);
    expect(articleIds(r.body.items).length).toBe(50 + 30);
    expect(r.body.nextCursor).not.toBeNull();
  });
});

describe('AC8: hidden and held articles', () => {
  it('a story with a hidden and a held member shows a plain row for the visible one, and a card once they are released', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 200, hidden: 1 });
    const c = await addEntry({ feed: 'tech', title: 'c', age: 300, hidden: 2 });
    await putInStory(LABEL, a, b, c);
    for (const q of [ALL, 'view=folder&id=f-world&state=unread&group=stories']) {
      const r = await entries(U1, q);
      expect(shape(r.body.items), q).toEqual([`P${a}`]);
    }
    // Hidden and held rows never appear as panels in a topic list or either sort.
    expect(shape((await entries(U1, `${ALL}&topic=sport`)).body.items)).toEqual([]);
    await profileOn(U1);
    expect(shape((await entries(U1, `${ALL}&sort=recommended`)).body.items)).toEqual([`P${a}`]);

    await run('UPDATE user_entries SET hidden = 0 WHERE entry_id IN (?, ?)', b, c);
    expect(shape((await entries(U1, ALL)).body.items)).toEqual([`L${a}[${b},${c}]`]);
  });

  it('a rule created and deleted through the API hides and brings back the panel', async () => {
    const a = await addEntry({ feed: 'world', title: 'Budget one', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'Sport two', age: 200 });
    const c = await addEntry({ feed: 'tech', title: 'Budget three', age: 300 });
    await putInStory(LABEL, a, b, c);
    const made = await call<{ rule: { id: string } }>(U1, 'POST', '/api/hide-rules', {
      scope: { kind: 'all' },
      match: { kind: 'keyword', text: 'Sport', in: 'title' },
    });
    expect(made.res.status).toBe(201);
    expect(shape((await entries(U1, ALL)).body.items)).toEqual([`L${a}[${c}]`]);
    const gone = await call(U1, 'DELETE', `/api/hide-rules/${made.json.rule.id}`);
    expect(gone.res.status).toBe(200);
    expect(shape((await entries(U1, ALL)).body.items)).toEqual([`L${a}[${b},${c}]`]);
  });
});

describe('AC9: cross-feed duplicates', () => {
  it('a story whose root is a copy that was not linked for the user still forms a card from the user’s own articles', async () => {
    // The root (entry 1) is a duplicate copy that exists only for another user; this user has no row for it.
    const root = await addEntry({ feed: 'oz', title: 'root', age: 400, users: ['u2'] });
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 200 });
    await putInStory(root, root, a, b);
    expect(
      await all('SELECT 1 FROM user_entries WHERE user_id = ? AND entry_id = ?', U1, root),
    ).toEqual([]);
    const r = await entries(U1, ALL);
    expect(shape(r.body.items)).toEqual([`L${a}[${b}]`]);
    expect(articleIds(r.body.items)).not.toContain(String(root));
  });
});

describe('AC10: paging never repeats or skips', () => {
  /** 30 stories of 2 to 4 articles and 100 plain ones, interleaved by age. */
  async function seed() {
    const feeds = ['world', 'aus', 'f1', 'oz', 'other', 'tech'] as const;
    let age = 100;
    const expected: string[] = [];
    for (let s = 0; s < 30; s++) {
      const size = 2 + (s % 3);
      const ids: number[] = [];
      for (let m = 0; m < size; m++) {
        ids.push(
          await addEntry({
            feed: feeds[m]!,
            title: `s${s}m${m}`,
            age: (age += 7),
            topics: topic('sport'),
          }),
        );
      }
      await putInStory(LABEL + s, ...ids);
      expected.push(...ids.map(String));
      for (let p = 0; p < 3; p++) {
        expected.push(
          String(
            await addEntry({
              feed: 'tech',
              title: `p${s}-${p}`,
              age: (age += 5),
              topics: topic('sport'),
            }),
          ),
        );
      }
    }
    for (let p = 0; p < 10; p++) {
      expected.push(
        String(
          await addEntry({ feed: 'aus', title: `x${p}`, age: (age += 5), topics: topic('sport') }),
        ),
      );
    }
    return expected;
  }

  const setups: [string, string, (() => Promise<void>) | undefined][] = [
    ['All, newest first', ALL, undefined],
    ['a folder, newest first', 'view=folder&id=f-world&state=unread&group=stories', undefined],
    ['a topic list', `${ALL}&topic=sport`, undefined],
    ['All, Recommended', `${ALL}&sort=recommended`, () => profileOn(U1)],
  ];

  it.each(setups)(
    'every qualifying article exactly once over 4 pages of 25: %s',
    async (_name, q, prep) => {
      await prep?.();
      const every = await seed();
      if (q.includes('sort=recommended')) {
        // Give every article an embedding so the ranking is by similarity, not by age alone.
        for (const id of every)
          await embed(Number(id), angle((Number(id) * 7) % 90, 1 + (Number(id) % 3)));
      }
      if (q.includes('folder'))
        await run("UPDATE subscriptions SET folder_id = 'f-world' WHERE user_id = 'u1'");
      const pages = await pageAll(U1, q, 25);
      const seen = pages.flatMap((p) => articleIds(p.items));
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen.slice().sort()).toEqual(every.slice().sort());
      expect(pages.length).toBeGreaterThanOrEqual(4);
      expect(pages.at(-1)?.nextCursor).toBeNull();
      for (const p of pages) expect(p.items.length).toBeLessThanOrEqual(25);
      // A card counts once: pages hold up to 25 items but more articles.
      expect(seen.length).toBeGreaterThan(pages.flatMap((p) => p.items).length);
    },
  );

  it('Recommended pages across the boundary between the ranked part and the newest-first part, with no repeat and no gap', async () => {
    const every = await seed();
    for (const id of every)
      await embed(Number(id), angle((Number(id) * 7) % 90, 1 + (Number(id) % 3)));
    const profile = encodeProfile(normalise(angle(0)));
    const seen: string[] = [];
    let cursor: string | null = null;
    let phase2 = false;
    for (let n = 0; n < 40; n++) {
      const page: GroupedPage = await listRecommended(db, U1, {
        view: 'all',
        limit: 25,
        cursor,
        profile,
        now: NOW,
        group: true,
        candidateLimit: 80,
      });
      for (const g of page.items) {
        seen.push(String(g.row.entry_id), ...g.members.map((m) => String(m.entry_id)));
      }
      cursor = page.nextCursor;
      if (cursor === null) break;
      if (!phase2 && decodeGroupedCursorSafe(cursor)) phase2 = true;
    }
    expect(phase2).toBe(true);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.slice().sort()).toEqual(every.slice().sort());
  });

  async function pagingWith(
    q: string,
    prep: () => Promise<void>,
    mutate: (every: string[], pages: Awaited<ReturnType<typeof pageAll>>) => Promise<void>,
  ) {
    await prep();
    const every = await seed();
    let first = true;
    const pages = await pageAll(U1, q, 25, async (n, got) => {
      if (n === 0 && first) {
        first = false;
        await mutate(every, got);
      }
    });
    return { every, pages };
  }
  const NOP = async () => undefined;

  it('a lead already served that is marked read between pages changes nothing for the pages that follow', async () => {
    const { every, pages } = await pagingWith(ALL, NOP, async (_e, got) => {
      const lead = got[0]!.items.find((i) => i.story)!;
      await run(
        'UPDATE user_entries SET is_read = 1, read_at = ? WHERE entry_id = ?',
        1_800_000_100,
        Number(lead.id),
      );
    });
    const seen = pages.flatMap((p) => articleIds(p.items));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.slice().sort()).toEqual(every.slice().sort());
  });

  it('a panel already served that is marked read between pages changes nothing', async () => {
    const { every, pages } = await pagingWith(ALL, NOP, async (_e, got) => {
      const card = got[0]!.items.find((i) => i.story)!;
      await run(
        'UPDATE user_entries SET is_read = 1, read_at = ? WHERE entry_id = ?',
        1_800_000_100,
        Number(card.story!.members[0]!.id),
      );
    });
    const seen = pages.flatMap((p) => articleIds(p.items));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.slice().sort()).toEqual(every.slice().sort());
  });

  it('a new member of a story not yet reached arrives: it is not shown and does not hide that story', async () => {
    let arrived = 0;
    const { every, pages } = await pagingWith(ALL, NOP, async () => {
      // The oldest story (label LABEL + 29) gets a member fetched after the list's asOf, older by publication.
      arrived = await addEntry({ feed: 'f1', title: 'late', age: 90_000 });
      await run('UPDATE entries SET fetched_at = ? WHERE id = ?', 1_800_000_500, arrived);
      await putInStory(LABEL + 29, arrived);
    });
    const seen = pages.flatMap((p) => articleIds(p.items));
    expect(new Set(seen).size).toBe(seen.length);
    // Everything that was there at the start is shown once; the arrival is a plain row at most, never a panel.
    for (const id of every) expect(seen).toContain(id);
    const panelOf = pages
      .flatMap((p) => p.items)
      .filter((i) => i.story?.members.some((m) => m.id === String(arrived)));
    expect(panelOf).toEqual([]);
    expect(pages.flatMap((p) => p.items).find((i) => i.story)).toBeDefined();
  });

  it('a new member of a story already served arrives: it is not shown as a panel, and the card is unchanged', async () => {
    let arrived = 0;
    const { every, pages } = await pagingWith(ALL, NOP, async () => {
      arrived = await addEntry({ feed: 'f1', title: 'late joiner', age: 1 });
      await run('UPDATE entries SET fetched_at = ? WHERE id = ?', 1_800_000_500, arrived);
      await putInStory(LABEL, arrived);
    });
    const seen = pages.flatMap((p) => articleIds(p.items));
    expect(seen.filter((id) => id === String(arrived)).length).toBeLessThanOrEqual(1);
    for (const id of every) expect(seen).toContain(id);
    const first = pages[0]!.items.find((i) => i.story)!;
    expect(first.story!.members.map((m) => m.id)).not.toContain(String(arrived));
  });

  it('a page that stops at the scan limit returns a non-null cursor, so the client keeps paging', async () => {
    // 3 stories of 10 and nothing else: a page of 2 items scans 5 rows, uses 1 card and ends short or on a skip.
    const feeds = ['world', 'aus', 'f1', 'oz', 'other', 'tech'] as const;
    for (let s = 0; s < 3; s++) {
      const ids: number[] = [];
      for (let m = 0; m < 10; m++) {
        ids.push(
          await addEntry({ feed: feeds[m % 6]!, title: `s${s}m${m}`, age: 100 + s * 100 + m }),
        );
      }
      await putInStory(LABEL + s, ...ids);
    }
    const first = await entries(U1, `${ALL}&limit=2`);
    expect(first.body.items.length).toBeLessThanOrEqual(2);
    expect(first.body.nextCursor).not.toBeNull();
    const pages = await pageAll(U1, ALL, 2);
    const seen = pages.flatMap((p) => articleIds(p.items));
    expect(seen).toHaveLength(30);
    expect(new Set(seen).size).toBe(30);
  });

  it('a grouped request with an ungrouped cursor, and the reverse, is 400', async () => {
    const six: number[] = [];
    for (let i = 0; i < 6; i++)
      six.push(await addEntry({ feed: 'world', title: `p${i}`, age: 100 + i }));
    const ungrouped = await entries(U1, 'view=all&state=unread&limit=2');
    const grouped = await entries(U1, `${ALL}&limit=2`);
    expect(ungrouped.body.nextCursor).not.toBeNull();
    expect(grouped.body.nextCursor).not.toBeNull();
    expect((await entries(U1, `${ALL}&limit=2&cursor=${ungrouped.body.nextCursor}`)).status).toBe(
      400,
    );
    expect(
      (await entries(U1, `view=all&state=unread&limit=2&cursor=${grouped.body.nextCursor}`)).status,
    ).toBe(400);
    // The same for the Recommended cursor.
    await profileOn(U1);
    for (const [i, id] of six.entries()) await embed(id, angle(i * 5));
    const rg = await entries(U1, `${ALL}&sort=recommended&limit=2`);
    const ru = await entries(U1, 'view=all&state=unread&sort=recommended&limit=2');
    expect(rg.body.nextCursor).not.toBeNull();
    expect(ru.body.nextCursor).not.toBeNull();
    expect(
      (await entries(U1, `${ALL}&sort=recommended&limit=2&cursor=${ru.body.nextCursor}`)).status,
    ).toBe(400);
    expect(
      (
        await entries(
          U1,
          `view=all&state=unread&sort=recommended&limit=2&cursor=${rg.body.nextCursor}`,
        )
      ).status,
    ).toBe(400);
  });
});

describe('AC14: isolation', () => {
  it('A’s card holds only A’s articles, whatever B follows, hides or has read', async () => {
    const a1 = await addEntry({ feed: 'world', title: 'a1', age: 100 });
    const a2 = await addEntry({ feed: 'tech', title: 'a2', age: 200 });
    // B follows the same feeds and also a feed A does not (the story spans it); B has read one of them.
    const b1 = await addEntry({ feed: 'world', title: 'b1', age: 150, users: ['u2'] });
    const b2 = await addEntry({ feed: 'oz', title: 'b2', age: 250, users: ['u2'], read: true });
    await run('DELETE FROM subscriptions WHERE user_id = ? AND feed_id = 4', U1);
    await putInStory(LABEL, a1, a2, b1, b2);
    const forA = await entries(U1, ALL);
    expect(shape(forA.body.items)).toEqual([`L${a1}[${a2}]`]);
    expect(forA.text).not.toContain(`"${b1}"`);
    expect(forA.text).not.toContain(`"${b2}"`);
    // B's hide rule or read state never changes A's card.
    await run('UPDATE user_entries SET hidden = 1 WHERE user_id = ? AND entry_id = ?', U2, b1);
    await run(
      'UPDATE user_entries SET is_read = 1, read_at = 1 WHERE user_id = ? AND entry_id = ?',
      U2,
      b1,
    );
    expect(shape((await entries(U1, ALL)).body.items)).toEqual([`L${a1}[${a2}]`]);
    // And B's own list holds only B's articles.
    const forB = await entries(U2, ALL);
    expect(forB.text).not.toContain(`"${a1}"`);
    expect(forB.text).not.toContain(`"${a2}"`);
  });

  it('the group step is not involved in lists: a list reads and writes nothing in user_entries', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'tech', title: 'b', age: 200 });
    await putInStory(LABEL, a, b);
    const before = await all(
      'SELECT user_id, entry_id, is_read, hidden FROM user_entries ORDER BY 1, 2',
    );
    await entries(U1, ALL);
    await profileOn(U1);
    await entries(U1, `${ALL}&sort=recommended`);
    expect(
      await all('SELECT user_id, entry_id, is_read, hidden FROM user_entries ORDER BY 1, 2'),
    ).toEqual(before);
  });

  it('B asking for A’s folder or subscription with group=stories gets 404 not_found, as without it', async () => {
    for (const q of ['view=folder&id=f-world', 'view=feed&id=sub-1']) {
      const grouped = await call(U2, 'GET', `/api/entries?${q}&state=unread&group=stories`);
      const plain = await call(U2, 'GET', `/api/entries?${q}&state=unread`);
      expect(grouped.res.status).toBe(404);
      expect(grouped.json).toEqual(plain.json);
    }
  });
});
