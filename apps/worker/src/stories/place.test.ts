import { describe, expect, it } from 'vitest';
import { STORY_MAX_PANELS } from '@tidings/shared';
import { placeRows, type ScanRow, type StoryMember } from './place';

// TID-086 AC18 (unit): the placement and skip rule of spec 8.6, on plain data.
const scan = (...rows: [number, number | null][]): ScanRow[] =>
  rows.map(([id, storyId]) => ({ id, storyId }));
const members = (story: number, ...ms: [number, boolean?][]) =>
  new Map<number, StoryMember[]>([[story, ms.map(([id, unread = true]) => ({ id, unread }))]]);

describe('placeRows', () => {
  it('a row in no story is a plain row', () => {
    const p = placeRows(scan([5, null], [4, null]), new Map(), 10);
    expect(p.items).toEqual([
      { kind: 'plain', id: 5 },
      { kind: 'plain', id: 4 },
    ]);
    expect(p.used).toBe(2);
  });

  it('the first member in list order is the lead, the others are its panels and are skipped when scanned', () => {
    const p = placeRows(
      scan([9, 1], [8, null], [7, 1], [6, 1], [5, null]),
      members(1, [9], [7], [6]),
      10,
    );
    expect(p.items).toEqual([
      { kind: 'lead', id: 9, memberIds: [7, 6] },
      { kind: 'plain', id: 8 },
      { kind: 'plain', id: 5 },
    ]);
  });

  it('a story with one qualifying member is a plain row', () => {
    expect(placeRows(scan([9, 1]), members(1, [9]), 10).items).toEqual([{ kind: 'plain', id: 9 }]);
    // No member known to the snapshot at all (it arrived after it): plain as well.
    expect(placeRows(scan([9, 1]), new Map(), 10).items).toEqual([{ kind: 'plain', id: 9 }]);
  });

  it('the lead needs at least one other article still unread now; otherwise it is plain', () => {
    const allReadButLead = members(1, [9], [7, false], [6, false]);
    expect(placeRows(scan([9, 1]), allReadButLead, 10).items).toEqual([{ kind: 'plain', id: 9 }]);
    const oneUnread = members(1, [9], [7, false], [6, true]);
    expect(placeRows(scan([9, 1]), oneUnread, 10).items).toEqual([
      { kind: 'lead', id: 9, memberIds: [7, 6] },
    ]);
  });

  it('a card holds 10 articles: the lead and 9 panels; an 11th member is a plain row of its own', () => {
    const ids = Array.from({ length: 12 }, (_, i) => 100 - i);
    const ms = members(1, ...ids.map((id): [number] => [id]));
    const p = placeRows(scan(...ids.map((id): [number, number] => [id, 1])), ms, 50);
    expect(STORY_MAX_PANELS).toBe(10);
    expect(p.items).toHaveLength(3);
    expect(p.items[0]).toEqual({ kind: 'lead', id: 100, memberIds: ids.slice(1, 10) });
    expect(p.items.slice(1)).toEqual([
      { kind: 'plain', id: ids[10] },
      { kind: 'plain', id: ids[11] },
    ]);
  });

  it('a row served on an earlier page (a panel whose lead precedes the cursor) is skipped', () => {
    // The scan starts after the lead: 7 is a panel of the card whose lead (9) was on page 1.
    const p = placeRows(scan([7, 1], [6, null]), members(1, [9, false], [7], [6]), 10);
    expect(p.items).toEqual([{ kind: 'plain', id: 6 }]);
  });

  it('stops at the limit and reports the scanned rows used, so the cursor sits on the last one', () => {
    const p = placeRows(
      scan([9, null], [8, 1], [7, 1], [6, null], [5, null]),
      members(1, [8], [7]),
      2,
    );
    expect(p.items.map((i) => i.id)).toEqual([9, 8]);
    // 9 and 8 were used; 7 (a panel of 8) and the rows after it are left for the next page.
    expect(p.used).toBe(2);
  });

  it('skipped rows at the end of the scan are used up, so a short page can say where it stopped', () => {
    const p = placeRows(scan([9, 1], [8, 1], [7, 1]), members(1, [9], [8], [7]), 5);
    expect(p.items).toEqual([{ kind: 'lead', id: 9, memberIds: [8, 7] }]);
    expect(p.used).toBe(3);
  });
});
