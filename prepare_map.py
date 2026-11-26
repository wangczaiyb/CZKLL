import json, urllib.request, concurrent.futures
from pathlib import Path
root=Path(__file__).resolve().parent
codes=[230000,220000,210000,150000]
def fetch(code):
    url=f'https://geo.datav.aliyun.com/areas_v3/bound/{code}_full.json'
    with urllib.request.urlopen(url,timeout=25) as response:
        return json.load(response)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    docs=list(pool.map(fetch,codes))
features=[f for doc in docs for f in doc['features']]
centers=[f['properties'] for f in features]
centers+=json.loads((root.parent/'centers.json').read_text(encoding='utf8'))
out={'type':'FeatureCollection','features':features}
(root/'dist'/'mapdata.js').write_text('window.ADMIN='+json.dumps(out,ensure_ascii=False)+';window.CENTERS='+json.dumps(centers,ensure_ascii=False)+';',encoding='utf8')
print('Administrative city boundaries',len(features),'city and county centers',len(centers))
