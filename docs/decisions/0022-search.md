# 0022. Search within the current list: SQLite FTS5 for Matches, embeddings for Related

- Status: **Accepted** (owner answered Q21 to Q23 yes, 2026-11-30; Q22 is built later as TID-081). Production D1 accepts the DDL (Amendment 1). Built as TID-080 on branch `tid-080-search`.
- Date: 2026-11-30
- Deciders: product-manager (approach, storage, caps); owner (Q21 one-time backfill spend, Q22 Related results via AI, Q23 the search read cap)
- Stories: TID-080 (search: keyword Matches, index, API, UI), TID-081 (Related results by meaning). This replaces the M3 spike TID-041, now done here. Builds on ADR 0003 (data store), ADR 0008 (list read budgets), ADR 0012 (isolation), ADR 0018 (embeddings), ADR 0021 (topics) and TID-021 (retention).
- Evidence: `docs/testing/search-2026-11-30/` (`search-measure.test.ts`, `search-physical.test.ts`, `results.txt`). Measured in local workerd and miniflare D1 (`@cloudflare/vitest-plugin` 1.8.2, wrangler 4.162.0) on 2026-11-30, with a synthetic corpus: Zipf-distributed vocabulary, titles of 7 to 11 words, summaries up to 300 characters, 20 feeds, a "Formula 1" folder of 2 feeds, half the articles read, one embedding each.
- UX: `docs/ux/screens/search.md` (branch `tid-080-search-ux`, commit 30fa324).

## Context

The owner asked on 2026-11-30 (verbatim): "Can you please add a search - title, summary, fuzzy search or perhaps even use the AI embeddings for search? Make it per folder - I.e I might search within my formula 1 folder for Hamilton - which only returns Lewis Hamilton results. But search Hamilton in 'all articles' might return articles from world news about Hamilton the musical."

So the search covers titles and summaries, is scoped to the list the owner is in (All, a folder or a feed), allows some fuzziness, and may use embeddings. Inoreader has search, so this also closes a parity gap. The spec had full-text search in M3 "after a budget check" (TID-041). This ADR is that check.

What the search can draw on:

- **`entries`** (shared): `title` and `summary` (plain text, up to 300 characters). `summary` is set to NULL when content is purged (§7.6 step 3), and that only happens once no `user_entries` row references the entry.
- **`user_entries`** (per user): what the caller has. Retention (TID-021) deletes read rows 30 days after publication and unread rows after 90 days. Starred rows are kept (M2). Search can only ever find what this table still holds.
- **`entry_embeddings`** (ADR 0018): only entries that were linked to someone as unread are embedded. Entries linked only as already read are not embedded (first fetch items older than 7 days), and neither are entries stored before migration 0008. Embeddings are deleted when the entry's content is purged.
- **Topic tags** (ADR 0021): `entries.topics`, a packed and unindexed integer.

The owner's corpus: the 30-day retention ceiling is about 15,000 entries in scenario A (400 a day, §9.2), and about 4,000 in real use today (§9.9: roughly 20 active feeds).

## Options measured

All figures are from `results.txt`. "Metered" means D1's `meta.rows_read` or `meta.rows_written`, which is what the free quota counts.

### (a) Keyword search with SQLite FTS5 on D1

