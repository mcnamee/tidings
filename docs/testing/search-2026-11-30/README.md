# Search measurements (TID-041 folded into TID-080, ADR 0022), 2026-11-30

These files are the evidence for ADR 0022. The tests are throwaway: they are kept here, not in `apps/worker/test/`, so CI doesn't run them (the main one takes about 40 s).

- `search-measure.test.ts`: availability of the FTS5 variants, metered rows written per indexed and removed entry, index size per entry, rows read per query at 4,000 and 15,000 entries for FTS5 (five variants), `LIKE` and a full embedding scan, the chosen ranked query shape, the topic filter, and Related over the newest 1,000.
- `search-physical.test.ts`: physical FTS5 shadow-table row changes (`_data`, `_idx`, `_docsize`) per entry, for `unicode61` and `trigram`. Needed because D1 can't put triggers on shadow tables and the local meter doesn't count those writes.
- `results.txt`: the output.

To re-run, copy a file into `apps/worker/test/`, then run `npx vitest run test/<file> --silent=false --disableConsoleIntercept` from `apps/worker`, and delete the copy afterwards.

The corpus is synthetic: Zipf-distributed vocabulary, 20 feeds, a 2-feed "Formula 1" folder, "Lewis Hamilton" in some F1 titles, "Hamilton the musical" in world news, and "Pérez" in some F1 summaries. Real headlines have a larger vocabulary, which makes the index a little bigger and common-word queries a little cheaper.

TID-081 adds its Related cut-off calibration here (AC2).
