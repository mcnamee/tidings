# Scores the confirming replay. Labels are by hand (title, and summary where needed), one labeller:
# W = a different event from the story's founding one, B = borderline, everything else right.
import json, collections
R = {r['id']: r for r in map(json.loads, open('pool.jsonl'))}
cut, T0 = 1798036359, 1797552000
W = set(map(int, '''12979 13006 13705 13948 14065 14315 14328 14333 14424 14462 14498 14718 14727 14744 13993 14072 14101 14436 14452 14728 14743 14754
12131 14736 14648 14058 14179 14401 14423 14482 14554 14710 14602'''.split()))
B = set(map(int, '''13806 14731 13621 13053 14073 13343 12187 11990 12565 12713 13029 13975 13236 14343 13470 13558 13615
13013 13150 13203 13359 13416 13518 14104 14269 14296 14105 14245 14273 14345 14357 14502 14519 14640 14660 14735 12042 13825'''.split()))
cov = {
 'Nvidia scandal': '13061 13099 13120 13206 13225 13280 13724 14099',
 'Chip export bill': '13720 13814 13819 13835 13919 13975 13981 14084 14169 14172 14177 14178 14343 14366 14367 14433 14457 14476 14570 14583 14653 14716 14734',
 'Trump-Eisenkot meeting': '14012 14228 14268 14323 14360 14370 14395 14523 14563 14577 14581 14618 14623 14667 14701 14733 14761 14783 14797',
 'Lords reform': '12823 12958 12959 12982 13070 13096 13102 13159 13294 13346 13460 13652 13728 13736 13746 13748',
 'Israel protests': '12871 12967 13493 13510 13517 13546 13559 13619 13633 13732 13764 13984 14069 14076 14624',
 'Epstein veto': '12826 12953 13002 13008 13197 13286 13344 13470 13558 13615 13761 13992',
 'Ferrari / Vasseur exit': '12977 12983 12991 13001 13005 13353 13375 13656 13693 14358 14517',
 'Syria peacekeeper strike': '12954 13034 13373 13387 14782',
}
states = {k: json.load(open(f'state-{k}.json')) for k in ('base', 'ai')}
for k, s in states.items():
    s['ev'] = {int(i): v for i, v in s['ev'].items() if R[int(i)]['fetched_at'] <= cut}
for k, s in states.items():
    e = collections.defaultdict(list)
    for i, v in s['ev'].items(): e[v].append(i)
    top = sorted(e, key=lambda v: -len(e[v]))[:20]
    n = w = b = mixS = mixL = 0
    for v in top:
        cw = sum(i in W for i in e[v]); cb = sum(i in B for i in e[v]); m = len(e[v])
        n += m; w += cw; b += cb
        mixS += cw + cb >= 2 and (cw + cb) / m > .15; mixL += cw >= 2 and cw / m > .15
        if k == 'ai' and cw + cb: print(f'   story {v}: {m} members, W {cw}, B {cb}')
    print(f'{k}: top20 members {n} W {w} B {b} precision strict {(n-w-b)/n:.1%} lenient {(n-w)/n:.1%}; one-event stories strict {20-mixS} lenient {20-mixL} of 20')
    def avail(i): return R[i]['fetched_at'] + 600 if s['how'][str(i)] == 'ai' else s['at'][str(i)]
    hist = collections.Counter(); stories = set(); cards = bad = 0; h = T0
    while h <= cut:
        q = []
        for v, ms in e.items():
            m = [i for i in ms if avail(i) <= h and R[i]['fetched_at'] > h - 86400 and R[i]['hidden'] == 0]
            if len(m) < 5 or len({R[i]['feed_id'] for i in m}) < 2 or h - max(R[i]['fetched_at'] for i in m) > 43200: continue
            if not any(not (R[i]['is_read'] and (R[i]['read_at'] or 0) <= h) for i in m): continue
            q.append((len(m), max(R[i]['fetched_at'] for i in m), v, m))
        q.sort(reverse=True, key=lambda x: (x[0], x[1]))
        hist[min(len(q), 4)] += 1
        for x in q[:3]:
            stories.add(x[2]); cards += 1
            c = sum(i in W for i in x[3]); bad += c >= 2 and c / len(x[3]) > .15
        h += 3600
    hrs = sum(hist.values())
    print(f'{k}: breaking hours {hrs} mean cards {sum(min(a,3)*c for a,c in hist.items())/hrs:.2f} hist0-4 {[hist[i] for i in range(5)]} distinct {len(stories)} mixed card-hours {bad}/{cards}')
    for name, ids in cov.items():
        ids = [int(x) for x in ids.split() if int(x) in R and R[int(x)]['fetched_at'] <= cut]
        c = collections.Counter(s['ev'][i] for i in ids if i in s['ev'])
        print(f'   cover {name:26s} {len(ids):3d} largest {c.most_common(1)[0][1] if c else 0} any {sum(c.values())}')
base, ai = states['base'], states['ai']
extra = [i for i in ai['ev'] if i not in base['ev'] and R[i]['fetched_at'] >= T0]
for nm, l in (('all extra', extra), ('AI joins', [i for i in extra if ai['how'][str(i)] == 'ai']), ('extra by embedding', [i for i in extra if ai['how'][str(i)] != 'ai'])):
    w = sum(i in W for i in l); b = sum(i in B for i in l); n = len(l)
    print(f'{nm}: {n} right {n-w-b} borderline {b} wrong {w} ({w/n:.0%} wrong, {(w+b)/n:.0%} wrong or borderline)')
j = [i for i in extra if ai['how'][str(i)] == 'ai']
f1 = [i for i in j if ai['ev'][i] == 16]
print('AI joins to the F1 story', len(f1), 'wrong', sum(i in W for i in f1), '| other stories', len(j) - len(f1), 'wrong', sum(i in W for i in j if i not in f1))

D = json.load(open('decisions.json'))['decisions']
def lab(i): return 'W' if i in W else 'B' if i in B else 'R'
Y = [d for d in D if d.get('yes')]
print('\nevery AI choice (incl. ones the embedding rule grouped anyway):', collections.Counter(lab(d['id']) for d in Y))
for lo, hi in ((.70, .73), (.73, .75), (.75, .80)):
    print(f'  cos {lo}-{hi}', collections.Counter(lab(d['id']) for d in Y if lo <= d['cos'] < hi), 'said None', sum(1 for d in D if not d['fill'] and not d['yes'] and lo <= d['cos'] < hi))
names = collections.OrderedDict()
for d in D:
    if not d['fill']: names.setdefault((d['ev'], d['name']), []).append(d)
for (ev, n), l in names.items():
    print(f'  {ev:4d} {n[:45]:45s} asked {len(l):2d} yes {sum(d["yes"] for d in l):2d}', dict(collections.Counter(lab(d['id']) for d in l if d['yes'])))
