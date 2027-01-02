import { createState, replay, candidates, centroids } from './engine.mjs';
const FROM = 1798329600; let T=0, n={0.6:0,0.65:0,0.7:0}, nc={0.6:0,0.65:0,0.7:0}, big={0.7:0}, evq=0;
await replay(createState(), { afterTick: (s, ids) => { const cen = centroids(s); for (const id of ids) { const r = s.get(id); if (r.fetchedAt < FROM) continue; T++; if (r.eventId !== null) continue; const c = candidates(s, id, {}, cen); for (const f of [0.6,0.65,0.7]) { const m=c.filter(x=>x.cos>=f); if (m.length) { n[f]++; nc[f]+=m.length; } } if (candidates(s,id,{minMembers:10},cen).some(x=>x.cos>=0.7)) big[0.7]++; } } });
console.log('entries', T, 'with candidate', n, 'cands', nc, 'big>=.7', big);
