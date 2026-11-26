import json, shutil, sys
from pathlib import Path
import openpyxl
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parent
work=root.parent
source=work.parent
files=[source/'东北三省一区抗联遗址遗迹、烈士陵园、展馆、纪念设施总台账2.xlsx',source/'东北三省一区抗联遗址遗迹、烈士陵园、展馆、纪念设施台账（市县级以上）2.xlsx']
records=[]
for bi,file in enumerate(files):
    book=openpyxl.load_workbook(file,read_only=True,data_only=True)
    count=0
    for sheet in book:
        for ri,row in enumerate(sheet.iter_rows(values_only=True),1):
            if len(row)>1 and isinstance(row[0],(int,float)) and row[1]:
                values=[str(v).strip() if v is not None else '' for v in row]
                values+=['']*max(0,8-len(values))
                entry=dict(zip(['serial','name','region','address','level','kind','background','status'],values[:8]))
                entry.update(id=f'{bi}-{sheet.title}-{ri}',source=bi,row=ri,sheet=sheet.title,province=next((p for p in ['黑龙江','吉林','辽宁','内蒙古'] if p in values[2]),'其他'))
                records.append(entry)
                count+=1
    print(file.name,count)
    book.close()
data={'records':records,'sources':[f.name for f in files]}
out=root/'dist'
(out/'data.js').write_text('window.ATLAS='+json.dumps(data,ensure_ascii=False)+';',encoding='utf8')
shutil.copy(work/'d3.min.js',out/'d3.min.js')
geo=json.loads((work/'regions.json').read_text(encoding='utf8'))
(out/'geo.js').write_text('window.GEO='+json.dumps(geo,ensure_ascii=False)+';',encoding='utf8')
manifest=json.loads((work/'photo-manifest.json').read_text(encoding='utf8'))
for k,v in manifest.items():
    print('PHOTO',k, {x:str(y)[:160] for x,y in v.items() if x!='data'})
content=json.loads((work/'content.json').read_text(encoding='utf8'))
(out/'stories.js').write_text('window.STORIES='+json.dumps(content,ensure_ascii=False)+';',encoding='utf8')
import base64
for k,v in manifest.items():
    raw=v.get('data','')
    if raw.startswith('data:'):
        (out/(k+'.jpg')).write_bytes(base64.b64decode(raw.split(',')[1]))
shutil.copy(work/'fonts'/'antl-title.woff2',out/'title.woff2')
print('TOTAL',len(records),'REGIONS',sorted(set(r['province'] for r in records)))
