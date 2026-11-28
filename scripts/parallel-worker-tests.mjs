// TID-038 AC4: starts several vitest processes for @tidings/worker at the same moment, repeatedly, to
// show they share no state. The TID-007 setup tests once got `409` instead of `201` when several
// processes ran at once.
//
//   node scripts/parallel-worker-tests.mjs [processes=3] [rounds=5] [test files...]
//
// Exit code 0 only if every process in every round passes. Output of a failing process is printed.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cwd = path.join(root, 'apps/worker');
const [procs = '3', rounds = '5', ...files] = process.argv.slice(2);
const targets = files.length ? files : ['test/setup.test.ts', 'test/setup-attack.test.ts'];

function run(label) {
  return new Promise((resolve) => {
    const child = spawn('npx', ['vitest', 'run', ...targets], { cwd, env: process.env });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ label, code, out }));
  });
}

let failed = 0;
for (let round = 1; round <= Number(rounds); round++) {
  const started = Date.now();
  const results = await Promise.all(
    Array.from({ length: Number(procs) }, (_, i) => run(`round ${round} process ${i + 1}`)),
  );
  for (const r of results) {
    const summary = /Tests\s+([^\n]*)/.exec(r.out)?.[1] ?? 'no summary';
    const has409 = /\b409\b/.test(r.out) && r.code !== 0;
    console.log(`${r.label}: exit ${r.code}, ${summary}${has409 ? ' (409 in output)' : ''}`);
    if (r.code !== 0) {
      failed++;
      console.log(r.out);
    }
  }
  console.log(`round ${round} took ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
console.log(failed === 0 ? 'all passed' : `${failed} process run(s) failed`);
process.exit(failed === 0 ? 0 : 1);