**Availability.** D1 supports FTS5 virtual tables (Cloudflare's D1 SQL statements docs, checked 2026-11-30 through search results, because developers.cloudflare.com could not be fetched from this session). Local workerd created every variant we tried: `unicode61` with `remove_diacritics 2`, `trigram` with `remove_diacritics 1`, `contentless_delete=1`, external content, a prefix index, and `fts5vocab`. `contentless_delete` needs SQLite 3.43 or later, so it is the one feature that production must confirm (TID-080 AC1). The D1 docs note one limit: **`wrangler d1 export` does not work on a database that has a virtual table.** We don't use export (`docs/DEPLOYMENT.md` relies on D1 Time Travel), but the runbook must say so.

**Writes per entry.** Locally, D1 meters **1 row written per indexed entry and 1 per removed entry** in every variant: 1 for a single insert, 20 for 20, 4,000 for 4,000 in commits of 4, and 500 for a 500-row delete. FTS5 writes its shadow tables through internal statements that the local meter doesn't count. To get a safe upper bound we counted the physical shadow-table row changes by diffing `_data`, `_idx` and `_docsize` around each commit (`search-physical.test.ts`). For `unicode61`: **3.2 rows per entry inserted** in refresh-sized commits of 4 (segment writes and automerge included), and **2.5 per entry deleted** in chunks of 500. For `trigram`: 5.7 and 5.7. We don't know whether production D1 meters the shadow writes, so we budget on the physical figure and TID-080 AC13 measures the real one after deploy.

**Index size per entry** (database size delta, `meta.size_after`): `unicode61` contentless **208 to 237 bytes**; with `prefix='2 3'` 462 to 497; storing its own copy of the text 616 to 643; `trigram` 1,132 to 1,156.

**Rows read per query.** The first query shape, which joined the FTS table to `user_entries` and sorted by date, let the SQLite planner pick its own join order. For several shapes it walked the caller's whole `user_entries` and probed the index for each row: 30,202 rows read for a word that matches nothing, at 15,000 entries. Forcing the FTS table to drive (`CROSS JOIN`, see the query in spec §8.9) gives:

| Query, 15,000 entries | Entries matching (all users) | Rows read, All | Rows read, F1 folder |
|---|---|---|---|
| "hamilton" (prefix) | 862 | 1,089 | 1,091 |
| "perez" (finds "Pérez") | 297 | 520 | 522 |
| two common words | 5,310 | 5,513 | 5,745 |
| a common word | 10,686 | 10,909 | 11,221 |
| a word in 96% of articles | 14,426 | 14,629 | 14,905 |
| a word nobody used | 0 | 2 | 2 |

So **rows read ≈ entries matching in the whole index + about 4 per returned row**, the same for every scope. The worst case is bounded by the index size: about 15,000 at the owner's ceiling, about 4,000 today. Capping candidates inside the FTS subquery (`ORDER BY rank LIMIT 2000` or `500`) made things worse (19,595 and 21,095 rows read for the common word, against 10,909 uncapped), because D1 also meters the sorter, so there is no inner cap. D1 does the FTS work, not the Worker, so it costs no Worker CPU. Local wall time was 1 to 20 ms.

**Tokenizers.** `trigram` matches substrings ("milton" finds Hamilton). It can't search terms shorter than 3 characters, which rules out "F1" and "AI", two of the owner's topics. It costs about twice the writes and five times the size of `unicode61`, and it gives no typo tolerance: a misspelling changes most trigrams. `unicode61` with `remove_diacritics 2` folds case and accents ("perez" finds "Pérez" and the reverse) and splits on punctuation ("Hamilton's" matches "hamilton"). Its prefix queries (`"hamil"*`) read the same rows as exact ones. A prefix index doubled the size with no read benefit.

### (b) `LIKE` scan over title and summary in scope

No writes and no index. Rows read are 2 per row scanned in scope until 51 matches are found, so a rare word scans the whole scope: **30,000 rows read for a miss in All at 15,000 entries, 8,577 in the F1 folder**, 8,000 in All at 4,000. At 40 requests a day that's up to 1.2 million rows (24%) at the ceiling. `LIKE` folds ASCII case only, so "perez" doesn't find "Pérez", there's no relevance ranking, and a substring like "ai" matches "said". Rejected. It stays as the emergency fallback if FTS5 turns out unavailable in production (AC1).

### (c) Semantic search alone: embed the query, rank the scope's embeddings

- **Neurons:** a query of up to 100 characters is at most about 30 tokens. At the measured 1,841 neurons per million tokens (ADR 0018), that's **about 0.06 neurons per query**, so 20 a day comes to about 1 neuron.
- **CPU:** this is the blocker. Scoring the whole scope in the Worker took **7 ms median (26 max) at 4,000 entries and 32 ms median (40 max) at 15,000**, well past the 10 ms limit. The newest 1,000 took **2 ms median (2 to 4 max)**.
- **Rows read:** 2 per entry in scope (30,000 at 15,000).
- **Coverage gaps:** read-only-linked entries and pre-0008 entries have no vector.
- **Quality:** a single name ("Hamilton") embeds to a vague vector. In the F1 folder it ranks every driver story alike, and it can't promise "only Lewis Hamilton results".

Rejected as the main search. Kept, bounded, for Related.

### (d) Hybrid

Keyword Matches first, then a separate, bounded semantic Related section that leaves out anything already in Matches. This matches the UX design and the owner's "perhaps even use the AI embeddings".

## Decision

### 1. Matches: FTS5, `unicode61`, contentless with delete

Migration `0014_search.sql`:

```sql
CREATE VIRTUAL TABLE entry_search USING fts5(
  title, summary,
  content = '', contentless_delete = 1,
  tokenize = 'unicode61 remove_diacritics 2'
);
-- One-time backfill: every entry with content that some user still holds.
INSERT INTO entry_search (rowid, title, summary)
  SELECT e.id, COALESCE(e.title, ''), COALESCE(e.summary, '') FROM entries e
   WHERE e.purged_at IS NULL AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id);
```

- **Contentless**, so the text isn't stored twice (about 210 to 240 bytes an entry against 620 to 640). We never need it back: results are joined to `entries`, and the client highlights the words itself. Delete is by rowid, which `contentless_delete` allows. If production rejects `contentless_delete`, fall back to `content='entries', content_rowid='id'` (measured: same writes and size). Removal then uses the `'delete'` command with the old values, run before the purge nulls `summary`. Record the fallback as an amendment.
- **No prefix index, no stemming** (`porter` would change names and needs a quality check). **No trigram.**
- **What is indexed:** every entry at the moment it is first linked to any user, read or unread, so search finds read articles. The places that link are the refresh fan-out (§7.3 step 7), a new subscription's first link (§8.4), a change of feed URL (TID-068), and the migration's backfill. Each adds **one** statement to the batch that links: `INSERT INTO entry_search (rowid, title, summary) SELECT … WHERE id IN (the new links) AND NOT EXISTS (SELECT 1 FROM entry_search WHERE rowid = entries.id)`. The guard costs 1 row read and matters because a contentless table accepts a duplicate rowid silently (measured), which would double the postings.
- **Removal:** in the same statement batch as the content purge (§7.6 step 3, using the IDs it returns) and the dead-feed entry delete (step 5): `DELETE FROM entry_search WHERE rowid IN (…)`. Tombstones are never in the index.
- **Text indexed:** `title` and `summary` only, as the owner asked. Not `content_html`, which averages 6 KB, would multiply the index and its writes about 20 times, and is purged at the same time anyway. Not author or feed name: the scope already does that job.

### 2. What "fuzzy" means

1. **Case and accent folding:** "HAMILTON", "hamilton" and "Hamilton" are the same. "perez" finds "Pérez", and "Pérez" finds "Perez".
2. **Prefix matching on every term of 3 or more characters:** "hamil" finds Hamilton. Typing a partial word finds results before the word is finished.
3. **Terms of 2 characters match exactly:** "F1" and "AI" find those tokens, not every word that starts with "ai". This bounds the reads of a 2-character query to the articles that hold the token.
4. **Punctuation splits words:** "Hamilton's" and "Hamilton-led" match "hamilton".
5. **All terms must match (AND), in any order, in the title or the summary.** A double-quoted part of the query ("lewis hamilton") must appear as adjacent words.
6. **No typo tolerance in Matches:** "hamiltn" finds nothing there. Related (TID-081) is the safety net for misspellings and different wording. A "did you mean" built on `fts5vocab` (available locally, 3,265 distinct terms in the synthetic 15,000) is a Later idea and would need its own read measurement.

The server builds the FTS5 expression itself. It applies NFKC, splits the query into runs of Unicode letters and digits, keeps at most 8 terms, and writes each one as `"term"` or `"term"*` with any `"` doubled, plus phrases from balanced double quotes. The user's text is never passed through as FTS5 syntax, so `NEAR`, `OR`, `NOT`, `^`, `title:` and stray quotes are just words or are dropped. A query with no terms returns an empty result, not an error.

### 3. Ranking

`bm25(entry_search, 3.0, 1.0)` (a title match counts three times a summary match), then newest first, then entry ID. Relevance is the only order. Recommended order and Unread only don't apply.

### 4. Scope

- **All:** everything the caller holds in `user_entries`.
- **Folder:** the folder's subscriptions.
- **Feed:** that subscription.
- **Topic chip:** a chosen topic chip carries into the scope. `topic` is accepted with `view=all` only, as on lists (TID-078), and filters on the packed `entries.topics` like the list does. It cost 1,061 rows read for "hamilton" at 15,000, against 1,089 without.
- **Widening** was the client sending `view: "all"` with no topic, with `scope=all` in the SPA's URL. *(Removed 2026-12-01 at the owner's request, TID-082: search always covers the list you came from; to search everything, search from All articles. The API is unchanged.)*
- **Read and unread both.** The `state` / Unread only setting is ignored.
- **Window:** what retention leaves. Read articles up to 30 days after publication, unread up to 90 days, and starred ones while starred (M2). The UX hint "from the last 30 days" is accurate for read articles and conservative for unread ones; spec §8.9 gives the exact rule for the copy.

