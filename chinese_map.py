from pathlib import Path
import json
root=Path(__file__).resolve().parent
style=json.loads((root/'map-style.json').read_text(encoding='utf8'))
count=0
for layer in style['layers']:
    layout=layer.get('layout',{})
    field=layout.get('text-field')
    if layer['type']=='symbol' and field and 'name' in json.dumps(field):
        layout['text-field']=['coalesce',['get','name:zh'],['get','name:zh-Hans'],['get','name:nonlatin'],['get','name']]
        count+=1
for source in style.get('sources',{}).values():
    if 'attribution' in source:
        source['attribution']=source['attribution'].replace('contributors','贡献者')
(root/'dist'/'chinese-style.js').write_text('window.ZH_STYLE='+json.dumps(style,ensure_ascii=False)+';',encoding='utf8')
file=root/'dist'/'index.html'
text=file.read_text(encoding='utf8').replace('href="leaflet.css"','href="maplibre-gl.css"').replace('<script src="leaflet.js"></script>','<script src="maplibre-gl.js"></script><script src="chinese-style.js"></script>').replace('src="detail-map.js"','src="vector-map.js"')
text=text.replace('地图采用 OpenStreetMap 开源街道底图和 OpenTopoMap 地形底图，支持街道级缩放。','地图采用 OpenFreeMap / OpenStreetMap 开源矢量底图，地名设为中文优先，支持街道级缩放、旋转和真实三维视角。')
text=text.replace('Leaflet 开源地图','MapLibre 开源地图')
file.write_text(text,encoding='utf8')
file=root/'dist'/'style.css'
with file.open('a',encoding='utf8') as f:
    f.write('''\n.vector-marker{width:32px;height:32px;padding:0}.maplibregl-ctrl-attrib{font:9px/1.5 Arial,sans-serif!important;background:#fffef4ed!important;color:#333!important;max-width:100%}.maplibregl-ctrl-attrib a{color:#485e70!important}.maplibregl-popup-content{max-height:280px;overflow:auto;padding:15px}.maplibregl-ctrl-group button{color:#333}.maplibregl-ctrl-top-left{top:7px}.maplibregl-ctrl-bottom-left{bottom:0}.maplibregl-ctrl-scale{color:#222;background:#fffdf4d9}.map-status{right:15px}.map-tilt,.map-home{bottom:34px}\n''')
print('Chinese-first label layers',count)
