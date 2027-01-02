// Cached, budgeted Workers AI calls. Every response is kept; nothing is called twice.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
const DIR = new URL('./cache/', import.meta.url).pathname;
const LOG = new URL('./spend.jsonl', import.meta.url).pathname;
export const BUDGET = 2480; // the limit is 2,500; the check adds the next call's upper bound
export const neurons = (u) => (u.prompt_tokens * 26668 + u.completion_tokens * 204805) / 1e6;
export const spent = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').reduce((a, l) => a + JSON.parse(l).n, 0) : 0;
export async function call(system, user, maxTokens, label) {
  const body = JSON.stringify({ messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: maxTokens, temperature: 0 });
  const f = DIR + createHash('sha256').update(body).digest('hex').slice(0, 20) + '.json';
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  if (process.env.NOCALL) throw new Error('cache miss in NOCALL mode: ' + label);
  const upper = ((system.length + user.length) / 3 * 26668 + maxTokens * 204805) / 1e6;
  const before = spent();
  if (before + upper > BUDGET) throw new Error(`BUDGET: spent ${before.toFixed(0)}, next up to ${upper.toFixed(0)}`);
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts/72f8c2f186ccd349773a913a4e07e8e5/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast', { method: 'POST', headers: { Authorization: 'Bearer dummy', 'Content-Type': 'application/json' }, body });
  const j = await r.json();
  if (!j.success) throw new Error(JSON.stringify(j).slice(0, 500));
  const out = { response: j.result.response, usage: j.result.usage, label, user };
  writeFileSync(f, JSON.stringify(out));
  const n = neurons(j.result.usage);
  appendFileSync(LOG, JSON.stringify({ label, n, in: j.result.usage.prompt_tokens, out: j.result.usage.completion_tokens }) + '\n');
  console.error(label, j.result.usage.prompt_tokens, j.result.usage.completion_tokens, n.toFixed(1), 'total', (before + n).toFixed(0));
  return out;
}
