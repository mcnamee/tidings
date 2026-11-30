import { beforeEach, describe, expect, it } from 'vitest';
import {
  addRecent,
  clearRecent,
  isSearchPath,
  isSearchable,
  matchesWithin,
  readRecent,
  readSearchUrl,
  RECENT_KEY,
  removeRecent,
  searchBase,
  searchPath,
  searchRequest,
  searchWords,
  snippetOf,
  splitHighlight,
  viewOfBase,
} from './search';

// TID-080 AC15: highlight splitting (text, never HTML), URL state and the recent list.

describe('splitHighlight', () => {
  const marked = (text: string, words: string[]) =>
    splitHighlight(text, words)
      .filter((p) => p.match)
      .map((p) => p.text);

  it('marks matched words, case and accent insensitive, at the start of a word', () => {
    expect(marked('Lewis Hamilton wins', ['hamil'])).toEqual(['Hamil']);
    expect(marked('Pérez signs', ['perez'])).toEqual(['Pérez']);
    expect(marked('Perez signs', ['PÉREZ'])).toEqual(['Perez']);
    expect(marked('Chamber of Hamilton', ['ham'])).toEqual(['Ham']); // not inside "Chamber"
    expect(marked('Hamilton and Hamilton', ['hamilton'])).toEqual(['Hamilton', 'Hamilton']);
    expect(marked("Hamilton's win", ['hamilton'])).toEqual(['Hamilton']);
  });

  it('keeps every character: the parts join back to the original text', () => {
    for (const text of ['Lewis Hamilton', 'Pérez & Co', 'a  b', '', 'ﬁnal Ｈamilton']) {
      expect(
        splitHighlight(text, ['hamilton', 'perez', 'co'])
          .map((p) => p.text)
          .join(''),
      ).toBe(text);
    }
  });

  it('treats markup in feed text as text: nothing is parsed or escaped away', () => {
    const parts = splitHighlight('<script>alert(1)</script> &amp; Hamilton', ['script', 'amp']);
    expect(parts.map((p) => p.text).join('')).toBe('<script>alert(1)</script> &amp; Hamilton');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['script', 'script', 'amp']);
  });

  it('has no marks with no words, and does not mark anything for a word that is absent', () => {
    expect(splitHighlight('Hello', [])).toEqual([{ text: 'Hello', match: false }]);
    expect(marked('Hello', ['zzz'])).toEqual([]);
  });
});

describe('matchesWithin and snippetOf', () => {
  it('matchesWithin looks only at the first n characters', () => {
    const title = `${'x'.repeat(170)} Hamilton`;
    expect(matchesWithin(title, ['hamilton'], 160)).toBe(false);
    expect(matchesWithin('Hamilton wins', ['hamilton'], 160)).toBe(true);
  });

  it('a snippet starts about 40 characters before the first match, with ellipses where cut', () => {
    const summary = `${'Background words about the race. '.repeat(6)}Lewis Hamilton finished fourth after a late safety car and a long wait ${'tail '.repeat(40)}`;
    const snip = snippetOf(summary, ['hamilton']) ?? '';
    expect(snip.startsWith('...')).toBe(true);
    expect(snip.endsWith('...')).toBe(true);
    expect(snip).toContain('Hamilton');
    expect(snip.indexOf('Hamilton')).toBeLessThan(60);
    expect(snip.length).toBeLessThanOrEqual(170);
  });

  it('is null when the summary has no match, and has no leading ellipsis for an early match', () => {
    expect(snippetOf('Nothing here', ['hamilton'])).toBeNull();
    expect(snippetOf('Hamilton won', ['hamilton'])).toBe('Hamilton won');
  });
});

