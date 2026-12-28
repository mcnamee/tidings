// Replay of TID-086 story rule (shipped code) + ADR 0026 section 2 event rule (ported; events.ts not written yet).
import { readFileSync } from 'node:fs';
const W=new URL('../../../apps/worker/src/recommend', import.meta.url).pathname;
const { groupBatch, prepareEntries, DEFAULT_STORY_PARAMS } = await import(W+'/stories.ts');
const { decodeQuantised } = await import(W+'/vector.ts');
export const rows = readFileSync(process.env.POOL ?? 'pool.jsonl','utf8').trim().split('\n').map(JSON.parse).sort((a,b)=>a.id-b.id);
const N=rows.length, D=384;
const V = rows.map(r=>{const b=Buffer.from(r.vec,'base64');const s=b.readFloatLE(0);const v=new Float64Array(D);let n=0;for(let i=0;i<D;i++){v[i]=b.readInt8(4+i)*s/127;n+=v[i]*v[i];}n=Math.sqrt(n);for(let i=0;i<D;i++)v[i]/=n;return v;});
const dot=(a,b)=>{let s=0;for(let i=0;i<D;i++)s+=a[i]*b[i];return s;};
export {V,dot};
// ticks: one embed run per fetch minute (at most 25, newest first), then GROUP_CHUNK=8 ascending
function ticks(){const t=new Map();rows.forEach((r,i)=>{const k=Math.floor(r.fetched_at/60);if(!t.has(k))t.set(k,[]);t.get(k).push(i);});
 const out=[];let q=[];for(const [k,ids] of [...t].sort((a,b)=>a[0]-b[0])){let rest=[...ids];while(rest.length){const run=rest.slice(-25);rest=rest.slice(0,-25);out.push(run);}}return out;}
export function replay(Tc,Ts,{absorb=true}={}){
 const story=prepareEntries(rows.map(r=>({id:r.id,feedId:r.feed_id,storyId:null,fetchedAt:r.fetched_at,vec:r.vec})));
 const ev=new Array(N).fill(null);const how=new Array(N).fill(null);let next=1;let embedded=0;const at=new Array(N).fill(null);
 const WIN=48*3600, ABS=24*3600;
 for(const run of ticks()){
  embedded=Math.max(embedded,Math.max(...run)+1);
  for(let c=0;c<run.length;c+=8){
   const chunk=run.slice(c,c+8).sort((a,b)=>a-b);
   const lo=Math.max(0,embedded-500);
   const poolIdx=[];for(let i=lo;i<embedded;i++)poolIdx.push(i);
   const so=groupBatch(story.slice(lo,embedded),chunk.map(i=>rows[i].id),DEFAULT_STORY_PARAMS);
   for(const l of so.labels){const e=story.find(x=>x.id===l.id);if(e)e.storyId=l.storyId;}
   const now=Math.max(...chunk.map(i=>rows[i].fetched_at));
   const floor=now-WIN;
   const mem=new Map();
   for(const i of poolIdx) if(ev[i]!==null&&rows[i].fetched_at>=floor){let m=mem.get(ev[i]);if(!m)mem.set(ev[i],m={sum:new Float64Array(D),c:null});for(let k=0;k<D;k++)m.sum[k]+=V[i][k];}
   const cen=m=>{if(!m.c){let n=0;for(let k=0;k<D;k++)n+=m.sum[k]**2;n=Math.sqrt(n);m.c=m.sum.map(x=>x/n);}return m.c;};
   const touched=new Set();
   const join=(i,e,why)=>{at[i]=now;ev[i]=e;how[i]=why;touched.add(e);let m=mem.get(e);if(!m)mem.set(e,m={sum:new Float64Array(D),c:null});for(let k=0;k<D;k++)m.sum[k]+=V[i][k];m.c=null;};
   for(const i of chunk){
    if(ev[i]!==null)continue;
    const fl=rows[i].fetched_at-WIN;
    const sid=story[i].storyId;
    if(sid!==null){const j=poolIdx.find(j=>j!==i&&story[j].storyId===sid&&ev[j]!==null&&rows[j].fetched_at>=fl);if(j!==undefined){join(i,ev[j],'story');continue;}}
    let best=null,bs=-1;for(const [e,m] of mem){const s=dot(V[i],cen(m));if(s>bs){bs=s;best=e;}}
    if(best!==null&&bs>=Tc){join(i,best,'centroid');continue;}
    let p=null,ps=-1;for(const j of poolIdx){if(j===i||ev[j]!==null||rows[j].feed_id===rows[i].feed_id||rows[j].fetched_at<fl)continue;const s=dot(V[i],V[j]);if(s>ps){ps=s;p=j;}}
    if(p!==null&&ps>=Ts){const e=next++;join(p,e,'seed');join(i,e,'seed');}
   }
   if(absorb) for(const e of [...touched]){const cc=cen(mem.get(e)).slice();
     for(const j of poolIdx){if(ev[j]===null&&rows[j].fetched_at>=now-ABS&&dot(V[j],cc)>=Tc)join(j,e,'absorb');}}
  }
 }
 return {ev,how,at,story:story.map(s=>s.storyId)};
}
