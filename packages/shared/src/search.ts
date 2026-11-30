/**
 * The search query rules (spec 8.9, ADR 0022 section 2), shared so the Worker's FTS5 expression and the
 * SPA's highlight agree on what a word is.
 *
 * The user's text is never FTS5 syntax. It is NFKC-normalised, cut into runs of letters, digits and
 * combining marks, and each run is written as a quoted string, so `NEAR`, `OR`, `NOT`, `^`, `-`, `*`,
 * `title:` and stray quotes are plain words or are dropped.
 */
import { SEARCH_MAX_TERMS } from './index';

const WORD = /[\p{L}\p{N}\p{M}]+/gu;

/** NFKC, whitespace collapsed to single spaces, trimmed. */
export function normaliseQuery(q: string): string {
  return q.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

export interface SearchGroup {
  /** A double-quoted part of the query with two or more words: the words must be adjacent. */
  phrase: boolean;
  words: string[];
}

const length = (w: string) => [...w].length;

/**
 * The query as groups of words: a balanced double-quoted part is one phrase group, everything else is
 * single-word groups. One-character words are dropped (they would match huge parts of the index), and
 * at most {@link SEARCH_MAX_TERMS} words are kept in all.
 */
export function parseSearchQuery(raw: string): SearchGroup[] {
  const q = normaliseQuery(raw);
  const parts = q.split('"');
  // An odd number of quotes leaves the last one unbalanced: its tail is not a phrase.
  const unbalancedTail = (parts.length - 1) % 2 === 1;
  const groups: SearchGroup[] = [];
  let used = 0;
  for (let i = 0; i < parts.length && used < SEARCH_MAX_TERMS; i++) {
    const quoted = i % 2 === 1 && !(unbalancedTail && i === parts.length - 1);
    const words = (parts[i]?.match(WORD) ?? []).filter((w) => length(w) >= 2);
    const room = words.slice(0, SEARCH_MAX_TERMS - used);
    used += room.length;
    if (room.length === 0) continue;
    if (quoted && room.length > 1) groups.push({ phrase: true, words: room });
    else for (const w of room) groups.push({ phrase: false, words: [w] });
  }
  return groups;
}

/** Every word the query searches for, in order (the SPA highlights these). */
export function searchWords(raw: string): string[] {
  return parseSearchQuery(raw).flatMap((g) => g.words);
}

const quote = (w: string) => `"${w.replaceAll('"', '""')}"`;

/**
 * The FTS5 `MATCH` expression, or null when the query has no words. A word of 3 or more characters is a
 * prefix (`"hamil"*`), a word of 2 is exact (`"f1"`, so it never matches every word starting with it),
 * a phrase is exact, and groups are joined by a space (AND, in any order).
 */
export function buildMatchExpression(raw: string): string | null {
  const groups = parseSearchQuery(raw);
  if (groups.length === 0) return null;
  return groups
    .map((g) => {
      if (g.phrase) return `"${g.words.map((w) => w.replaceAll('"', '""')).join(' ')}"`;
      const w = g.words[0] as string;
      return length(w) >= 3 ? `${quote(w)}*` : quote(w);
    })
    .join(' ');
}
