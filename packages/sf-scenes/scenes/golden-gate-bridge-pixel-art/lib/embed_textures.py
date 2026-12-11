"""usage: embed_textures.py SCENE.vim3d -> SCENE_embedded.vim3d with textures inlined (and includes flattened)."""
import base64, io, re, sys, os
from PIL import Image
def data_url(path):
    im = Image.open(path); buf = io.BytesIO()
    if im.mode == 'RGBA': im.save(buf, 'PNG', optimize=True); mime = 'image/png'
    else: im.convert('RGB').save(buf, 'JPEG', quality=90); mime = 'image/jpeg'
    return 'data:%s;base64,%s' % (mime, base64.b64encode(buf.getvalue()).decode())
cache = {}
def rep(m):
    p = m.group(1)
    if p not in cache: cache[p] = data_url(p)
    return cache[p]
src = sys.argv[1]
def flat(path):
    out = []
    for line in open(path):
        if line.startswith('include '): out.append(flat(line.split()[1].strip()))
        else: out.append(line)
    return ''.join(out)
s = flat(src)
s = re.sub(r'(?<![\w/])(textures/[A-Za-z0-9_]+\.(png|jpg))', lambda m: rep(m), s)
open(src.replace('.vim3d', '_embedded.vim3d'), 'w').write(s)
print('embedded', len(cache), 'textures,', round(len(s)/1e6, 1), 'MB')