The owner's example works because the scope is a join, not a different index. In the F1 folder, "Hamilton" can only return entries from that folder's feeds. In All, the world-news "Hamilton the musical" entries come back too (measured: 0 musical results of 51 in F1, 13 of 51 in All).

### 5. API shape

`POST /api/search` (Matches) and, in TID-081, `POST /api/search/related`. Both are **POST so the query never appears in a URL**, which keeps it out of Cloudflare's request logs and analytics, proxies and the `Referer`. POST does go through the CSRF check, which the SPA already passes. Responses are `Cache-Control: no-store` like every route. **The query is never logged.** The counts-only log line has `event: "search"`, `results`, `rowsRead` and `ms`. The shape is in spec §8.9.

**Top 50 Matches, no paging, in v1.** `more: true` tells the client there were more than 50, for the "Showing the top 50" note. Paging a relevance order would re-run the whole match each page (rows read scale with matches, not the page), so we don't.

### 6. Read budget cap (new, global)

One search can read up to the size of the index. So a daily ceiling on **rows read by search**, stored in `rate_limits` under the key `search:reads` (UTC day), bounds the worst case: **`SEARCH_DAILY_READS = 400,000` (8% of the free 5 million)**.

- Before a search runs, it reads the counter (1 read). At or over the cap, it returns `429 rate_limited` with `Retry-After` set to the seconds until 00:00 UTC.
- After it runs, it adds the statement's `meta.rows_read` (1 to 2 rows written).

