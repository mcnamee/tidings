import json,collections,re,datetime as dt
R={r['id']:r for r in map(json.loads,open('pool.jsonl'))}
S=json.load(open('states.json'));J={int(k):v for k,v in json.load(open('judge.json')).items()}
base=S['base']['ev']
casW={16481,16752,16783,16856,16870,16958,16959,17039,17449,17475,17476};casB={17062}
embW={16111,16843};embB={17482,15736,16223,16595,16888,16947}
iran=[17511,17513,17518,17520,17523,17531,17532,17533,17544,17545,17553,17557,17566,17567,17568,17573,17583,17585,17587,17589,17591,17592,17597,17598,17606,17608,17609,17610,17614,17616]
cuba=[r['id'] for r in R.values() if r['fetched_at']>=1798440000 and re.search('Cuba|Havana',r['title'] or '')]
def label(s,i):
    if str(i) in base or s['how'][str(i)]!='ai':
        if i in casW or i in embW: return 'W'
        if i in casB or i in embB: return 'B'
        return J.get(i,'R') if str(i) not in base else 'R'
    return J[i]
T0=1798329600;T1=max(r['fetched_at'] for r in R.values())
print('cuba denom',len(cuba))
for k in ['base','f065','f070','f073','f075','f070s10','f073s10']:
    s=S[k];e=collections.defaultdict(list)
    for i,v in s['ev'].items(): e[v].append(int(i))
    top=sorted(e,key=lambda v:-len(e[v]))[:20]
    n=w=b=0;mixS=mixL=0
    for v in top:
        l=[label(s,i) for i in e[v]];n+=len(l);cw=l.count('W');cb=l.count('B');w+=cw;b+=cb
        mixS+= (cw+cb>=2 and (cw+cb)/len(l)>.15); mixL+=(cw>=2 and cw/len(l)>.15)
    ic=collections.Counter(s['ev'].get(str(i)) for i in iran if s['ev'].get(str(i)) is not None)
    cc=collections.Counter(s['ev'].get(str(i)) for i in cuba if s['ev'].get(str(i)) is not None)
    extra=[int(i) for i in s['ev'] if i not in base and R[int(i)]['fetched_at']>=T0]
    el=collections.Counter(label(s,i) for i in extra)
    lost=len([i for i in base if i not in s['ev'] and R[int(i)]['fetched_at']>=T0])
    cubamax=max(len(e[v]) for v in e)
    # breaking, hourly
    def avail(i): return R[i]['fetched_at']+600 if s['how'][str(i)]=='ai' else s['at'][str(i)]
    hist=collections.Counter();stories=set();wrong_cards=0;cards=0
    h=T0
    while h<=T1:
        q=[]
        for v,ms in e.items():
            m=[i for i in ms if avail(i)<=h and R[i]['fetched_at']>h-86400 and R[i]['hidden']==0]
            if len(m)<5 or len({R[i]['feed_id'] for i in m})<2: continue
            if h-max(R[i]['fetched_at'] for i in m)>43200: continue
            if not any(not(R[i]['is_read'] and (R[i]['read_at'] or 0)<=h) for i in m): continue
            q.append((len(m),max(R[i]['fetched_at'] for i in m),v,m))
        q.sort(reverse=True,key=lambda x:(x[0],x[1]))
        hist[min(len(q),4)]+=1
        for x in q[:3]:
            stories.add(x[2]);cards+=1
            bad=sum(label(s,i)=='W' for i in x[3]); wrong_cards+= (bad>=2 and bad/len(x[3])>.15)
        h+=3600
    hrs=sum(hist.values())
    print(f"{k:8s} topN={n} memberP strict={(n-w-b)/n:.1%} lenient={(n-w)/n:.1%} eventsMixed(strict/lenient)={mixS}/{mixL} of 20 | Iran largest {ic.most_common(1)[0][1]}/30 any {sum(ic.values())} | Cuba largest {cc.most_common(1)[0][1]}/{len(cuba)} any {sum(cc.values())} maxsize {cubamax} | extra {len(extra)} R{el['R']} B{el['B']} W{el['W']} lost {lost} | breaking hrs {hrs} mean {sum(min(a,3)*c for a,c in hist.items())/hrs:.2f} hist {[hist[i] for i in range(5)]} distinct {len(stories)} mixedcardhrs {wrong_cards}/{cards}")
