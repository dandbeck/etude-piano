# Etude Piano

A free piano practice web app for Chrome on Android (also works in desktop Chrome / Edge).

- Connects to a digital piano over **Bluetooth MIDI** (e.g. a CME WIDI Master on the piano's MIDI OUT) using Web Bluetooth, or over **USB / OS-paired MIDI** using Web MIDI.
- Shows the **sheet music** (VexFlow) with a moving cursor and finger numbers.
- Three modes: **Wait** (the music waits for the right keys), **100%** (original tempo), **50%** (half speed). The app plays the hand you are not practising.
- Practise **left hand, right hand or both**.
- On-screen **keyboard** lights up what you press (green right, red wrong) and marks the next keys with finger numbers; **hand diagrams** show which finger to use.
- **Note names**: the name of each note to play next is printed on its key and shown large in the corner of the score (spelled as written, e.g. B♭ in D minor). Toggle with the **C D E** button or the N key. Options (speaker button): a "Let me name it first" checkbox that shows ? and reveals the name after 1 second, letter names or Do Re Mi, and faint names on every white key.
- **Library** of public-domain songs, each as **Beginner** (melody alone in the right hand, one bass note per half bar in the left), **Intermediate** (some two-note chords, bass-and-chord left hand) and the **Original** score. Both practice levels are the whole piece and never use the pedal. Levels are made by `Song.arrange()` in `src/js/song.js`.
- **Import** of your own MIDI or uncompressed MusicXML files (stored only on your device; both levels are generated automatically).
- **Private songs**: arrangements of copyrighted songs for the owner's own practice ship only encrypted (`songs/private.enc.json`, AES-GCM with a PBKDF2 key) and appear after tapping *Unlock my songs* and entering the password. The plaintext is never committed (`private/` is git-ignored).

## Layout

- `src/` app source (`index.html`, `js/*.js`, PWA manifest, service worker, icons)
- `songs/` built-in songs in the app's JSON format
- `tools/kern2json.py` converts Humdrum `**kern` scores to that format (needs `music21`)
- `tools/build.py` builds `docs/` (the GitHub Pages site / installable app) and `dist/` (single-file and preview copies)
- `tools/smoke*.js` headless Playwright checks

## Built-in songs

`tools/make_builtin.sh` rebuilds them all from `sources/`: Für Elise and Hall of the Mountain King from Mutopia LilyPond files (rendered to MIDI, then `tools/midi2json.js`), The Entertainer and the Turkish March from Craig Sapp's Humdrum editions (`tools/kernexpand.py` unfolds the repeats, then `tools/kern2json.py`), Swan Lake from a MusicXML piano reduction, Moonlight as before, and six more Mutopia pieces (Satie's Gymnopédie No. 1, Bach's Prelude in C BWV 846, Chopin's Prelude op. 28 no. 4 and Nocturne op. 9 no. 2, Mozart's Sonata facile K. 545 first movement, Debussy's Clair de lune). For those the `\score` is wrapped in `\unfoldRepeats` and old syntax is updated with `convert-ly`; `tools/lhchords.js` gives the Gymnopédie's treble-staff chords to the left hand. `tools/levels.js` makes the Beginner and Intermediate files.

## Private songs

Put LilyPond arrangements in `private/src/` (first line `%% meta: --id ... --title "..."`), run `tools/make_private.sh`, then `ETUDE_PASSWORD=... python3 tools/build.py` to re-encrypt. Without the variable the build reuses the existing encrypted bundle.

## Adding a built-in song (older notes)

Only public-domain compositions with a freely usable encoding. Example (Beethoven op. 27 no. 2 from Craig Sapp's Humdrum edition):

```
python3 tools/kern2json.py sonata14-1.krn songs/moonlight-advanced.json --id moonlight-advanced --title "Moonlight Sonata, 1st mvt" --composer "Ludwig van Beethoven" --level advanced
python3 tools/kern2json.py sonata14-1.krn songs/moonlight-easy.json --id moonlight-easy --title "Moonlight Sonata, 1st mvt" --composer "Ludwig van Beethoven" --level easy --measures 1-15 --easy
python3 tools/build.py
```

The D-minor versions use the same commands with `--transpose m2` (up a semitone from C-sharp minor).

## Credits

Für Elise and In the Hall of the Mountain King: Mutopia Project typesettings, placed in the public domain.

Gymnopédie No. 1, Prelude in C (BWV 846), Prelude op. 28 no. 4 and Clair de lune: Mutopia Project typesettings (CC0 / public domain). Nocturne op. 9 no. 2 and Sonata K. 545: Mutopia Project typesettings under CC BY-SA; the derived song files are shared under the same licence. Sources: https://github.com/MutopiaProject/MutopiaProject (ftp/ folder).

The Entertainer and Rondo alla Turca: Craig Stuart Sapp's Humdrum editions (CC BY-NC-SA 4.0), https://github.com/craigsapp/joplin and https://github.com/craigsapp/mozart-piano-sonatas; the derived song files are shared under the same licence.

Swan Lake: public-domain piano reduction, MusicXML from https://github.com/gerojafka/Lecteur_musicxml.

Piano sound: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via the Tone.js audio repository.

Moonlight Sonata encoding: Craig Stuart Sapp, Humdrum digital edition of the Beethoven piano sonatas (from the Durand 1915 edition), https://github.com/craigsapp/beethoven-piano-sonatas
