import re,base64,zipfile
from pathlib import Path
root=Path(__file__).resolve().parent
dist=root/'dist'
html=(dist/'index.html').read_text(encoding='utf8')
def css_embed(match):
    text=(dist/match[1]).read_text(encoding='utf8')
    def asset(m):
        path=dist/m[1]
        if not path.exists():return m[0]
        mime='font/woff2' if path.suffix=='.woff2' else 'image/png'
        return 'url(data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode()+')'
    text=re.sub(r'url\([\"\']?([^\)\"\']+)[\"\']?\)',asset,text)
    return '<style>'+text+'</style>'
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',css_embed,html)
def script_embed(match):
    text=(dist/match[1]).read_text(encoding='utf8')
    if match[1]=='app.js':
        for image in dist.glob('*.jpg'):
            data='data:image/jpeg;base64,'+base64.b64encode(image.read_bytes()).decode()
            text=text.replace("const photoMatches =", "const imageAssets="+__import__('json').dumps({p.stem:'data:image/jpeg;base64,'+base64.b64encode(p.read_bytes()).decode() for p in dist.glob('*.jpg')})+";\nconst photoMatches =",1)
            break
        text=text.replace('${photo[1]}.jpg','${imageAssets[photo[1]]}').replace('${img}.jpg','${imageAssets[img]}')
    return '<script>'+text.replace('</script','<\\/script')+'</script>'
html=re.sub(r'<script src="([^"]+)"></script>',script_embed,html)
out=root/'重走抗联路-交互地图.html'
out.write_text(html,encoding='utf8')
with zipfile.ZipFile(root/'重走抗联路-网页源码.zip','w',zipfile.ZIP_DEFLATED) as archive:
    for file in dist.rglob('*'):
        if file.is_file():archive.write(file,file.relative_to(root))
print('Standalone HTML bytes',out.stat().st_size)
print('Source package created')
