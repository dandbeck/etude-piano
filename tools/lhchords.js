// Hand the chords written on the treble staff to the left hand (e.g. Satie's Gymnopédie No. 1, where the left hand
// plays the bass note and then crosses up to the chord). Single notes on the treble staff stay in the right hand.
// Usage: node tools/lhchords.js song.json
const fs = require('fs');
const f = process.argv[2], s = JSON.parse(fs.readFileSync(f));
let moved = 0;
const rest = e => ({ t: e.t, d: e.d, ql: e.ql, rest: 1, ...(e.dots ? { dots: e.dots } : {}), ...(e.tup ? { tup: e.tup } : {}) });
for (const m of s.measures) {
  const out = [];
  for (const v of m.R || []) {
    if (v.hand !== 'R') { out.push(v); continue; }
    const isChord = e => !e.rest && e.n.length > 1;
    const n = v.ev.filter(isChord).length, notes = v.ev.filter(e => !e.rest).length;
    if (!n) { out.push(v); continue; }
    moved += n;
    if (n === notes) { out.push({ ...v, hand: 'L' }); continue; }
    out.push({ hand: 'R', ev: v.ev.map(e => (isChord(e) ? rest(e) : e)) });
    out.push({ hand: 'L', ev: v.ev.map(e => (isChord(e) || e.rest ? e : rest(e))) });
  }
  m.R = out;
}
fs.writeFileSync(f, JSON.stringify(s));
console.log(f, moved, 'treble-staff chords given to the left hand');
