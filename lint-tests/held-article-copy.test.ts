import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// TID-087 AC14 (ADR 0025 section 3): articles held for a topic are tagged within about 12 minutes, so the
// copy about the wait says 15 minutes. No "an hour" may be left in the filters code or in the two UX docs.
const root = join(import.meta.dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = [
  ...sources(join(root, 'apps/web/src/filters')),
  join(root, 'apps/web/src/lists/ArticleList.tsx'),
  join(root, 'docs/ux/screens/hide-rules.md'),
  join(root, 'docs/ux/FLOWS.md'),
];

describe('held-article wait copy says 15 minutes, not an hour', () => {
  it('finds the files it checks', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((f) => [f.slice(root.length + 1), f]))('%s has no "an hour"', (_name, file) => {
    expect(readFileSync(file as string, 'utf8')).not.toMatch(/\ban hour\b/i);
  });
});