The ordinary `API_RL` per-user limit still applies. The cap is global, not per user, because there is one user today and the quota is shared. Per-user caps come with multi-user (TID-042). If the owner ever hits it, the cap is one constant (Q23).

### 7. Related (TID-081): embeddings, bounded

A separate request after Matches, so it can be slow, unavailable or fail without touching Matches:

- **Embedding the query:** one `bge-small` call on the normalised query, counted in the embed budget `ai:tokens` (about 0.06 neurons).
- **Candidates:** the newest 1,000 embedded entries in scope (`RELATED_CANDIDATES`), from the scope's index joined to `entry_embeddings`. Measured at 2,000 rows read and 2 ms of scoring (max 4). In a folder or a feed, 1,000 usually covers the whole retention window (the F1 folder gets about 30 articles a day). In All, it covers about the newest 2.5 days at 400 a day. That is a stated limit, and the Matches section has no such limit.
- **Results:** leave out the IDs the client sends in `exclude` (the Matches already shown, at most 50), keep those at or above `RELATED_MIN_COSINE`, and return the top 10.
- **Cut-off:** the starting value is 0.60. It is calibrated at build on the TID-077 gold sample (`docs/testing/topic-tagging-2026-11-26/sample.json`) with at most 20 neurons (TID-081 AC2).
- **Unavailable:** with no `AI` binding, or with the embed budget spent, Related answers `status: "unavailable"` and makes no AI call.
- **Charged** against the same `search:reads` cap.