describe('URL state', () => {
  it('reads and writes q, scope and topic; the path says where Back goes', () => {
    expect(searchPath('/folders/12', { q: 'hamilton' })).toBe('/folders/12/search?q=hamilton');
    expect(searchPath('/folders/12', { q: 'hamilton', widened: true })).toBe(
      '/folders/12/search?q=hamilton&scope=all',
    );
    expect(searchPath('/all', { topic: 'formula-1', q: 'ham' })).toBe(
      '/all/search?q=ham&topic=formula-1',
    );
    expect(searchPath('/all', {})).toBe('/all/search');
    expect(readSearchUrl(new URLSearchParams('q=hamilton&scope=all&topic=ai'))).toEqual({
      q: 'hamilton',
      widened: true,
      topic: 'ai',
    });
    expect(readSearchUrl(new URLSearchParams(''))).toEqual({ q: '', widened: false, topic: null });
  });

  it('finds the list a search belongs to, with or without an article', () => {
    expect(searchBase('/folders/12/search')).toBe('/folders/12');
    expect(searchBase('/feeds/7/search/a/99')).toBe('/feeds/7');
    expect(searchBase('/all/search')).toBe('/all');
    expect(isSearchPath('/all/search/a/1')).toBe(true);
    expect(isSearchPath('/all/a/1')).toBe(false);
    expect(viewOfBase('/folders/12')).toEqual({ view: 'folder', id: '12' });
    expect(viewOfBase('/feeds/7')).toEqual({ view: 'feed', id: '7' });
    expect(viewOfBase('/all')).toEqual({ view: 'all', id: null });
  });

  it('widening is view all with no topic; a topic only goes with All', () => {
    const q = 'hamilton';
    expect(searchRequest(q, { view: 'folder', id: 'f1' }, { widened: false }, null)).toEqual({
      q,
      view: 'folder',
      id: 'f1',
    });
    expect(searchRequest(q, { view: 'folder', id: 'f1' }, { widened: true }, null)).toEqual({
      q,
      view: 'all',
    });
    expect(searchRequest(q, { view: 'all', id: null }, { widened: false }, 'formula-1')).toEqual({
      q,
      view: 'all',
      topic: 'formula-1',
    });
    expect(searchRequest(q, { view: 'all', id: null }, { widened: true }, 'formula-1')).toEqual({
      q,
      view: 'all',
    });
  });

  it('a query needs 2 characters after normalising', () => {
    expect(isSearchable('a')).toBe(false);
    expect(isSearchable('  a ')).toBe(false);
    expect(isSearchable('ab')).toBe(true);
    expect(searchWords('"lewis hamilton" win')).toEqual(['lewis', 'hamilton', 'win']);
  });
});

describe('recent searches', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the newest 8 first, de-duplicates case-insensitively with the newest casing', () => {
    for (const q of ['one1', 'two2', 'three', 'four', 'five', 'six6', 'seven', 'eight', 'nine9']) {
      addRecent(q);
    }
    expect(readRecent()).toEqual([
      'nine9',
      'eight',
      'seven',
      'six6',
      'five',
      'four',
      'three',
      'two2',
    ]);
    addRecent('SEVEN');
    expect(readRecent()[0]).toBe('SEVEN');
    expect(readRecent().filter((r) => r.toLowerCase() === 'seven')).toHaveLength(1);
  });

  it('ignores a query that is too short, removes one, and clears all', () => {
    addRecent('a');
    expect(readRecent()).toEqual([]);
    addRecent('hamilton');
    addRecent('ferrari');
    expect(removeRecent('hamilton')).toEqual(['ferrari']);
    clearRecent();
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it('survives blocked or corrupt storage', () => {
    localStorage.setItem(RECENT_KEY, '{not json');
    expect(readRecent()).toEqual([]);
    localStorage.setItem(RECENT_KEY, JSON.stringify([1, 'ok', null]));
    expect(readRecent()).toEqual(['ok']);
    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
      removeItem() {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(readRecent(broken)).toEqual([]);
    expect(() => addRecent('hamilton', broken)).not.toThrow();
    expect(() => clearRecent(broken)).not.toThrow();
  });
});
