import json,collections
W='''15737 15841 16005 16069 16103 16154 16169 16630 16839 16266 16554 16557 16930 16969 16977 17348 17473 17510 17574 17584 17603 16243 17170 17190 17206 17339 16018
15830 15844 15845 17346 17499 17551 15835 16168 17000 17005 17017 17161 17179 17328 17448 17470 17483 16679 16714 16796 15985 16151 16939 16983 17181
16343 16697 16734 16651 16030 16246 16590 16620 16883 16984 17016 17021 17155 17595 16041 16271 16631 16726 16744 16258 16149 16478 16112 16664 16950 17244 17447 17481 17496
16588 16595 16711 16805 16903 17165 17172 17198 17213 17453 17469 17308 16653 16667 16717 16787 16886 17002 17004 17006 17025 16640 16904 16916 16933 17022 17148 17156 17157 17233
17143 17228 17306 17344 17484 17516 17539 17559 17615 15919 17505 17485 17582 17541'''.split()
B='''15809 15842 15848 15876 16223 16836 15863 16040 16914 16965 17463 16782 15875 16431 16480 17314 17316 16881 15884 16597 16574 16602 16636 16645 16853 17437 16499 16593 16666 16784 17456 17500 16488 17560'''.split()
W=set(map(int,W)); B=set(map(int,B))
D=json.load(open('dec065.json'))
json.dump({d['id']:('W' if d['id'] in W else 'B' if d['id'] in B else 'R') for d in D if d['choice']},open('judge.json','w'))
ch=[d for d in D if d['choice']]
assert not (W|B)-{d['id'] for d in ch}, (W|B)-{d['id'] for d in ch}
J=json.load(open('judge.json'))
def score(name,f):
    s=[J[str(d['id'])] for d in ch if f(d)]
    c=collections.Counter(s); n=len(s)
    if n: print(f"{name:38s} n={n:3d} R={c['R']} B={c['B']} W={c['W']}  strict={c['R']/n:.0%} lenient={(c['R']+c['B'])/n:.0%}")
for lo,hi in [(0,.65),(.65,.70),(.70,.73),(.73,.77),(.77,1)]:
    score(f'cos {lo}-{hi}',lambda d:lo<=d['choice']['cos']<hi)
for fl in [.6,.65,.70,.72,.73,.74,.75]: score(f'floor {fl}',lambda d:d['choice']['cos']>=fl)
S=json.load(open('states.json'))
base={int(k):v for k,v in S['base']['ev'].items()}
sz=lambda d: sum(v==base.get(d['choice']['anchor']) for v in base.values())
hd={d['id'] for d in ch if sz(d)>=5}
for fl in [.65,.70,.73]: score(f'floor {fl}, headed event (base>=5)',lambda d:d['choice']['cos']>=fl and d['id'] in hd)
for fl in [.65,.70,.73]: score(f'floor {fl}, event base>=10',lambda d:d['choice']['cos']>=fl and sz(d)>=10)
top=lambda d: d['choice']['cos']==max(c['cos'] for c in d['cands'])
score('chose nearest',top); score('chose not nearest',lambda d:not top(d))
