"""Build dist/ : a single self-contained index.html (+ PWA manifest, service worker, icons)."""
import json, os, glob, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, DIST = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'dist')
VEXFLOW = 'https://cdn.jsdelivr.net/npm/vexflow@4.2.3/build/cjs/vexflow.js'
os.makedirs(DIST, exist_ok=True)
songs = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(ROOT, 'songs', '*.json'))) if not p.endswith('.enc.json')]
order = {'beginner': 0, 'intermediate': 1, 'original': 2}
songs.sort(key=lambda s: (s.get('sort', 50), s['title'], order.get(s['level'], 3)))

# Private songs (copyrighted arrangements for Dan's own use): plaintext JSON lives in private/ (git-ignored,
# copy kept in the project files). They ship only encrypted, in songs/private.enc.json, which the app unlocks
# with a password. Re-encrypt with:  ETUDE_PASSWORD=... python3 tools/build.py
# The salt is kept between builds so a device that is already unlocked stays unlocked.
import base64, gzip
ENC = os.path.join(ROOT, 'songs', 'private.enc.json')
pw = os.environ.get('ETUDE_PASSWORD')
priv_files = sorted(glob.glob(os.path.join(ROOT, 'private', '*.json')))
if pw and priv_files:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    from cryptography.hazmat.primitives import hashes
    old = json.load(open(ENC)) if os.path.exists(ENC) else {}
    salt = base64.b64decode(old['salt']) if 'salt' in old else os.urandom(16)
    it = old.get('iter', 250000)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=it).derive(pw.encode())
    psongs = [json.load(open(p)) for p in priv_files]
    psongs.sort(key=lambda s: (s.get('sort', 50), s['title'], order.get(s['level'], 3)))
    iv = os.urandom(12)
    data = AESGCM(key).encrypt(iv, gzip.compress(json.dumps(psongs, separators=(',', ':')).encode(), mtime=0), None)
    b = lambda x: base64.b64encode(x).decode()
    json.dump({'v': 1, 'iter': it, 'salt': b(salt), 'iv': b(iv), 'data': b(data)}, open(ENC, 'w'))
    print('encrypted', len(psongs), 'private songs')
private = open(ENC).read() if os.path.exists(ENC) else None
html = open(os.path.join(SRC, 'index.html')).read()
js = ''.join(open(os.path.join(SRC, 'js', f)).read() + '\n' for f in ['samples.js', 'audio.js', 'input.js', 'song.js', 'score.js', 'hands.js'])
app = open(os.path.join(SRC, 'js', 'app.js')).read()
scripts = (f'<script src="{VEXFLOW}"></script>\n'
           f'<script>window.SONGS={json.dumps(songs, separators=(",", ":"))};</script>\n'
           + (f'<script>window.PRIVATE_SONGS={private};</script>\n' if private else '')
           + 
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
