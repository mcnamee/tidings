import type { EntriesResponse, EntrySummary } from '@tidings/shared';
import { encodeEmbedding, encodeProfile, normalise, DIMS } from '../../src/recommend/vector';
import { call, run, U1 } from './hide-harness';

export * from './hide-harness';

/** A story label that is not the ID of any entry, so a test can tell a leaked label from a leaked entry ID. */
export const LABEL = 900_001;

/** Puts the entries in story `label` (the label is global, so this is the group step's write). */
export async function putInStory(label: number, ...ids: number[]): Promise<void> {
  for (const id of ids) await run('UPDATE entries SET story_id = ? WHERE id = ?', label, id);
}

/** `n` unit-ish raw coordinates: a vector at `deg` degrees from axis 0, in the plane of axes 0 and `axis`. */
export function angle(deg: number, axis = 1): number[] {
  const raw = new Array<number>(DIMS).fill(0);
  const r = (deg * Math.PI) / 180;
  raw[0] = Math.cos(r);
  raw[axis] = Math.sin(r);
  return raw;
}

/** Like {@link angle} but in the plane of axes `a` and `b`, so it is orthogonal to every `angle()` vector. */
export function plane(a: number, b: number, deg: number): number[] {
  const raw = new Array<number>(DIMS).fill(0);
  const r = (deg * Math.PI) / 180;
  raw[a] = Math.cos(r);
  raw[b] = Math.sin(r);
  return raw;
}

export async function embed(id: number, raw: number[]): Promise<void> {
  await run(
    'INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) VALUES (?, ?)',
    id,
    encodeEmbedding(raw),
  );
}

/** A ready profile (20 signals) pointing along axis 0, so an entry's score follows its angle from it. */
export async function profileOn(user: string, raw: number[] = angle(0)): Promise<void> {
  await run(
    'INSERT OR REPLACE INTO user_profiles (user_id, vec, signals, computed_at) VALUES (?, ?, 20, 0)',
    user,
    encodeProfile(normalise(raw)),
  );
}

export async function entries(
  user: string,
  query: string,
): Promise<{ status: number; body: EntriesResponse; text: string }> {
  const r = await call<EntriesResponse>(user, 'GET', `/api/entries?${query}`);
  return { status: r.res.status, body: r.json as EntriesResponse, text: JSON.stringify(r.json) };
}

/** `L9[7,6]` for a card (lead 9, panels 7 and 6), `P5` for a plain row: compact page shapes for assertions. */
export function shape(items: readonly EntrySummary[]): string[] {
  return items.map((i) =>
    i.story ? `L${i.id}[${i.story.members.map((m) => m.id).join(',')}]` : `P${i.id}`,
  );
}

/** Every article ID the page shows, leads, panels and plain rows, in order. */
export function articleIds(items: readonly EntrySummary[]): string[] {
  return items.flatMap((i) => [i.id, ...(i.story?.members.map((m) => m.id) ?? [])]);
}

/** Pages through a list with `limit`, returning each page's body, until the cursor is null. */
export async function pageAll(
  user: string,
  query: string,
  limit: number,
  between?: (pageIndex: number, pages: EntriesResponse[]) => Promise<void>,
): Promise<EntriesResponse[]> {
  const pages: EntriesResponse[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < 200; n++) {
    const q: string = `${query}&limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`;
    const r = await entries(user, q);
    if (r.status !== 200) throw new Error(`page ${n}: ${r.status} ${r.text}`);
    pages.push(r.body);
    cursor = r.body.nextCursor;
    if (cursor === null) return pages;
    await between?.(n, pages);
  }
  throw new Error('a list did not end');
}

export { U1 };
