#!/bin/sh
# Build the private (copyrighted) arrangements: private/src/*.ly -> MIDI -> private/<id>-intermediate.json,
# plus a Beginner version made from it. Nothing in private/ is committed; only the encrypted bundle is
# (ETUDE_PASSWORD=... python3 tools/build.py). Each .ly starts with a line:  %% meta: --id ... --title "..." ...
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
for f in private/src/*.ly; do
  b=$(basename "$f" .ly)
  (cd "$T" && lilypond -dno-print-pages -s -o "$b" "$OLDPWD/$f")
  meta=$(sed -n 's/^%% meta: //p' "$f")
  eval "node tools/midi2json.js '$T/$b.midi' '$T/$b.json' --exact $meta"
  node -e "
    const fs=require('fs'); global.DOMParser=class{}; eval(fs.readFileSync('src/js/song.js','utf8')+';global.Song=Song;');
    const s=JSON.parse(fs.readFileSync('$T/$b.json')); const base=s.id.replace(/-original\$/,'');
    const mid={...s, id: base+'-intermediate', level:'intermediate'};
    fs.writeFileSync('private/'+base+'-intermediate.json', JSON.stringify(mid));
    const beg=Song.arrange(mid,'beginner'); fs.writeFileSync('private/'+base+'-beginner.json', JSON.stringify(beg));
    console.log(base, mid.measures.length, 'bars');"
done
