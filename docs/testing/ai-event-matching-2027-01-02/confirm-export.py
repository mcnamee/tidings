import json,urllib.request
def q(sql):
    req=urllib.request.Request("https://api.cloudflare.com/client/v4/accounts/72f8c2f186ccd349773a913a4e07e8e5/d1/database/7ed435d8-85d0-4a7c-b149-985649f40849/query",data=json.dumps({"sql":sql}).encode(),headers={"Authorization":"Bearer dummy","Content-Type":"application/json"})
    r=json.load(urllib.request.urlopen(req))['result'][0]
    return r['results'],r['meta']
start=1797379200  # 2026-12-16 00:00 UTC
end=1798156800+0  # 2026-12-25 00:00 UTC
last=0;rows=[];read=0
while True:
    r,m=q(f"SELECT e.id,e.feed_id,e.story_id,e.event_id,e.fetched_at,e.published_at,e.title,e.summary,e.topics,x.vec,ue.hidden,ue.is_read,ue.read_at FROM entry_embeddings x JOIN entries e ON e.id=x.entry_id LEFT JOIN user_entries ue ON ue.entry_id=e.id WHERE x.entry_id>{last} AND e.fetched_at>={start} AND e.fetched_at<{end} ORDER BY x.entry_id LIMIT 700")
    read+=m.get('rows_read',0)
    if not r: break
    rows+=r;last=r[-1]['id']
open('pool.jsonl','w').write('\n'.join(json.dumps(x,ensure_ascii=False) for x in rows)+'\n')
ev,_=q("SELECT * FROM news_events")
json.dump(ev,open('events.json','w'))
print(len(rows),read,len(ev))
