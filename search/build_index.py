#!/usr/bin/env python3
"""Rebuild the picture search index after adding images. Needs Python with Pillow, and Node.js.
usage: python search/build_index.py"""
import json, os, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
files = []
for top in ('authors', 'various'):
    for d, _, names in os.walk(os.path.join(root, top)):
        for n in names:
            if n.lower().endswith('.xex') and os.path.exists(os.path.join(d, n[:-4] + '.png')):
                files.append(os.path.relpath(os.path.join(d, n), root).replace(os.sep, '/'))
files.sort(key=lambda s: (s.lower(), s))
def load(f):
    im = Image.open(os.path.join(root, f[:-4] + '.png')).convert('RGB')
    return (im if im.size == (336, 240) else im.resize((336, 240))).tobytes()
with tempfile.TemporaryDirectory() as t:
    raw = os.path.join(t, 'pictures.rgb')
    with open(raw, 'wb') as out, ThreadPoolExecutor(8) as ex:
        for b in ex.map(load, files): out.write(b)
    subprocess.run(['node', os.path.join(here, 'build_index.js'), raw, os.path.join(here, 'index.bin')], check=True)
with open(os.path.join(here, 'index.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump(files, f, ensure_ascii=False, separators=(',', ':'))
