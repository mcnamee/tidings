import { beforeEach, describe, expect, it } from 'vitest';
import {
  HIDE_HOLD_RELEASE_S,
  HOLD_UNTIL_TAGGED,
  lowerAscii,
  topicIdOfSlug,
  type HideMatch,
} from '@tidings/shared';
import { linkNewestStatements } from '../src/db/subscriptions';
import { applyStatement, releaseStatement, tagEvaluateStatement } from '../src/hide/rules';
import { all, db, FEEDS, NOW, reset, run, topic, U1, U2 } from './support/hide-harness';

// TID-079 AC17 (unit): the visibility expression, one table of cases run through every write path:
// link (a new subscription's first link, the same statement the refresh uses), tag, apply and release.
beforeEach(reset);

type RuleSpec = {
  scope: 'all' | 'f-world' | 'f-aus' | 'oz' | 'world';
  match: HideMatch;
  user?: string;
};
const kw = (text: string, inn: 'title' | 'title_summary' = 'title'): HideMatch => ({
  kind: 'keyword',
  text,
  in: inn,
});
const tp = (slug: string): HideMatch => ({ kind: 'topic', topic: slug });

interface Case {
  name: string;
  rules: RuleSpec[];
  feed?: 'world' | 'oz' | 'aus' | 'f1';
  title: string;
  summary?: string;
  /** The entry's topics at link and apply time (null = untagged). */
  topics: number | null;
  /** Its topics once the tag step has run (default: unchanged). */
  tagged?: number;
  /** Expected value on each path. `apply` and `release` start from the link value. */
  link: 0 | 1 | 2;
  apply: 0 | 1 | 2;
  tag: 0 | 1 | 2;
  release: 0 | 1 | 2;
}

