import { describe, expect, it } from 'vitest';
import { headlineKeyText, urlKeyText } from './dedup-keys';

// QA round 3 (TID-061, ADR 0017): extra equivalence and non-equivalence cases for the two dedup keys.

describe('TID-061 AC1: every tracking parameter the ADR lists is ignored, in any case', () => {
  const base = 'https://news.example.com/world/story-1';
  const want = urlKeyText(base);
  it.each([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'utm_anything_new',
    'at_medium',
    'at_campaign',
    'ocid',
    'cmpid',
    'fbclid',
    'gclid',
    'mc_cid',
    'mc_eid',
    'igshid',
    'xtor',
    'ns_source',
    'ns_mchannel',
    'ns_campaign',
    'ns_linkname',
  ])('AC1: ?%s=... does not change the key', (param) => {
    expect(urlKeyText(`${base}?${param}=abc`)).toBe(want);
    expect(urlKeyText(`${base}?${param.toUpperCase()}=abc&${param}=def`)).toBe(want);
    expect(urlKeyText(`${base}/?x=1&${param}=abc`)).toBe(urlKeyText(`${base}?x=1`));
  });

  it('AC1: scheme, www, a default port, a fragment and repeated trailing slashes do not matter', () => {
    for (const v of [
      'HTTP://WWW.News.Example.com/world/story-1',
      'https://news.example.com:443/world/story-1',
      'http://news.example.com:80/world/story-1',
      'https://news.example.com/world/story-1///',
      'https://news.example.com/world/story-1#section-2',
      'https://news.example.com/world/story-1/?',
    ]) {
      expect(urlKeyText(v), v).toBe(want);
    }
  });

  it('AC1: different articles never share a key', () => {
    const keys = new Set(
      [
        'https://news.example.com/world/story-1',
        'https://news.example.com/world/story-2',
        'https://news.example.com/world/Story-1', // path is case sensitive
        'https://news.example.com/world/story-1?id=1',
        'https://news.example.com/world/story-1?id=2',
        'https://other.example.com/world/story-1',
        'https://news.example.com:8443/world/story-1',
      ].map((u) => urlKeyText(u)),
    );
    expect(keys.size).toBe(7);
  });

  it('AC1: hostile links give no key and never throw', () => {
    for (const v of [
      'javascript:alert(1)',
      'data:text/html,hello',
      'file:///etc/passwd',
      'ftp://x.example.com/a',
      'http://',
      'https://',
      '//news.example.com/a',
      '/relative/path',
      '',
      ' ',
      'https://exa mple.com/a',
    ]) {
      expect(() => urlKeyText(v), v).not.toThrow();
    }
    for (const v of ['javascript:alert(1)', 'data:text/html,hello', 'file:///etc/passwd', '']) {
      expect(urlKeyText(v), v).toBeNull();
    }
  });
});

describe('TID-061 AC2: headline folding', () => {
  const same = (a: string, b: string) =>
    expect(headlineKeyText(a), `${a} / ${b}`).toBe(headlineKeyText(b));
  const differ = (a: string, b: string) =>
    expect(headlineKeyText(a), `${a} / ${b}`).not.toBe(headlineKeyText(b));

  it('AC2: case, whitespace (including non-breaking), dashes, ellipses and every quote style fold together', () => {
    same('Don\'t miss: the "big" decision', 'DON’T MISS – THE “BIG” DECISION');
    same('Don’t miss the big decision', 'Don`t miss the big decision');
    same('Don’t miss the big decision', 'Dont miss the big decision');
    same('Spain win the final in extra time', 'Spain win  the final\tin extra time');
    same('Spain win the final in extra time', 'Spain win the final in extra time…');
    same('Spain win the final in extra time', 'Spain win the final in extra time ...');
    same('Trump and Putin to meet in Alaska', 'Trump and Putin to meet in Alaska!!');
    same('«Trump and Putin to meet in Alaska»', 'Trump and Putin to meet in Alaska');
    // Full-width forms fold through NFKC.
    same('Ｓｐａｉｎ win the final in extra time', 'Spain win the final in extra time');
  });

  it('AC2: facts that differ are never folded together (scores, numbers, word order, extra words)', () => {
    differ(
      'Arsenal 2-1 Chelsea: match report and ratings',
      'Arsenal 1-2 Chelsea: match report and ratings',
    );
    differ(
      'Arsenal 2-1 Chelsea: match report and ratings',
      'Arsenal 2-0 Chelsea: match report and ratings',
    );
    differ('Spain win the final in extra time', 'Spain won the final in extra time');
    differ('Spain win the final in extra time', 'Time in extra final the win Spain');
    differ('Spain win the final in extra time', 'Spain win the final in extra time again');
    differ('Rates held at 4.5% says the bank', 'Rates held at 45% says the bank');
  });

  it('AC2: the 4-word rule is on the folded text, not the raw text', () => {
    expect(headlineKeyText('Three words only!!!')).toBeNull();
    expect(headlineKeyText('A - B - C')).toBeNull();
    expect(headlineKeyText('A - B - C - D')).not.toBeNull();
    expect(headlineKeyText('  four   words   in   here  ')).not.toBeNull();
    expect(headlineKeyText('"Quoted" (three) words')).toBeNull();
  });

  it('AC2: a headline with no spaces (Chinese, Japanese) is one word and never matches, as ADR 0017 accepts', () => {
    expect(headlineKeyText('首相今日宣布重大新计划')).toBeNull();
  });

  it('AC2: emoji and RTL text are handled without throwing', () => {
    expect(() => headlineKeyText('🔥 Big news: the prime minister resigns 🔥')).not.toThrow();
    expect(headlineKeyText('🔥 Big news: the prime minister resigns 🔥')).toBe(
      'big news the prime minister resigns',
    );
    expect(() => headlineKeyText('رئيس الوزراء يعلن عن خطة جديدة كبيرة اليوم')).not.toThrow();
    expect(headlineKeyText('رئيس الوزراء يعلن عن خطة جديدة كبيرة اليوم')).not.toBeNull();
  });

  it('AC2: a 100 KB headline does not blow up', () => {
    const long = `${'word '.repeat(20_000)}end`;
    const t0 = Date.now();
    expect(headlineKeyText(long)).not.toBeNull();
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
