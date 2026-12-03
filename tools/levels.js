// Make Beginner + Intermediate versions of a song JSON with the app's own arranger (src/js/song.js).
// Usage: node tools/levels.js source.json outdir [base-id]
const fs = require('fs'), path = require('path');
global.DOMParser = class {};
eval(fs.readFileSync(path.join(__dirname, '../src/js/song.js'), 'utf8') + ';global.Song=Song;');
const [src, outDir, base] = process.argv.slice(2);
const song = JSON.parse(fs.readFileSync(src));
if (base) song.id = base + '-original';
for (const lv of ['beginner', 'intermediate']) {
  const s = Song.arrange(song, lv);
  const f = path.join(outDir, s.id + '.json');
  fs.writeFileSync(f, JSON.stringify(s));
  const chk = Song.prepare(JSON.parse(JSON.stringify(s)));
  console.log(f, s.measures.length, 'bars', chk.notes.length, 'notes');
}
