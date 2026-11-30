"""Build dist/ : a single self-contained index.html (+ PWA manifest, service worker, icons)."""
import json, os, glob, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, DIST = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'dist')
VEXFLOW = 'https://cdn.jsdelivr.net/npm/vexflow@4.2.3/build/cjs/vexflow.js'
os.makedirs(DIST, exist_ok=True)
songs = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(ROOT, 'songs', '*.json')))]
order = {'easy': 0, 'advanced': 1}
songs.sort(key=lambda s: (s['title'], order.get(s['level'], 2)))
html = open(os.path.join(SRC, 'index.html')).read()
js = ''.join(open(os.path.join(SRC, 'js', f)).read() + '\n' for f in ['samples.js', 'audio.js', 'input.js', 'song.js', 'score.js', 'hands.js'])
app = open(os.path.join(SRC, 'js', 'app.js')).read()
scripts = (f'<script src="{VEXFLOW}"></script>\n'
           f'<script>window.SONGS={json.dumps(songs, separators=(",", ":"))};</script>\n'
           f'<script>\n{js}\n{app}\n</script>')
single = html.replace('<!--SCRIPTS-->', scripts)
# artifact / standalone copy (no manifest)
open(os.path.join(DIST, 'etude.html'), 'w').write(single.replace('<!--MANIFEST-->', ''))
# PWA copy
pwa = single.replace('<!--MANIFEST-->', '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192.png">')
open(os.path.join(DIST, 'index.html'), 'w').write(pwa)
# artifact copy: no document skeleton (the host adds it)
import re
art = single.replace('<!--MANIFEST-->', '')
art = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>\s*', '', art, flags=re.I)
art = art.replace('<meta charset="utf-8">\n', '').replace('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n', '')
art = re.sub(r'</head>\s*<body>', '', art).replace('</body>\n</html>', '')
art = art.replace('<title>Etude Piano</title>', '<title>Etude Piano</title>\n<meta name="claude:viewport-fit-sides" content="cover">', 1)
open(os.path.join(DIST, 'artifact.html'), 'w').write(art)
for f in ['manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png']:
    p = os.path.join(SRC, f)
    if os.path.exists(p): shutil.copy(p, DIST)
print('built', len(songs), 'songs,', os.path.getsize(os.path.join(DIST, 'index.html')) // 1024, 'KB')

# GitHub Pages copy (served from /docs on main)
import hashlib
DOCS = os.path.join(ROOT, 'docs'); os.makedirs(DOCS, exist_ok=True)
ver = hashlib.sha1(pwa.encode()).hexdigest()[:10]
open(os.path.join(DOCS, 'index.html'), 'w').write(pwa)
open(os.path.join(DOCS, 'sw.js'), 'w').write(open(os.path.join(SRC, 'sw.js')).read().replace("'etude-v1'", f"'etude-{ver}'"))
for f in ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']: shutil.copy(os.path.join(SRC, f), DOCS)
open(os.path.join(DOCS, '.nojekyll'), 'w').write('')
print('docs/ ready, cache', ver)
