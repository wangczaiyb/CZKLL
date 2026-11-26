from pathlib import Path
root=Path(__file__).resolve().parent/'dist'
file=root/'app.js'
text=file.read_text(encoding='utf8')
start=text.index('// Regional geometry remains separate')
end=text.index('const journeys=',start)
text=text[:start]+'initDetailedMap(records,selectRecord,setProvince,filtered,state);\n'+text[end:]
text=text.replace("if(scroll && innerWidth<1150)","if(window.focusArchive) window.focusArchive(r);\n+  if(scroll && innerWidth<1150)".replace('\n+','\n'))
text=text.replace("$('resultCount').textContent=", "if(window.updateArchiveMap) window.updateArchiveMap();\n  $('resultCount').textContent=")
file.write_text(text,encoding='utf8')
file=root/'index.html'
text=file.read_text(encoding='utf8').replace('<link rel="stylesheet" href="style.css">','<link rel="stylesheet" href="leaflet.css"><link rel="stylesheet" href="style.css">')
text=text.replace('<script src="app.js">','<script src="leaflet.js"></script><script src="mapdata.js"></script><script src="detail-map.js"></script><script src="app.js">')
text=text.replace('地图采用区域级示意，点击区域可检索其中全部记录。','地图采用 OpenStreetMap 开源街道底图和 OpenTopoMap 地形底图，支持街道级缩放。数字标记按所属行政区聚合，坐标采用行政区中心。台账未提供每处遗址的精确经纬度，可点击地址检索进一步定位。')
text=text.replace('使用本地 SVG、CSS 立体变换和 Canvas 粒子实现。','使用 Leaflet 开源地图、CSS 立体变换和 Canvas 粒子实现。')
file.write_text(text,encoding='utf8')
file=root/'style.css'
with file.open('a',encoding='utf8') as f:
    f.write('''\n#streetMap{position:absolute;inset:0;background:#e6dfce;z-index:1;transition:transform .4s;transform-origin:50% 70%}.map-stage{cursor:default;touch-action:auto;isolation:isolate}.map-stage.tilted #streetMap{transform:perspective(1100px) rotateX(20deg) scale(1.13)}.map-status{position:absolute;z-index:500;top:12px;left:52px;right:12px;pointer-events:none;border-radius:3px;background:#4c101ad9;color:#ffdfae;font-size:9px;padding:5px 8px;max-width:330px}.map-home,.map-tilt{position:absolute;z-index:500;bottom:27px;background:#521320ed;color:#f6d6a6;border:1px solid #c99b6d;padding:6px 10px;border-radius:4px;font-size:10px}.map-home{right:12px}.map-tilt{right:90px}.leaflet-control-layers{margin-top:55px!important;color:#3c2921;font-size:10px}.leaflet-control-attribution{font:9px/1.5 Arial,sans-serif!important;background:#fffef4e8!important;color:#333!important;max-width:100%}.leaflet-control-attribution a{color:#485e70!important}.archive-marker{display:grid!important;place-items:center;background:linear-gradient(135deg,#ab2037,#65111f);border:2px solid #ffe1a5;border-radius:50%;color:#ffe5b3;box-shadow:0 3px 12px #580c1c88;font:bold 11px Arial}.map-popup{color:#4e2625;min-width:180px}.map-popup p{font-size:10px;color:#86655a}.map-popup button{display:block;width:100%;text-align:left;padding:7px 2px;border-bottom:1px solid #e7d6c0;color:#6e1825;font-size:11px}.map-popup strong{font-size:12px}.leaflet-popup-content{max-height:260px;overflow:auto}.map-panel .map-stage{margin-top:14px}.map-note a{color:#edc68f;text-decoration:underline}\n''')
print('Detailed map integrated')
