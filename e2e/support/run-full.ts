// `npm run test:e2e:full` (TID-038 AC1): the whole E2E suite, held awake on macOS.
//
// A Mac that sleeps mid-run fails whichever test is in flight on wake (DEF-019), so on macOS the
// suite runs under `caffeinate -ims` (idle, system and disk sleep off while it runs). Elsewhere it
// runs directly. Extra arguments go to Playwright: `npm run test:e2e:full -- --project=mobile-dark`.
import { spawn } from 'node:child_process';

export function fullRunCommand(
  platform: string,
  args: readonly string[],
): { command: string; args: string[] } {
  const npmArgs = ['run', 'test:e2e', '--workspace', 'e2e', '--', ...args];
  return platform === 'darwin'
    ? { command: 'caffeinate', args: ['-ims', 'npm', ...npmArgs] }
    : { command: 'npm', args: npmArgs };
}

// Runs only when started directly (`node e2e/support/run-full.ts`), not when imported by a test.
if (import.meta.filename === process.argv[1]) {
  const { command, args } = fullRunCommand(process.platform, process.argv.slice(2));
  const child = spawn(command, args, { stdio: 'inherit' });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
