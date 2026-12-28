import { ValidationError } from './errors';

/** Keyset position in an entries list: `published_at` and entry id of the last row served (spec §8.6). */
export interface Cursor {
  p: number;
  i: number;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('bad alphabet');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(
    Uint8Array.from(bin, (c) => c.charCodeAt(0)),
  );
}

export function encodeCursor(cursor: Cursor): string {
  return toBase64Url(JSON.stringify({ p: cursor.p, i: cursor.i }));
}

/** Decodes a cursor. Any malformation throws {@link ValidationError}. */
export function decodeCursor(value: string): Cursor {
  const fail = () => new ValidationError('Malformed cursor', { field: 'cursor' });
  if (value.length === 0 || value.length > 200) throw fail();
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    throw fail();
  }
  if (typeof parsed !== 'object' || parsed === null) throw fail();
  const { p, i } = parsed as Record<string, unknown>;
  // TID-086: an `a` (asOf) marks a grouped cursor; a grouped cursor is not valid for an ungrouped list.
  if ('a' in (parsed as object)) throw fail();
  // TID-089: developing-story IDs belong to a grouped list only.
  if ('x' in (parsed as object) || 'k' in (parsed as object)) throw fail();
  if (
    !Number.isSafeInteger(p) ||
    !Number.isSafeInteger(i) ||
    (p as number) < 0 ||
    (i as number) < 0
  ) {
    throw fail();
  }
  return { p: p as number, i: i as number };
}

/** Opaque cursor of another shape (the recommended sort, TID-067): base64url of a JSON object. */
export function encodeJsonCursor(value: Record<string, number | string | number[]>): string {
  return toBase64Url(JSON.stringify(value));
}

/** The JSON object inside a cursor, unvalidated. Any malformation throws {@link ValidationError}. */
export function decodeJsonCursor(value: string): Record<string, unknown> {
  const fail = () => new ValidationError('Malformed cursor', { field: 'cursor' });
  if (value.length === 0 || value.length > 200) throw fail();
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(value));
  } catch {
    throw fail();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw fail();
  return parsed as Record<string, unknown>;
}

/** At most this many developing stories are ever carried by a cursor (the breaking set's size). */
const EVENT_IDS_MAX = 3;

/** A cursor's developing-story IDs (TID-089): 1 to 3 positive integers. Anything else is malformed. */
export function readEventIds(value: unknown): number[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > EVENT_IDS_MAX ||
    !value.every((n) => Number.isSafeInteger(n) && (n as number) > 0)
  ) {
    throw new ValidationError('Malformed cursor', { field: 'cursor' });
  }
  return value as number[];
}

/** Keyset position in a grouped unread list (TID-086, spec 8.6): the scanned row at which the page stopped, and the list's `asOf`. */
export interface GroupedCursor extends Cursor {
  /** The first page's server time, epoch seconds: the snapshot every page of the list is built against. */
  a: number;
  /** TID-089: developing stories left out of All articles (they are in the Breaking News section). */
  x?: number[];
  /** TID-089: developing stories shown as one card (folder and topic lists). */
  k?: number[];
}

export function encodeGroupedCursor(cursor: GroupedCursor): string {
  return toBase64Url(
    JSON.stringify({
      p: cursor.p,
      i: cursor.i,
      a: cursor.a,
      ...(cursor.x?.length ? { x: cursor.x } : {}),
      ...(cursor.k?.length ? { k: cursor.k } : {}),
    }),
  );
}

/** Decodes a grouped cursor. One without `a` (an ungrouped cursor), or any other malformation, throws {@link ValidationError}. */
export function decodeGroupedCursor(value: string): GroupedCursor {
  const fail = () => new ValidationError('Malformed cursor', { field: 'cursor' });
  const raw = decodeJsonCursor(value);
  const { p, i, a } = raw;
  if (
    !Number.isSafeInteger(p) ||
    !Number.isSafeInteger(i) ||
    !Number.isSafeInteger(a) ||
    (p as number) < 0 ||
    (i as number) < 0 ||
    (a as number) < 0
  ) {
    throw fail();
  }
  const x = readEventIds(raw.x);
  const k = readEventIds(raw.k);
  return {
    p: p as number,
    i: i as number,
    a: a as number,
    ...(x.length ? { x } : {}),
    ...(k.length ? { k } : {}),
  };
}

/**
 * The developing-story IDs a grouped cursor carries, whichever kind it is: a newest-first one (`x`, `k`)
 * or a Recommended one (`ev`, `k`; there `x` already means "more beyond the boundary").
 */
export function cursorEvents(value: string): { excluded: number[]; cards: number[] } {
  const raw = decodeJsonCursor(value);
  return {
    excluded: readEventIds(raw.m === 'r' ? raw.ev : raw.x),
    cards: readEventIds(raw.k),
  };
}

/** The snapshot a grouped cursor was made at (`a`, or a Recommended cursor's frozen clock `t`). */
export function cursorAsOf(value: string, fallback: number): number {
  const raw = decodeJsonCursor(value);
  const t = raw.m === 'r' ? raw.t : raw.a;
  return Number.isSafeInteger(t) && (t as number) >= 0 ? (t as number) : fallback;
}
