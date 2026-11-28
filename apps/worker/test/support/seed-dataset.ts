import { env } from 'cloudflare:workers';

/**
 * Loads the seeded dataset (scripts/seed.mjs, one statement per line) into the test database.
 * One `batch` call per 200 statements instead of about a thousand sequential `exec` round trips:
 * the old loop used most of a `beforeAll` hook's 10 s budget when several test files ran in parallel
 * on a busy machine, and the file then failed to start (TID-038).
 */
export async function seedDataset(): Promise<void> {
  const lines = env.SEED_SQL.split('\n').filter((l) => l.trim());
  for (let i = 0; i < lines.length; i += 200) {
    await env.DB.batch(lines.slice(i, i + 200).map((l) => env.DB.prepare(l)));
  }
}
