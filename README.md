# Etude Piano

A free piano practice web app for Chrome on Android (also works in desktop Chrome / Edge).

- Connects to a digital piano over **Bluetooth MIDI** (e.g. a CME WIDI Master on the piano's MIDI OUT) using Web Bluetooth, or over **USB / OS-paired MIDI** using Web MIDI.
- Shows the **sheet music** (VexFlow) with a moving cursor and finger numbers.
- Three modes: **Wait** (the music waits for the right keys), **100%** (original tempo), **50%** (half speed). The app plays the hand you are not practising.
- Practise **left hand, right hand or both**.
- On-screen **keyboard** lights up what you press (green right, red wrong) and marks the next keys with finger numbers; **hand diagrams** show which finger to use.
- **Note names**: the name of each note to play next is printed on its key and shown large in the corner of the score (spelled as written, e.g. B♭ in D minor). Toggle with the **C D E** button or the N key. Options (speaker button): a "Let me name it first" checkbox that shows ? and reveals the name after 1 second, letter names or Do Re Mi, and faint names on every white key.
- **Library** of public-domain songs with easy and advanced versions, plus **import** of your own MIDI or uncompressed MusicXML files (stored only on your device; an easy version is generated automatically).

## Layout

- `src/` app source (`index.html`, `js/*.js`, PWA manifest, service worker, icons)
- `songs/` built-in songs in the app's JSON format
- `tools/kern2json.py` converts Humdrum `**kern` scores to that format (needs `music21`)
- `tools/build.py` builds `docs/` (the GitHub Pages site / installable app) and `dist/` (single-file and preview copies)
- `tools/smoke*.js` headless Playwright checks

## Adding a built-in song

Only public-domain compositions with a freely usable encoding. Example (Beethoven op. 27 no. 2 from Craig Sapp's Humdrum edition):

```
python3 tools/kern2json.py sonata14-1.krn songs/moonlight-advanced.json --id moonlight-advanced --title "Moonlight Sonata, 1st mvt" --composer "Ludwig van Beethoven" --level advanced
python3 tools/kern2json.py sonata14-1.krn songs/moonlight-easy.json --id moonlight-easy --title "Moonlight Sonata, 1st mvt" --composer "Ludwig van Beethoven" --level easy --measures 1-15 --easy
python3 tools/build.py
```

The D-minor versions use the same commands with `--transpose m2` (up a semitone from C-sharp minor).

## Credits

Piano sound: Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), via the Tone.js audio repository.

Moonlight Sonata encoding: Craig Stuart Sapp, Humdrum digital edition of the Beethoven piano sonatas (from the Durand 1915 edition), https://github.com/craigsapp/beethoven-piano-sonatas
