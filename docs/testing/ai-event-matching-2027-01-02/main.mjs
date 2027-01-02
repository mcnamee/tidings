import { runAsk } from './rule.mjs';
import { spent } from './ai.mjs';
import { writeFileSync } from 'node:fs';
const decisions = new Map();
const st = await runAsk({ gate: 0.65, floor: 0.65, decisions });
writeFileSync('dec065.json', JSON.stringify([...decisions.values()]));
const d = [...decisions.values()];
console.log('asked', d.length, 'answered', d.filter((x) => x.answered).length, 'chose', d.filter((x) => x.choice).length, 'spent', spent().toFixed(0));