const CASES: Case[] = [
  {
    name: 'keyword in the title hides',
    rules: [{ scope: 'oz', match: kw('[QLD]') }],
    feed: 'oz',
    title: 'Free Pizza [QLD]',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'keywords are case-insensitive for A to Z',
    rules: [{ scope: 'oz', match: kw('[QLD]') }],
    feed: 'oz',
    title: 'Cheap fuel [qld]',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'the stored pattern is lower-cased, so a lower-case keyword matches an upper-case title',
    rules: [{ scope: 'oz', match: kw('[qld]') }],
    feed: 'oz',
    title: 'FUEL [QLD]',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'a different state tag and a bare word do not match',
    rules: [{ scope: 'oz', match: kw('[QLD]') }],
    feed: 'oz',
    title: 'Lego [NSW] and QLD-wide',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'a summary-only match needs title or summary',
    rules: [{ scope: 'oz', match: kw('[QLD]') }],
    feed: 'oz',
    title: 'Deal',
    summary: 'only in [QLD] here',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'title or summary matches the summary',
    rules: [{ scope: 'oz', match: kw('[QLD]', 'title_summary') }],
    feed: 'oz',
    title: 'Deal',
    summary: 'only in [QLD] here',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: '% is a literal, not a wildcard',
    rules: [{ scope: 'all', match: kw('100%') }],
    feed: 'oz',
    title: '100% off',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: '% does not match arbitrary text',
    rules: [{ scope: 'all', match: kw('100%') }],
    feed: 'oz',
    title: '1000 things',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: '_ is a literal, not a single-character wildcard',
    rules: [{ scope: 'all', match: kw('a_b') }],
    feed: 'oz',
    title: 'axb and a_b',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: '_ does not match another character',
    rules: [{ scope: 'all', match: kw('a_b') }],
    feed: 'oz',
    title: 'axb',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: '[VIC] brackets are literal, not a character class',
    rules: [{ scope: 'all', match: kw('[VIC]') }],
    feed: 'oz',
    title: 'Pizza [VIC]',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: '[VIC] is not a character class matching V, I or C',
    rules: [{ scope: 'all', match: kw('[VIC]') }],
    feed: 'oz',
    title: 'VIC CIV',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: '* is a literal',
    rules: [{ scope: 'all', match: kw('a*b') }],
    feed: 'oz',
    title: 'a*b',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: '* is not a glob',
    rules: [{ scope: 'all', match: kw('a*b') }],
    feed: 'oz',
    title: 'axxb',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'a topic rule hides an article tagged with it in the first slot',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: topic('sport'),
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'a topic rule hides an article tagged with it in the second slot',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: topic('world-news', 'sport'),
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'a topic rule hides an article tagged with it in the third slot',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: topic('world-news', 'ukraine-russia', 'sport'),
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'a topic rule leaves an article with other topics visible',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: topic('world-news'),
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'tagged with no topic is visible',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: topic(),
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'untagged in a topic rule’s scope is held at link; apply keeps it held; tag decides it (hidden)',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: null,
    tagged: topic('sport'),
    link: 2,
    apply: 2,
    tag: 1,
    release: 0,
  },
  {
    name: 'untagged in a topic rule’s scope is held at link; tag shows it when the topic is another one',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: null,
    tagged: topic('world-news'),
    link: 2,
    apply: 2,
    tag: 0,
    release: 0,
  },
  {
    name: 'untagged and tagged "no topic" by the tag step is shown',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'world',
    title: 'T',
    topics: null,
    tagged: topic(),
    link: 2,
    apply: 2,
    tag: 0,
    release: 0,
  },
  {
    name: 'a topic rule on the whole library holds every untagged article',
    rules: [{ scope: 'all', match: tp('sport') }],
    feed: 'oz',
    title: 'T',
    topics: null,
    tagged: topic('sport'),
    link: 2,
    apply: 2,
    tag: 1,
    release: 0,
  },
  {
    name: 'untagged outside a topic rule’s scope is never held',
    rules: [{ scope: 'f-world', match: tp('sport') }],
    feed: 'aus',
    title: 'T',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'an article in a feed with only keyword rules is never held',
    rules: [{ scope: 'oz', match: kw('[QLD]') }],
    feed: 'oz',
    title: 'Pizza',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'a keyword match wins over a hold: hidden at link, not held',
    rules: [
      { scope: 'f-world', match: tp('sport') },
      { scope: 'f-world', match: kw('Cricket') },
    ],
    feed: 'world',
    title: 'Cricket',
    topics: null,
    tagged: topic('world-news'),
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
  {
    name: 'a folder rule does not reach another folder’s feed',
    rules: [{ scope: 'f-aus', match: kw('Cricket') }],
    feed: 'world',
    title: 'Cricket',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'a feed rule does not reach another feed',
    rules: [{ scope: 'world', match: kw('Cricket') }],
    feed: 'aus',
    title: 'Cricket',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'another user’s rule never applies',
    rules: [{ scope: 'all', match: kw('Cricket'), user: U2 }],
    feed: 'world',
    title: 'Cricket',
    topics: null,
    link: 0,
    apply: 0,
    tag: 0,
    release: 0,
  },
  {
    name: 'a rule on All feeds applies to every feed',
    rules: [{ scope: 'all', match: kw('Sponsored') }],
    feed: 'f1',
    title: 'Sponsored post',
    topics: null,
    link: 1,
    apply: 1,
    tag: 1,
    release: 1,
  },
];

async function insertRules(rules: RuleSpec[]): Promise<void> {
  let n = 0;
  for (const r of rules) {
    const user = r.user ?? U1;
    const sub = r.scope === 'oz' ? 'sub-4' : r.scope === 'world' ? 'sub-1' : null;
    const folder =
      r.scope === 'f-world' || r.scope === 'f-aus'
        ? user === U1
          ? r.scope
          : `b-${r.scope}`
        : null;
    const m = r.match;
    await run(
      `INSERT INTO hide_rules (id, user_id, subscription_id, folder_id, kind, topic_id, pattern, pattern_lc, field, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `rule-${n}`,
      user,
      user === U1 ? sub : sub ? `b-${sub}` : null,
      folder,
      m.kind,
      m.kind === 'topic' ? topicIdOfSlug(m.topic) : null,
      m.kind === 'keyword' ? m.text : null,
      m.kind === 'keyword' ? lowerAscii(m.text) : null,
      m.kind === 'keyword' ? m.in : null,
      n++,
    );
  }
}

async function insertEntry(c: Case, hidden: number): Promise<number> {
  const feed = FEEDS[c.feed ?? 'world'];
  await run(
    `INSERT INTO entries (id, feed_id, guid_hash, url, title, summary, topics, published_at, fetched_at)
     VALUES (1, ?, 'g1', 'https://x.example.com/1', ?, ?, ?, ?, ?)`,
    feed.id,
    c.title,
    c.summary ?? null,
    c.topics,
    NOW - 100,
    NOW - 100,
  );
  if (hidden >= 0) {
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 1, ?, ?, 0, ?)',
      U1,
      feed.id,
      NOW - 100,
      hidden,
    );
  }
  return 1;
}
const hiddenNow = async () =>
  (
    await all<{ hidden: number }>(
      "SELECT hidden FROM user_entries WHERE user_id = 'u1' AND entry_id = 1",
    )
  )[0]?.hidden;

describe('AC17: the visibility expression, one table of cases through every write path', () => {
  // The Q24 switch: with holding off, "held" expectations become 0 and nothing else changes.
  const held = (v: number) => (HOLD_UNTIL_TAGGED ? v : v === 2 ? 0 : v);

  for (const c of CASES) {
    it(`link: ${c.name}`, async () => {
      await insertRules(c.rules);
      await insertEntry(c, -1);
      const feed = FEEDS[c.feed ?? 'world'];
      // A new subscription's first link: the statement `createSubscription` uses for the newest entries.
      const sid = feed.id;
      await db.batch(
        linkNewestStatements({
          userId: U1,
          subscriptionId: `sub-${sid}`,
          feedUrl: `https://feed${sid}.example.com/rss`,
          now: NOW,
          jitterS: 0,
        }),
      );
      expect(await hiddenNow()).toBe(held(c.link));
    });

    it(`apply: ${c.name}`, async () => {
      await insertRules(c.rules);
      await insertEntry(c, held(c.link));
      await db.batch([applyStatement(U1, [{ kind: 'all' }])]);
      expect(await hiddenNow()).toBe(held(c.apply));
    });

    it(`tag: ${c.name}`, async () => {
      await insertRules(c.rules);
      await insertEntry(c, held(c.link));
      if (c.tagged !== undefined) await run('UPDATE entries SET topics = ? WHERE id = 1', c.tagged);
      await db.batch([tagEvaluateStatement([1])]);
      expect(await hiddenNow()).toBe(held(c.tag));
    });

    it(`release: ${c.name}`, async () => {
      await insertRules(c.rules);
      await insertEntry(c, held(c.link));
      await db.batch([releaseStatement(NOW)]);
      // Release applies keyword rules only (holding not allowed, the entry is untagged): a held row is
      // decided now; a row that was not held is left as it was only if it is still untagged-visible.
      const expected = c.topics === null ? held(c.release) : held(c.link);
      expect(await hiddenNow()).toBe(expected);
    });
  }

  it('every path writes only rows whose value changes (a repeat writes nothing)', async () => {
    await insertRules([{ scope: 'oz', match: kw('[QLD]') }]);
    await insertEntry({ ...CASES[0]!, topics: null }, 0);
    const first = (await db.batch([applyStatement(U1, [{ kind: 'all' }])]))[0]!;
    expect(first.results).toHaveLength(1);
    const again = (await db.batch([applyStatement(U1, [{ kind: 'all' }])]))[0]!;
    expect(again.results).toHaveLength(0);
    expect(again.meta.rows_written).toBe(0);
    expect((await db.batch([tagEvaluateStatement([1])]))[0]!.meta.rows_written).toBe(0);
    expect((await db.batch([releaseStatement(NOW)]))[0]!.meta.rows_written).toBe(0);
  });

  it('release leaves rows that are not yet old enough, and only touches held rows', async () => {
    await insertRules([{ scope: 'f-world', match: tp('sport') }]);
    await insertEntry({ ...CASES[0]!, feed: 'world', title: 'T', topics: null }, 2);
    await run('UPDATE entries SET fetched_at = ? WHERE id = 1', NOW - 10);
    await db.batch([releaseStatement(NOW - HIDE_HOLD_RELEASE_S)]);
    expect(await hiddenNow()).toBe(2);
    await db.batch([releaseStatement(NOW)]);
    expect(await hiddenNow()).toBe(0);
  });
});

describe('the keyword helper', () => {
  it('lower-cases A to Z only, like SQLite’s lower()', () => {
    expect(lowerAscii('[QLD] ÉCOLE Straße')).toBe('[qld] École straße');
  });
  it('agrees with SQL lower() on the same text', async () => {
    for (const t of ['[QLD]', 'ÉCOLE', 'Straße', 'ǅ ŁÓDŹ', 'ΑΒΓ abc']) {
      const row = await all<{ l: string }>('SELECT lower(?) AS l', t);
      expect(row[0]?.l).toBe(lowerAscii(t));
    }
  });
});

describe('the Q24 switch', () => {
  it('is a single constant: with it on (the owner’s answer), holding is on', () => {
    expect(HOLD_UNTIL_TAGGED).toBe(true);
  });
});
