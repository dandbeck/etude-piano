#!/bin/sh
# Rebuild the built-in (public-domain) songs from sources/ and make their Beginner / Intermediate versions.
# Needs: python3 + music21, node, lilypond (for the Mutopia .ly sources).
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
# Mutopia LilyPond sources (repeats unfolded for MIDI) -> MIDI -> song JSON
(cd "$T" && lilypond -dno-print-pages -s -o elise "$OLDPWD/sources/fur_Elise_WoO59-unfolded.ly" && lilypond -dno-print-pages -s -o hall "$OLDPWD/sources/mountain-king-unfolded.ly")
node tools/midi2json.js "$T/elise.midi" songs/fur-elise-original.json --id fur-elise --title "Für Elise" --composer "Ludwig van Beethoven" --fifths 0 --minor --time 3/8 --pickup 0.5 --bpm 66 --sort 2 \
  --source "Mutopia Project, Für Elise WoO 59 (public domain typesetting), mutopiaproject.org"
node tools/midi2json.js "$T/hall.midi" songs/mountain-king-original.json --id mountain-king --title "In the Hall of the Mountain King" --composer "Edvard Grieg" --fifths 2 --minor --time 4/4 --bpm 120 --sort 3 \
  --source "Mutopia Project, Grieg op. 46 no. 4 for piano (public domain typesetting), mutopiaproject.org"
# (Gymnopédie: the chords on the treble staff are played by the left hand, see tools/lhchords.js)
# More Mutopia LilyPond sources (each \score wrapped in \unfoldRepeats, old syntax updated with convert-ly)
MP="Mutopia Project (mutopiaproject.org)"
for n in gymnopedie_1 wtk1-prelude1 Chop-28-4 chopin_nocturne_op9_n2 K545-1 debussy_clair_de_lune; do
  (cd "$T" && lilypond -dno-print-pages -s -o "$n" "$OLDPWD/sources/$n-unfolded.ly")
done
node tools/midi2json.js "$T/gymnopedie_1.midi" songs/gymnopedie-original.json --id gymnopedie --title "Gymnopédie No. 1" --composer "Erik Satie" --fifths 2 --time 3/4 --bpm 72 --sort 8 \
  --source "$MP, Gymnopédie No. 1, typeset by the Mutopia Project (CC0)"
node tools/lhchords.js songs/gymnopedie-original.json
node tools/midi2json.js "$T/wtk1-prelude1.midi" songs/bach-prelude-c-original.json --id bach-prelude-c --title "Prelude in C (Well-Tempered Clavier I)" --composer "Johann Sebastian Bach" --fifths 0 --time 4/4 --bpm 66 --sort 9 \
  --source "$MP, WTC I Prelude 1 BWV 846 (CC0)"
node tools/midi2json.js "$T/Chop-28-4.midi" songs/chopin-prelude-e-original.json --id chopin-prelude-e --title "Prelude in E minor, Op. 28 No. 4" --composer "Frédéric Chopin" --fifths 1 --minor --time 4/4 --pickup 1 --bpm 56 --sort 10 \
  --source "$MP, Chopin op. 28 no. 4 (CC0)"
node tools/midi2json.js "$T/chopin_nocturne_op9_n2.midi" songs/nocturne-original.json --id nocturne --title "Nocturne in E-flat, Op. 9 No. 2" --composer "Frédéric Chopin" --fifths -3 --time 12/8 --pickup 0.5 --bpm 66 --sort 11 \
  --source "$MP, Chopin op. 9 no. 2 (CC BY-SA)"
node tools/midi2json.js "$T/K545-1.midi" songs/sonata-facile-original.json --id sonata-facile --title "Sonata facile K. 545, 1st mvt" --composer "Wolfgang Amadeus Mozart" --fifths 0 --time 4/4 --bpm 120 --sort 12 \
  --source "$MP, Mozart K. 545 first movement (CC BY-SA)"
node tools/midi2json.js "$T/debussy_clair_de_lune.midi" songs/clair-de-lune-original.json --id clair-de-lune --title "Clair de Lune" --composer "Claude Debussy" --fifths -5 --time 9/8 --bpm 54 --sort 13 \
  --source "$MP, Suite bergamasque: Clair de lune (public domain typesetting)"
# Craig Sapp's Humdrum editions (CC BY-NC-SA 4.0): unfold the section lists, then convert
python3 tools/kernexpand.py sources/entertainer.krn "$T/ent.krn"
python3 tools/kernexpand.py sources/k331.krn "$T/k331.krn"
python3 tools/kern2json.py "$T/ent.krn" songs/entertainer-original.json --id entertainer-original --title "The Entertainer" --composer "Scott Joplin" --level original --bpm 80 \
  --source "Craig Stuart Sapp, Humdrum edition of Joplin's rags (github.com/craigsapp/joplin), CC BY-NC-SA 4.0"
python3 tools/kern2json.py "$T/k331.krn" songs/turkish-march-original.json --id turkish-march-original --title "Turkish March (Rondo alla Turca)" --composer "Wolfgang Amadeus Mozart" --level original --bpm 112 \
  --source "Craig Stuart Sapp, Humdrum edition of the Mozart piano sonatas (github.com/craigsapp/mozart-piano-sonatas), CC BY-NC-SA 4.0"
# Swan Lake: MusicXML from github.com/gerojafka/Lecteur_musicxml (partitions/swan-lake.musicxml), bars 1-27; not stored here
if [ -f "$SWAN" ]; then
  python3 tools/kern2json.py "$SWAN" songs/swan-lake-original.json --id swan-lake-original --title "Swan Lake (Scene, Act 2)" --composer "Pyotr Ilyich Tchaikovsky" --level original --bpm 76 --measures 1-27 \
    --source "Public-domain piano reduction, MusicXML from a scanned score (github.com/gerojafka/Lecteur_musicxml), checked by hand"
fi
python3 - <<'PY'
import json
for b, o in {'swan-lake': 1, 'fur-elise': 2, 'mountain-king': 3, 'entertainer': 4, 'turkish-march': 5, 'moonlight': 6, 'moonlight-dminor': 7}.items():
    p = f'songs/{b}-original.json'; s = json.load(open(p)); s['sort'] = o; json.dump(s, open(p, 'w'), separators=(',', ':'))
PY
for b in swan-lake fur-elise mountain-king entertainer turkish-march moonlight moonlight-dminor gymnopedie bach-prelude-c chopin-prelude-e nocturne sonata-facile clair-de-lune; do node tools/levels.js songs/$b-original.json songs; done