### 8. Rejected

- `LIKE`: up to 30,000 rows read per query, no accent folding, no ranking.
- `trigram`: no "F1" or "AI", twice the writes, five times the size.
- Full-scope semantic search: 32 ms CPU at 15,000 entries.
- Vectorize, a new product: 15,000 × 384 = 5.8 million stored dimensions, over its free 5 million, and it would need its own ADR.
- Indexing `content_html`.
- Paging.
- Search as you type with no minimum length: the UX debounce of 300 ms with a 2-character minimum stays.

## Free-tier cost

Scenario A is the owner: 400 linked entries a day, 15,000 indexed at the ceiling, 40 Matches and 20 Related requests a day. Scenario B (§9.2) is three users and 800 a day.

| Item | Per event | A, per day | B, per day | Basis |
|---|---|---|---|---|
| Index an entry at link time (writes) | 1 metered, 3.2 physical | 400 to 1,300 (0.4% to 1.3%) | 800 to 2,600 (0.8% to 2.6%) | measured |
| Remove at purge (writes) | 1 metered, 2.5 physical | 400 to 1,000 (0.4% to 1.0%) | 800 to 2,000 (0.8% to 2.0%) | measured |
| Search cap counter (writes) | 1 to 2 per request | 60 to 120 | 180 to 360 | as the TID-071 counter |
| **Writes, total** | | **about 900 to 2,400 (0.9% to 2.4%)** | **about 1,800 to 5,000 (1.8% to 5.0%)** | |
| Link-time duplicate probe (reads) | 1 per entry | 400 | 800 | measured |
| Matches requests (reads) | about 500 to 3,000 typical, ceiling about 15,000 | 40 × 3,000 = 120,000 (2.4%) | 360,000 (7.2%) | measured |
| Related requests (reads) | 2,000 | 20 × 2,000 = 40,000 (0.8%) | 120,000 (2.4%) | measured |
| **Reads, total** | | **about 160,000 (3.2%)**, capped at 400,000 (8%) | **about 480,000 (9.6%)**, capped at 400,000 (8%) | |
| Storage | 210 to 240 B per entry | 3.3 MB at 15,000 (0.7%) | about 6 MB at 26,000 (1.2%) | measured |
| Worker requests | 1 | 60 (0.06%) | 180 (0.2%) | |
| Worker CPU per request | Matches: as a list page (FTS runs in D1); Related: 2 ms median, 4 max for 1,000 vectors | under 10 ms | under 10 ms | measured |
| Workers AI neurons | about 0.06 per Related query | about 1 (0.01%) | about 4 | from the ADR 0018 price |
| **One-time backfill (migration)** | about 1 per held entry (one statement, one FTS transaction) | **4,000 today, at most about 16,500 at the ceiling (4% to 16.5% of one day's writes)** | | metered 1 per entry; physical about 1.1 in one transaction |

**Every daily item stays under 10%.** The one item that can go over 10% is the one-time backfill on deploy day, at the 15,000-entry ceiling. With today's roughly 4,000 entries it's about 4%. Put that next to a normal day's 13% peak (§9.9) and deploy day stays under 35%, but because it can pass 10% it's the owner's call (Q21). Recommendation: approve, and deploy early in the UTC day.

The search cap makes B's reads hit the cap before it reaches 10%, which is the intent. If three real users ever search heavily, the cap becomes per user (TID-042).

**First limit search would hit:** D1 rows read, through the global cap. A sustained burst of "worst word" searches (about 15,000 rows each) reaches 400,000 after about 27 searches in a day. Typical searches read 500 to 3,000 rows, so it takes 130 or more. Nothing else moves by more than 2.5 points.

## Consequences

- Search finds what the owner holds, read or unread, scoped exactly like the list, with folding and prefix fuzziness, at about 1% to 2.5% of daily writes and about 3% of daily reads.
- Every linking path gets one more statement in its batch, and the purge gets one. A missed path means an entry that can't be found. TID-080 has an AC per path, and a guard test compares the link sites.
- `wrangler d1 export` stops working (documented D1 limit for virtual tables). Time Travel is unaffected.
- `bm25` statistics come from the shared index (all users' entries), so the ranking a user sees is influenced, slightly, by other users' articles. No content, title or ID of another user can come back, because results are joined through the caller's `user_entries`. This is accepted and noted in spec §10.8.
- Production metering of FTS5 shadow writes is unknown. TID-080 AC13 records it from the first deploy day. If production meters physical rows, the cost is still the upper column above.
- Typo tolerance, stemming, sorting results by date, paging, searching article bodies and saved searches are not in v1 (see TID-080 "Out of scope").

## Revisit when

- Search reads exceed 5% a day on 3 days in a week, or the cap is hit: make the cap per user, or narrow the prefix rule.
- Production shows more than 4 rows written per indexed entry.
- A second user is added (TID-042): per-user caps.
- The owner asks for typo tolerance: spike `fts5vocab` with an edit distance in the Worker, measuring the vocabulary reads.

## Amendment 1 (TID-080 build, 2026-11-30)

- **Owner answers (2026-11-30):** Q21 backfill in the migration, yes. Q22 Related section, yes, as the later story TID-081. Q23 the 400,000-rows-a-day read cap, yes (`SEARCH_DAILY_READS`, one constant).
- **Production check (TID-080 AC1), done by the orchestrator on 2026-11-30 on a throwaway remote D1 database (since deleted).** Production D1 accepted exactly the DDL in section 1 (`fts5(title, summary, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 2')`), the backfill `INSERT ... SELECT`, `bm25(entry_search, 3.0, 1.0)` ranking, prefix `hamil*`, accent folding (`perez` found "Pérez"), the 2-letter term `f1`, and `DELETE FROM entry_search WHERE rowid = ?` (the deleted row no longer matched). **No fallback is needed.** The built migration `0014_search.sql` is that DDL plus that backfill, unchanged.
- **Rows read per search are about 3 per matching entry, not 1.** The query shape of section 1 ("rows read ≈ entries matching + 4 per returned row") did not reproduce on the build's seeded 4,000-entry database: the index row, the `user_entries` key probe and the sorter's row (D1 meters the sorter) are each one row per match, so a word in 1,333 of 4,000 entries read 4,050 rows (16 for a word with 4 matches, 1 for no match). The built statement has two stages (rank and cut to 51 in the inner query, fetch the entry columns for those 51 in the outer one) and forces the `user_entries` primary key (`INDEXED BY`), which saved a third of the first shape's reads (5,332 for the same word). The worst case is about 3 × the index (about 45,000 rows at 15,000 entries), so the 400,000 cap is about 9 worst-case searches or about 130 typical ones, not 27. Nothing else in the cost table moves, because the typical figure (about 3,000 rows a search) was already a rows-read figure. Spec §9.5 carries the new numbers. If searches near the cap become common, the cheapest lever is a lower per-search ceiling on matching entries, not a lower cap.
- **One-character words are dropped** from the expression (they match a large part of the index), a query of one character is `400`, and a query of only such words returns an empty result without reading the index.
- **Removal at purge** runs in the same batch as the purge: the purge statement, then `DELETE FROM entry_search WHERE rowid IN (SELECT id FROM entries WHERE purged_at = now)` (index `entries_tombstones`). The dead-feed delete runs the same candidate subquery against the index first, in the same batch. An entry that loses its last holder through unsubscribe stays in the index until it is purged or deleted; it can never be returned (results join `user_entries`).
