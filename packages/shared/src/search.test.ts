import { describe, expect, it } from 'vitest';
import { searchRequestSchema } from './schemas';
import { buildMatchExpression, parseSearchQuery, searchWords } from './search';

// TID-080 AC8 and AC15: the expression builder (spec 8.9, ADR 0022 section 2).

describe('buildMatchExpression', () => {
  it.each([
    ['hamilton', '"hamilton"*'],
    ['HAMILTON', '"HAMILTON"*'],
    ['Pérez', '"Pérez"*'],
    ['f1', '"f1"'],
    ['ai', '"ai"'],
    ['lewis hamilton', '"lewis"* "hamilton"*'],
    ['"lewis hamilton"', '"lewis hamilton"'],
    ['"lewis hamilton" win', '"lewis hamilton" "win"*'],
    ['Hamilton’s', '"Hamilton"*'],
    ['Hamilton-led', '"Hamilton"* "led"*'],
    ['  many   spaces  here ', '"many"* "spaces"* "here"*'],
    ['ＡＩ', '"AI"'],
  ])('%j becomes %j', (q, expected) => {
    expect(buildMatchExpression(q)).toBe(expected);
  });

  it('is never FTS5 syntax: operators, columns, NEAR, carets and stars are words or dropped', () => {
    expect(buildMatchExpression('title:x')).toBe('"title"*');
    expect(buildMatchExpression('NEAR(a b)')).toBe('"NEAR"*');
    expect(buildMatchExpression('a OR b')).toBe('"OR"');
    expect(buildMatchExpression('-x')).toBeNull();
    expect(buildMatchExpression('^x')).toBeNull();
    expect(buildMatchExpression('hamilton*')).toBe('"hamilton"*');
    expect(buildMatchExpression('(a AND b) NOT c')).toBe('"AND"* "NOT"*');
  });

  it('has no terms for punctuation only, quotes only, or one-character words', () => {
    for (const q of ['!!', '"', '"""', ')', '*', '\\', '"'.repeat(100), 'a b c', '   ']) {
      expect(buildMatchExpression(q), q).toBeNull();
    }
  });

  it('treats an unbalanced quote as plain words', () => {
    expect(buildMatchExpression('"lewis hamilton')).toBe('"lewis"* "hamilton"*');
    expect(buildMatchExpression('"a b" "lewis hamilton')).toBe('"lewis"* "hamilton"*');
  });

  it('keeps at most 8 words, counting phrase words', () => {
    expect(buildMatchExpression('aa bb cc dd ee ff gg hh ii jj')).toBe(
      '"aa" "bb" "cc" "dd" "ee" "ff" "gg" "hh"',
    );
    expect(searchWords('"aa bb cc dd" ee ff gg hh ii jj')).toHaveLength(8);
  });

  it('produces only quoted strings, so no operator can be injected', () => {
    const hostile = [
      '"; DROP TABLE x; --',
      'x" OR "1"="1',
      '"* NOT "a',
      'a" AND ("b',
      '\u0000x\u0000y',
    ];
    for (const q of hostile) {
      const e = buildMatchExpression(q);
      if (e === null) continue;
      expect(e).toMatch(/^("[\p{L}\p{N}\p{M} ]+"\*?)( "[\p{L}\p{N}\p{M} ]+"\*?)*$/u);
    }
  });

  it('groups phrases', () => {
    expect(parseSearchQuery('"lewis hamilton" win')).toEqual([
      { phrase: true, words: ['lewis', 'hamilton'] },
      { phrase: false, words: ['win'] },
    ]);
  });
});

describe('searchRequestSchema', () => {
  const ok = (v: unknown) => searchRequestSchema.safeParse(v);
  it('normalises q (NFKC, trim, collapse) and checks 2 to 100 characters', () => {
    const r = ok({ q: '  ＡＢ   cd ', view: 'all' });
    expect(r.success && r.data.q).toBe('AB cd');
    expect(ok({ q: 'a', view: 'all' }).success).toBe(false);
    expect(ok({ q: ' a ', view: 'all' }).success).toBe(false);
    expect(ok({ q: 'x'.repeat(100), view: 'all' }).success).toBe(true);
    expect(ok({ q: 'x'.repeat(101), view: 'all' }).success).toBe(false);
  });
  it('is strict and needs an id unless view is all', () => {
    expect(ok({ q: 'ab', view: 'all', extra: 1 }).success).toBe(false);
    expect(ok({ q: 'ab', view: 'folder' }).success).toBe(false);
    expect(ok({ q: 'ab', view: 'folder', id: 'f' }).success).toBe(true);
    expect(ok({ q: 'ab', view: 'folder', id: 'f', topic: 'ai' }).success).toBe(false);
    expect(ok({ q: 'ab', view: 'all', topic: 'nope' }).success).toBe(false);
  });
});
