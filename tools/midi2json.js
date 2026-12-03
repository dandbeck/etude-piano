// Convert a cleanly quantised MIDI file (e.g. rendered by LilyPond from a Mutopia score) to the app's song JSON.
// First note track = right hand (treble staff), second = left hand (bass staff).
// Usage: node tools/midi2json.js in.midi out.json --id ID --title T --composer C --fifths 0 --minor --time 3/8 --pickup 0.5 --bpm 72 --source S [--drop-bars a-b] [--sort n]
const fs = require('fs'), path = require('path');
global.DOMParser = class {};
eval(fs.readFileSync(path.join(__dirname, '../src/js/song.js'), 'utf8') + ';global.Song=Song;');
const [inp, out, ...rest] = process.argv.slice(2);
const o = {}; for (let i = 0; i < rest.length; i++) { const k = rest[i].replace(/^--/, ''); if (rest[i + 1] === undefined || rest[i + 1].startsWith('--')) o[k] = true; else o[k] = rest[++i]; }
const buf = fs.readFileSync(inp); const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
const mf = Song.parseMidiFile(ab);
const T = Song.TPQ, sc = T / mf.div;
const notes = [];
mf.tracks.slice(0, 2).forEach((tr, i) => tr.forEach(n => {
  const on = Math.round(n.s * sc), len = Math.max(1, Math.round(n.e * sc) - on);
  notes.push({ on, len, m: n.m, hand: i === 0 ? 'R' : 'L' });
}));
// LilyPond's MIDI plays notes slightly short: close small gaps up to the next note of the same hand
for (const hand of o.exact ? [] : ['R', 'L']) {
  const hs = notes.filter(n => n.hand === hand);
  const ons = [...new Set(hs.map(n => n.on))].sort((a, b) => a - b);
  for (const n of hs) {
    const nx = ons.find(t => t > n.on);
    const end = n.on + n.len;
    if (nx !== undefined && nx >= end && nx - end <= Math.max(6, n.len / 3)) n.len = nx - n.on;
    else n.len = Math.max(6, Math.round(n.len / 6) * 6);
  }
}
const time = (o.time || `${mf.ts[0]}/${mf.ts[1]}`).split('/').map(Number);
const pickup = Math.round((+o.pickup || 0) * T);
// remove the silence before a pickup: MIDI starts the pickup at a full bar's offset when LilyPond writes \partial
const first = Math.min(...notes.map(n => n.on));
const bar = time[0] * 4 / time[1] * T;
if (pickup && first > 0) notes.forEach(n => (n.on -= first));
const measures = Song.fromNotes(notes, { time, fifths: +o.fifths || 0, minor: !!o.minor, pickup });
const keys = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#' };
const song = { id: o.id + '-original', title: o.title, composer: o.composer || '', level: 'original', bpm: +o.bpm || Math.round(60000000 / mf.tempo),
  time, key: keys[+o.fifths || 0], source: o.source || '', ...(o.sort ? { sort: +o.sort } : {}), measures };
fs.writeFileSync(out, JSON.stringify(song));
const chk = Song.prepare(JSON.parse(JSON.stringify(song)));
console.log(out, measures.length, 'bars', chk.notes.length, 'notes', 'first note at', first / T, 'q');
