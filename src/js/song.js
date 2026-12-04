// Song model: preparation for practice, automatic fingering, easy-version generator, importers.
//
// Song JSON format (shared by built-in songs and imports):
// { id, title, composer, level, bpm (quarter notes / min), time:[num,den], key:'E' (VexFlow key spec),
//   measures:[ { num, start (quarters from song start), len (quarters),
//                R:[ {hand:'R'|'L', ev:[Event]} ],   // voices on the treble staff
//                L:[ {hand, ev:[Event]} ] } ] }        // voices on the bass staff
// Event: { t (quarters from bar start), d:'w'|'h'|'q'|'8'|'16'|'32', dots?, tup?:[3,2], ql (quarters), rest?,
//          n:[{m: midi, k:'g#/4', tie?:1 (held from previous, not re-struck), f?: finger}] }

const Song = (() => {
  const EPS = 1e-4;
  const WHITE = [0, 0.5, 1, 1.5, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6];
  const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
  const wpos = m => Math.floor(m / 12) * 7 + WHITE[((m % 12) + 12) % 12];

  // ---------- practice preparation ----------
  function prepare(song) {
    const notes = [];
    let evId = 0;
    song.events = [];
    song.measures.forEach((ms, mi) => {
      for (const staff of ['R', 'L']) {
        (ms[staff] || []).forEach((voice, vi) => {
          voice.ev.forEach((e, ei) => {
            e.id = evId++;
            e.staff = staff; e.mi = mi; e.hand = voice.hand;
            song.events.push(e);
            if (e.rest || !e.n) return;
            for (const n of e.n) {
              if (n.tie) {
                // extend the held note
                for (let j = notes.length - 1; j >= 0 && j > notes.length - 40; j--) {
                  if (notes[j].midi === n.m && notes[j].hand === voice.hand) { notes[j].dur = ms.start + e.t + e.ql - notes[j].time; break; }
                }
                continue;
              }
              notes.push({ midi: n.m, time: ms.start + e.t, dur: e.ql, hand: voice.hand, ev: e, n });
            }
          });
        });
      }
    });
    notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
    notes.forEach((n, i) => (n.i = i));
    song.notes = notes;
    song.total = song.measures.length ? song.measures[song.measures.length - 1].start + song.measures[song.measures.length - 1].len : 0;
    assignFingers(song);
    let lo = 127, hi = 0;
    for (const n of notes) { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); }
    song.range = notes.length ? [lo, hi] : [48, 72];
    return song;
  }

  // Groups of simultaneous notes (time-sorted) for the selected hands.
  function steps(song, hands) {
    const out = [];
    for (const n of song.notes) {
      if (hands !== 'B' && n.hand !== hands) continue;
      const last = out[out.length - 1];
      if (last && Math.abs(last.time - n.time) < EPS) last.notes.push(n);
      else out.push({ time: n.time, notes: [n] });
    }
    return out;
  }

  // ---------- automatic fingering ----------
  // Dynamic programming over finger assignments, scored with a finger-pair stretch table
  // (after Parncutt et al., 1997): for each ordered finger pair, the relaxed / comfortable /
  // practical semitone distances for the right hand. The left hand mirrors it.
  const PAIRS = { // [minPrac, minComf, minRel, maxRel, maxComf, maxPrac]
    '1-2': [-5, -3, 1, 5, 8, 10], '1-3': [-4, -2, 3, 7, 10, 12], '1-4': [-3, -1, 5, 9, 12, 14], '1-5': [-1, 1, 7, 10, 13, 15],
    '2-3': [1, 1, 1, 2, 3, 5], '2-4': [1, 1, 3, 4, 5, 7], '2-5': [2, 2, 5, 6, 8, 10],
    '3-4': [1, 1, 1, 2, 2, 4], '3-5': [1, 1, 3, 4, 5, 7], '4-5': [1, 1, 1, 2, 3, 5],
  };
  // cost of finger fa on pitch a followed/accompanied by finger fb on pitch b (sign: +1 RH, -1 LH)
  function pairCost(fa, a, fb, b, sign, simultaneous) {
    let d = (b - a) * sign;
    if (fa === fb) return d === 0 ? 0 : (simultaneous ? 50 : 3 + Math.abs(d) * 0.15);
    let lo = fa, hi = fb;
    if (fa > fb) { lo = fb; hi = fa; d = -d; }
    const [minP, minC, minR, maxR, maxC, maxP] = PAIRS[lo + '-' + hi];
    if (d >= minR && d <= maxR) return 0;
    const out = d < minR ? minR - d : d - maxR;
    const inComf = d >= minC && d <= maxC, inPrac = d >= minP && d <= maxP;
    if (inComf) return out * 0.6;
    if (inPrac) return out * 1.2;
    return simultaneous ? 40 + out : 3.5 + out * 0.25; // a hand shift (sequence) or impossible stretch (chord)
  }
  function combos(k) {
    const res = [];
    const rec = (start, cur) => {
      if (cur.length === k) { res.push(cur.slice()); return; }
      for (let f = start; f <= 5; f++) { cur.push(f); rec(f + 1, cur); cur.pop(); }
    };
    rec(1, []);
    return res;
  }
  const COMBOS = [[], combos(1), combos(2), combos(3), combos(4), combos(5)];

  function assignFingers(song) {
    for (const hand of ['R', 'L']) {
      const slices = [];
      for (const n of song.notes) {
        if (n.hand !== hand) continue;
        const last = slices[slices.length - 1];
        if (last && Math.abs(last.time - n.time) < EPS) last.notes.push(n);
        else slices.push({ time: n.time, notes: [n] });
      }
      if (!slices.length) continue;
      const sign = hand === 'R' ? 1 : -1;
      // notes still held from earlier slices constrain the hand (e.g. melody held over moving inner notes)
      const heldAt = si => {
        const t = slices[si].time, out = [];
        for (let k = si - 1; k >= 0 && k >= si - 12; k--) for (const n of slices[k].notes) if (n.time + n.dur > t + 0.05) out.push(n);
        return out;
      };
      const cands = slices.map((s, si) => {
        const seen = new Set();
        let ns = s.notes.filter(n => !seen.has(n.midi) && seen.add(n.midi)).map(n => ({ midi: n.midi }));
        const held = heldAt(si).filter(h => !seen.has(h.midi) && seen.add(h.midi)).map(h => ({ midi: h.midi, held: true }));
        ns = ns.concat(held).sort((a, b) => a.midi - b.midi);
        while (ns.length > 5) { // drop held notes first, then inner notes
          const hi = ns.findIndex(n => n.held);
          ns.splice(hi >= 0 ? hi : Math.floor(ns.length / 2), 1);
        }
        const k = ns.length;
        return COMBOS[k].map(cmb => {
          const fs = hand === 'R' ? cmb : cmb.slice().reverse(); // fingers in ascending-pitch order
          let c = 0;
          for (let i = 0; i + 1 < k; i++) c += pairCost(fs[i], ns[i].midi, fs[i + 1], ns[i + 1].midi, sign, true);
          ns.forEach((n, i) => {
            if (n.held) return;
            if (isBlack(n.midi) && fs[i] === 1) c += (k === 1 ? 1.2 : 0.5);
            if (isBlack(n.midi) && fs[i] === 5) c += 0.3;
            if (fs[i] === 4) c += 0.2;
          });
          return { fs, ns, c };
        });
      });
      const trans = (p, c) => {
        let sum = 0, cnt = 0;
        for (let i = 0; i < c.ns.length; i++) {
          for (let j = 0; j < p.ns.length; j++) {
            if (c.ns[i].midi === p.ns[j].midi && (c.ns[i].held || p.ns[j].held || true)) {
              if (c.ns[i].held) { sum += c.fs[i] === p.fs[j] ? 0 : 4; cnt++; continue; }
            }
            if (c.ns[i].held || p.ns[j].held && c.ns.some(x => x.midi === p.ns[j].midi)) continue;
            sum += pairCost(p.fs[j], p.ns[j].midi, c.fs[i], c.ns[i].midi, sign, false); cnt++;
          }
        }
        return cnt ? sum / Math.sqrt(cnt) : 0;
      };
      const best = cands.map(cs => cs.map(() => ({ cost: Infinity, prev: -1 })));
      cands[0].forEach((c, j) => (best[0][j].cost = c.c));
      for (let i = 1; i < slices.length; i++) {
        const gap = slices[i].time - slices[i - 1].time;
        const relax = gap > 1.5 ? 0.35 : 1; // more time = easier to move the hand
        cands[i].forEach((c, j) => {
          let bc = Infinity, bp = -1;
          cands[i - 1].forEach((p, pj) => {
            const base = best[i - 1][pj].cost;
            if (base === Infinity) return;
            const t = base + relax * trans(p, c);
            if (t < bc) { bc = t; bp = pj; }
          });
          best[i][j] = { cost: bc + c.c, prev: bp };
        });
      }
      let j = 0, bc = Infinity;
      best[slices.length - 1].forEach((b, k) => { if (b.cost < bc) { bc = b.cost; j = k; } });
      for (let i = slices.length - 1; i >= 0; i--) {
        const c = cands[i][j];
        c.ns.forEach((n, k) => {
          if (n.held) return;
          for (const nn of slices[i].notes) if (nn.midi === n.midi) { nn.finger = c.fs[k]; if (nn.n.f == null) nn.n.f = c.fs[k]; }
        });
        j = best[i][j].prev;
        if (j < 0 && i > 0) j = 0;
      }
      for (const s of slices) for (const n of s.notes) if (n.n.f != null) n.finger = n.n.f;
    }
  }

  // ---------- easy version generator ----------
  function makeEasy(song) {
    const s = JSON.parse(JSON.stringify(song, (k, v) => (['events', 'notes', 'id_', 'staff', 'mi', 'hand_', 'f'].includes(k) && k !== 'id' ? undefined : v)));
    s.id = song.id.replace(/-advanced$/, '') + '-easy';
    s.level = 'easy';
    for (const ms of s.measures) {
      for (const staff of ['R', 'L']) {
        const vs = (ms[staff] || []).filter(v => v.hand === staff && v.ev.some(e => !e.rest));
        const keep = vs.length ? [vs[0]] : [];
        for (const v of keep) for (const e of v.ev) {
          if (!e.n || !e.n.length) continue;
          const pick = staff === 'R' ? e.n.reduce((a, b) => (b.m > a.m ? b : a)) : e.n.reduce((a, b) => (b.m < a.m ? b : a));
          if (staff === 'L') { // move very low bass notes up into the staff
            while (pick.m < 41) { const [nm, oc] = pick.k.split('/'); pick.m += 12; pick.k = nm + '/' + (+oc + 1); }
          }
          e.n = [pick];
        }
        ms[staff] = keep;
      }
    }
    return s;
  }

  // ---------- level arranger (Beginner / Intermediate) ----------
  // Works on any song (built-in source score or an import): the song is flattened to notes, reduced,
  // and written back as notation. Both levels keep the whole song; they differ in what the hands play:
  //   beginner      RH: melody only, one note at a time.  LH: one bass note per half bar (whole bar in 3/4, 6/8...).
  //   intermediate  RH: melody, with a second note under it where the score has one.  LH: bass + up to two chord notes.
  // No pedal anywhere.
  const TPQ = 48; // ticks per quarter: covers 32nds and 16th-note triplets
  const LEVEL_NAMES = { beginner: 'Beginner', intermediate: 'Intermediate', original: 'Original', easy: 'Easy', advanced: 'Advanced' };
  const NAME_PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const kPc = k => { const nm = k.split('/')[0]; let pc = NAME_PC[nm[0]]; for (const ch of nm.slice(1)) pc += ch === '#' ? 1 : ch === 'b' ? -1 : 0; return ((pc % 12) + 12) % 12; };
  const kAt = (name, m) => { // spell midi m with letter+accidental `name`, choosing the matching octave
    let oct = Math.floor(m / 12) - 1;
    if (/^b#/.test(name)) oct -= 1; if (/^cb/.test(name)) oct += 1;
    return name + '/' + oct;
  };

  function flatten(song) {
    const out = []; const open = new Map();
    for (const ms of song.measures) for (const staff of ['R', 'L']) for (const v of ms[staff] || []) for (const e of v.ev) {
      if (e.rest || !e.n) continue;
      const on = Math.round((ms.start + e.t) * TPQ), len = Math.max(1, Math.round(e.ql * TPQ));
      for (const n of e.n) {
        const key = v.hand + n.m;
        const prev = open.get(key);
        if (n.tie && prev && prev.on + prev.len >= on - 2) { prev.len = Math.max(prev.len, on + len - prev.on); continue; }
        const x = { on, len, m: n.m, k: n.k, hand: v.hand };
        out.push(x); open.set(key, x);
      }
    }
    return out.sort((a, b) => a.on - b.on || b.m - a.m);
  }

  // melody = skyline of the right hand: a note is dropped if a higher RH note starts with it or is still sounding
  function skyline(notes) {
    const rh = notes.filter(n => n.hand === 'R');
    const mel = rh.filter(x => !rh.some(y => y !== x && y.m > x.m && y.on <= x.on && x.on < y.on + y.len - 2));
    const byOn = new Map();
    for (const n of mel) if (!byOn.has(n.on) || byOn.get(n.on).m < n.m) byOn.set(n.on, n);
    const line = [...byOn.values()].sort((a, b) => a.on - b.on).map(n => ({ ...n }));
    line.forEach((n, i) => { if (i + 1 < line.length) n.len = Math.min(n.len, line[i + 1].on - n.on); });
    return line;
  }

  function slotsOf(song) {
    const out = [];
    for (const ms of song.measures) {
      const s = Math.round(ms.start * TPQ), L = Math.round(ms.len * TPQ);
      const full = Math.round(song.time[0] * 4 / song.time[1] * TPQ);
      const half = L === full && L >= 4 * TPQ && song.time[0] % 2 === 0;
      if (half) { out.push([s, s + L / 2], [s + L / 2, s + L]); } else out.push([s, s + L]);
    }
    return out;
  }

  const raise = (n, floor) => { const x = { ...n }; while (x.m < floor) { x.m += 12; x.k = kAt(x.k.split('/')[0], x.m); } return x; };

  function arrange(song, level) {
    const notes = flatten(song);
    const mel = skyline(notes);
    const melSet = new Set(mel.map(n => n.on + ':' + n.m));
    const R = [], L = [];
    for (const n of mel) {
      const x = { on: n.on, len: n.len, m: n.m, k: n.k };
      R.push(x);
      if (level === 'intermediate') {
        const c = notes.filter(y => y.hand === 'R' && y.on === n.on && y.m <= n.m - 3 && y.m >= n.m - 9 && y.len >= n.len * 0.9)
          .sort((a, b) => b.m - a.m)[0];
        if (c) R.push({ on: n.on, len: n.len, m: c.m, k: c.k });
      }
    }
    // a melody that lies very low (e.g. a theme in the bass register) moves up by octaves, bar by bar, so the hands don't cross
    for (const ms of song.measures) {
      const a = Math.round(ms.start * TPQ), b = a + Math.round(ms.len * TPQ);
      const inBar = R.filter(n => n.on >= a && n.on < b);
      if (!inBar.length) continue;
      let shift = 0; while (Math.min(...inBar.map(n => n.m)) + shift < 52) shift += 12;
      if (shift) for (const n of inBar) { n.m += shift; n.k = kAt(n.k.split('/')[0], n.m); }
    }
    const melLowAt = (s, e) => Math.min(127, ...R.filter(n => n.on < e && n.on + n.len > s).map(n => n.m));
    let lastL = [];
    for (const [s, e] of slotsOf(song)) {
      const lh = notes.filter(n => n.hand === 'L' && n.on >= s && n.on < e);
      if (!lh.length) { // nothing new: keep holding what the left hand still holds
        if (notes.some(n => n.hand === 'L' && n.on < s && n.on + n.len > s)) for (const x of lastL) if (x.on + x.len === s) x.len = e - x.on;
        continue;
      }
      lastL = [];
      const first = Math.min(...lh.map(n => n.on));
      const low = lh.reduce((a, b) => (b.m < a.m ? b : a));
      // a high left hand is doubling the tune: no chord there
      if (level === 'beginner' || low.m >= 57) { const b = raise(low, 41); lastL.push(L[L.push({ on: first, len: e - first, m: b.m, k: b.k }) - 1]); continue; }
      const bass = raise(low, 43);
      lastL.push(L[L.push({ on: first, len: e - first, m: bass.m, k: bass.k }) - 1]);
      // chord colour: pitch classes sounding in the slot (not the melody, not the bass), weighted by time
      const w = new Map(), spellOf = new Map();
      for (const n of notes) {
        const ov = Math.min(e, n.on + n.len) - Math.max(s, n.on);
        if (ov <= 0 || melSet.has(n.on + ':' + n.m)) continue;
        const pc = n.m % 12; if (pc === bass.m % 12) continue;
        w.set(pc, (w.get(pc) || 0) + ov); if (!spellOf.has(pc)) spellOf.set(pc, n.k.split('/')[0]);
      }
      const max = Math.max(0, ...w.values());
      const picked = [];
      for (const [pc] of [...w.entries()].filter(([, v]) => v >= max * 0.3).sort((a, b) => b[1] - a[1])) {
        const clash = q => { const d = Math.abs(q - pc) % 12; return d <= 2 || d >= 10; }; // no seconds in a beginner's chord
        if (clash(bass.m % 12) || picked.some(p => clash(p))) continue;
        picked.push(pc); if (picked.length === 2) break;
      }
      const melLow = melLowAt(s, e);
      for (const pc of picked) {
        let m = bass.m + 3; while (m % 12 !== pc) m++;
        if (m >= melLow - 2) continue; // keep the hands apart
        lastL.push(L[L.push({ on: first, len: e - first, m, k: kAt(spellOf.get(pc), m) }) - 1]);
      }
    }
    const base = song.id.replace(/-(easy|advanced|original|beginner|intermediate)$/, '');
    const out = { ...song, id: base + '-' + level, level, measures: writeMeasures(song, { R, L }) };
    delete out.events; delete out.notes; delete out.range; delete out.total;
    return out;
  }

  // ---------- notation writer: timed notes per hand -> measures/voices/events ----------
  const VALS = [ // [ticks, d, dots, tuplet]
    [288, 'w', 1], [192, 'w', 0], [144, 'h', 1], [96, 'h', 0], [72, 'q', 1], [48, 'q', 0], [36, '8', 1], [32, 'q', 0, 1], [24, '8', 0],
    [18, '16', 1], [16, '8', 0, 1], [12, '16', 0], [8, '16', 0, 1], [6, '32', 0]];
  function beatTicks(time) { return time[1] === 8 && time[0] % 3 === 0 && time[0] > 3 ? 72 : time[1] === 8 ? 24 : TPQ * 4 / time[1]; }
  function pieces(pos, len, beat) {
    const out = [];
    while (len > 0) {
      let span = len;
      if (pos % beat) span = Math.min(len, beat - (pos % beat));
      const ok = v => v[0] <= span && (v[0] <= beat || (pos % beat === 0 && (beat !== 72 || v[0] % beat === 0))) && (!v[3] || pos % 16 === 0 || v[0] === 8 || v[0] === 16);
      const v = VALS.find(v => ok(v) && (span - v[0]) % 2 === 0) || VALS.find(ok);
      if (!v) { if (out.length) out[out.length - 1].extra = (out[out.length - 1].extra || 0) + len; break; }
      out.push({ pos, v }); pos += v[0]; len -= v[0];
    }
    return out;
  }
  function writeMeasures(song, hands) {
    const beat = beatTicks(song.time);
    return song.measures.map(ms => {
      const s = Math.round(ms.start * TPQ), L = Math.round(ms.len * TPQ);
      const m = { num: ms.num, start: ms.start, len: ms.len, R: [], L: [] };
      const placed = {};
      for (const h of ['R', 'L']) {
        // notes in this bar (pieces of notes that started earlier are tied)
        const inBar = [];
        for (const n of hands[h]) {
          const a = Math.max(n.on, s), b = Math.min(n.on + n.len, s + L);
          if (b <= a) continue;
          inBar.push({ on: a - s, len: b - a, m: n.m, k: n.k, tie: n.on < s });
        }
        // chords = same onset + same length; greedy voices, highest first
        const chords = new Map();
        for (const n of inBar) { const key = n.on + ':' + n.len; if (!chords.has(key)) chords.set(key, { on: n.on, len: n.len, ns: [] }); chords.get(key).ns.push(n); }
        const list = [...chords.values()].sort((a, b) => a.on - b.on || Math.max(...b.ns.map(x => x.m)) - Math.max(...a.ns.map(x => x.m)));
        const voices = [];
        for (const c of list) {
          let v = voices.find(v => v.end <= c.on);
          if (!v) { v = { end: 0, cs: [] }; voices.push(v); }
          v.cs.push(c); v.end = c.on + c.len;
        }
        if (!voices.length) voices.push({ end: 0, cs: [] });
        // a hand that sits entirely in the other staff's range is written on that staff (as printed scores do)
        const ms_ = inBar.map(n => n.m);
        const staff = !ms_.length ? h : h === 'R' && Math.max(...ms_) < 57 ? 'L' : h === 'L' && Math.min(...ms_) > 64 ? 'R' : h;
        placed[h] = staff;
        const vs = voices.map((v, vi) => {
          const ev = []; let pos = 0;
          const rest = (a, b) => { for (const p of pieces(a, b - a, beat)) ev.push({ t: p.pos / TPQ, d: p.v[1], ...(p.v[2] ? { dots: 1 } : {}), ...(p.v[3] ? { tup: [3, 2] } : {}), ql: p.v[0] / TPQ, rest: true }); };
          for (const c of v.cs) {
            if (c.on > pos && vi === 0) rest(pos, c.on);
            pieces(c.on, c.len, beat).forEach((p, i) => {
              const ns = c.ns.slice().sort((a, b) => a.m - b.m).filter((n, j, arr) => !j || arr[j - 1].m !== n.m)
                .map(n => ({ m: n.m, k: n.k, ...((i > 0 || n.tie) ? { tie: 1 } : {}) }));
              ev.push({ t: p.pos / TPQ, d: p.v[1], ...(p.v[2] ? { dots: 1 } : {}), ...(p.v[3] ? { tup: [3, 2] } : {}), ql: (p.v[0] + (p.extra || 0)) / TPQ, n: ns });
            });
            pos = c.on + c.len;
          }
          if (vi === 0 && pos < L) rest(pos, L);
          return { hand: h, ev };
        }).filter((v, vi) => vi === 0 || v.ev.length);
        if (!inBar.length && placed.R === 'L' && h === 'L') continue; // the RH owns the bass staff this bar
        m[staff].push(...(inBar.length || !m[staff].length ? vs : []));
      }
      for (const st of ['R', 'L']) if (!m[st].length) m[st].push({ hand: st, ev: [{ t: 0, d: 'w', ql: ms.len, rest: true }] });
      return m;
    });
  }

  // spell a MIDI pitch in a key: choose the sharp or flat name closest to the key on the line of fifths
  const LOF_NAMES = ['fb', 'cb', 'gb', 'db', 'ab', 'eb', 'bb', 'f', 'c', 'g', 'd', 'a', 'e', 'b', 'f#', 'c#', 'g#', 'd#', 'a#', 'e#', 'b#'];
  function spellIn(m, fifths, minor) {
    const centre = fifths + (minor ? 3.5 : 2);
    let best = null, bd = 1e9;
    LOF_NAMES.forEach((nm, i) => { const lof = i - 8; if (((lof * 7) % 12 + 12) % 12 !== m % 12) return; const d = Math.abs(lof - centre) + (nm.length > 1 && Math.abs(lof - fifths - 2) <= 3 ? -0.1 : 0) ; if (d < bd) { bd = d; best = nm; } });
    return kAt(best, m);
  }
  // notes [{on, len (ticks, TPQ per quarter), m, hand, k?}] -> song measures
  function fromNotes(notes, meta) {
    const bar = Math.round(meta.time[0] * 4 / meta.time[1] * TPQ);
    const pick = meta.pickup || 0;
    const end = Math.max(...notes.map(n => n.on + n.len));
    const measures = [];
    let s = 0, num = pick ? 0 : 1;
    if (pick) { measures.push({ num: 0, start: 0, len: pick / TPQ }); s = pick; num = 1; }
    while (s < end - 1) { measures.push({ num: num++, start: s / TPQ, len: bar / TPQ }); s += bar; }
    const spelled = notes.map(n => ({ ...n, k: n.k || spellIn(n.m, meta.fifths || 0, meta.minor) }));
    const song = { time: meta.time, measures };
    song.measures = writeMeasures(song, { R: spelled.filter(n => n.hand === 'R'), L: spelled.filter(n => n.hand === 'L') });
    return song.measures;
  }

  // ---------- helpers for importers ----------
  const KEYS_BY_FIFTHS = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#' };
  const SHARP = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  const FLAT = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
  const spell = (m, fifths) => (fifths < 0 ? FLAT : SHARP)[m % 12] + '/' + (Math.floor(m / 12) - 1);
  // value in 16ths -> [d, dots]
  const VAL16 = [[16, 'w', 0], [12, 'h', 1], [8, 'h', 0], [6, 'q', 1], [4, 'q', 0], [3, '8', 1], [2, '8', 0], [1, '16', 0]];
  function split16(len, pos) {
    // split a length into notatable pieces, preferring to break at beat boundaries
    const out = [];
    while (len > 0) {
      let v = VAL16.find(([u]) => u <= len && (pos % Math.min(u, 4) === 0 || u <= 2)) || VAL16[VAL16.length - 1];
      out.push(v); len -= v[0]; pos += v[0];
    }
    return out;
  }
  function qlToDur(ql) {
    const table = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.375, '16', 1], [0.25, '16', 0], [0.125, '32', 0]];
    let best = table[0], bd = 1e9;
    for (const r of table) { const d = Math.abs(r[0] - ql); if (d < bd) { bd = d; best = r; } }
    return best;
  }

  // ---------- MIDI file import ----------
  function parseMidiFile(buf) {
    const d = new DataView(buf);
    let p = 0;
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
    const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
    const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
    const hlen = u32(); const format = u16(); const ntr = u16(); const div = u16(); p += hlen - 6;
    if (div & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');
    const tracks = []; let tempo = 500000, ts = [4, 4], fifths = 0, tsSet = false, tempoSet = false, keySet = false, name = '';
    for (let t = 0; t < ntr && p < d.byteLength; t++) {
      const id = str(4); const len = u32(); const end = p + len;
      if (id !== 'MTrk') { p = end; continue; }
      let tick = 0, rs = 0; const on = {}; const notes = [];
      while (p < end) {
        tick += vlq();
        let st = d.getUint8(p);
        if (st & 0x80) { p++; if (st < 0xf0) rs = st; } else st = rs;
        if (st === 0xff) {
          const type = d.getUint8(p++); const l = vlq(); const s = p;
          if (type === 0x51 && !tempoSet) { tempo = (d.getUint8(s) << 16) | (d.getUint8(s + 1) << 8) | d.getUint8(s + 2); tempoSet = true; }
          if (type === 0x58 && !tsSet) { ts = [d.getUint8(s), Math.pow(2, d.getUint8(s + 1))]; tsSet = true; }
          if (type === 0x59 && !keySet) { fifths = d.getInt8(s); keySet = true; }
          if (type === 0x03 && !name && l) { let q = ''; for (let i = 0; i < l; i++) q += String.fromCharCode(d.getUint8(s + i)); name = q; }
          p = s + l;
        } else if (st === 0xf0 || st === 0xf7) { p += vlq(); }
        else {
          const ty = st & 0xf0; const ch = st & 15;
          const a = d.getUint8(p++); const b = (ty === 0xc0 || ty === 0xd0) ? 0 : d.getUint8(p++);
          if (ch === 9) continue; // drums
          if (ty === 0x90 && b > 0) { (on[a] = on[a] || []).push(tick); }
          else if (ty === 0x80 || (ty === 0x90 && b === 0)) {
            const s = on[a] && on[a].shift();
            if (s != null) notes.push({ m: a, s, e: tick, ch });
          }
        }
      }
      p = end;
      if (notes.length) tracks.push(notes);
    }
    return { div, tracks, tempo, ts, fifths, name, format };
  }

  function fromMidi(buf, title) {
    const mf = parseMidiFile(buf);
    if (!mf.tracks.length) throw new Error('No notes found in this MIDI file');
    const g = mf.div / 4; // 16th note in ticks
    const all = [];
    const mean = tr => tr.reduce((a, n) => a + n.m, 0) / tr.length;
    const tr = mf.tracks.slice().sort((a, b) => b.length - a.length);
    if (tr.length >= 2) {
      const [a, b] = tr[0].length && mean(tr[0]) >= mean(tr[1]) ? [tr[0], tr[1]] : [tr[1], tr[0]];
      a.forEach(n => all.push({ ...n, h: 'R' })); b.forEach(n => all.push({ ...n, h: 'L' }));
      for (const t of tr.slice(2)) t.forEach(n => all.push({ ...n, h: n.m >= 60 ? 'R' : 'L' }));
    } else tr[0].forEach(n => all.push({ ...n, h: n.m >= 60 ? 'R' : 'L' }));
    for (const n of all) { n.q0 = Math.round(n.s / g); n.q1 = Math.max(n.q0 + 1, Math.round(n.e / g)); }
    const barLen = Math.round(mf.ts[0] * 16 / mf.ts[1]);
    const lastQ = Math.max(...all.map(n => n.q1));
    const nBars = Math.max(1, Math.ceil(lastQ / barLen));
    const fifths = mf.fifths;
    const measures = [];
    for (let b = 0; b < nBars; b++) {
      const ms = { num: b + 1, start: b * barLen / 4, len: barLen / 4, R: [], L: [] };
      for (const h of ['R', 'L']) {
        const bs = b * barLen, be = bs + barLen;
        const inBar = all.filter(n => n.h === h && n.q0 >= bs && n.q0 < be);
        const onsets = [...new Set(inBar.map(n => n.q0))].sort((x, y) => x - y);
        const ev = []; let pos = bs;
        const pushRest = (from, to) => { let q = from; for (const [u, dd, dots] of split16(to - from, from - bs)) { ev.push({ t: (q - bs) / 4, d: dd, dots, ql: u / 4, rest: true }); q += u; } };
        onsets.forEach((o, i) => {
          if (o > pos) pushRest(pos, o);
          const ns = inBar.filter(n => n.q0 === o);
          const next = i + 1 < onsets.length ? onsets[i + 1] : be;
          const len = Math.max(1, Math.min(next, be, Math.min(...ns.map(n => n.q1))) - o);
          const uniq = [...new Set(ns.map(n => n.m))].sort((x, y) => x - y);
          let q = o, first = true;
          for (const [u, dd, dots] of split16(len, o - bs)) {
            ev.push({ t: (q - bs) / 4, d: dd, dots, ql: u / 4, n: uniq.map(m => ({ m, k: spell(m, fifths), ...(first ? {} : { tie: 1 }) })) });
            q += u; first = false;
          }
          pos = o + len;
        });
        if (pos < be) pushRest(pos, be);
        ev.forEach(e => { if (!e.dots) delete e.dots; });
        ms[h] = [{ hand: h, ev }];
      }
      measures.push(ms);
    }
    return {
      id: 'imp-' + Date.now().toString(36), title: title || mf.name || 'Imported song', composer: 'Imported',
      level: 'advanced', bpm: Math.round(60000000 / mf.tempo), time: mf.ts, key: KEYS_BY_FIFTHS[fifths] || 'C',
      source: 'Imported MIDI file', measures, imported: true,
    };
  }

  // ---------- MusicXML import (uncompressed .musicxml / .xml) ----------
  function fromMusicXml(text, title) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Could not read this MusicXML file');
    const parts = [...doc.querySelectorAll('part')];
    if (!parts.length) throw new Error('No parts found in this MusicXML file');
    const q = (el, sel) => el.querySelector(sel);
    const num = (el, sel, dflt) => { const x = el && el.querySelector(sel); return x ? parseFloat(x.textContent) : dflt; };
    const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const TYPE = { whole: 'w', half: 'h', quarter: 'q', eighth: '8', '16th': '16', '32nd': '32', '64th': '32', breve: 'w' };
    let fifths = 0, time = [4, 4], bpm = null;
    const snd = doc.querySelector('sound[tempo]'); if (snd) bpm = parseFloat(snd.getAttribute('tempo'));
    const perMeasure = []; // index -> {R:{voiceKey: {hand, ev}}, L:{}}
    const usePartsAsHands = parts.length >= 2;
    parts.slice(0, 2).forEach((part, pi) => {
      let div = 1;
      [...part.querySelectorAll(':scope > measure')].forEach((meas, mi) => {
        const attr = q(meas, 'attributes');
        if (attr) {
          div = num(attr, 'divisions', div);
          const f = q(attr, 'key > fifths'); if (f && pi === 0 && mi === 0) fifths = parseInt(f.textContent, 10);
          if (q(attr, 'time > beats') && mi === 0) time = [parseInt(q(attr, 'time > beats').textContent, 10), parseInt(q(attr, 'time > beat-type').textContent, 10)];
        }
        const slot = perMeasure[mi] = perMeasure[mi] || { R: {}, L: {} };
        let pos = 0, lastStart = 0, lastEv = null;
        for (const el of meas.children) {
          if (el.tagName === 'backup') { pos -= num(el, 'duration', 0); continue; }
          if (el.tagName === 'forward') { pos += num(el, 'duration', 0); continue; }
          if (el.tagName !== 'note') continue;
          if (q(el, 'grace') || q(el, 'cue')) continue;
          const dur = num(el, ':scope > duration', 0);
          const isChord = !!q(el, ':scope > chord');
          const start = isChord ? lastStart : pos;
          if (!isChord) pos += dur;
          lastStart = start;
          const staffN = parseInt((q(el, 'staff') || { textContent: '1' }).textContent, 10);
          const staff = usePartsAsHands ? (pi === 0 ? 'R' : 'L') : (staffN >= 2 ? 'L' : 'R');
          const vkey = (q(el, 'voice') || { textContent: '1' }).textContent + ':' + staffN;
          const ql = dur / div;
          if (isChord && lastEv && lastEv._vk === vkey + staff) {
            const pe = q(el, 'pitch');
            if (pe) lastEv.n.push(pitch(pe, el));
            continue;
          }
          const bucket = slot[staff][vkey] = slot[staff][vkey] || { hand: staff, ev: [] };
          const ty = q(el, ':scope > type');
          let d, dots;
          if (ty && TYPE[ty.textContent]) { d = TYPE[ty.textContent]; dots = el.querySelectorAll(':scope > dot').length; }
          else { const r = qlToDur(ql); d = r[1]; dots = r[2]; }
          const e = { t: start / div, d, ql, _vk: vkey + staff };
          if (dots) e.dots = dots;
          const tm = q(el, 'time-modification');
          if (tm) e.tup = [num(tm, 'actual-notes', 3), num(tm, 'normal-notes', 2)];
          if (q(el, 'rest')) e.rest = true;
          else { const pe = q(el, 'pitch'); if (!pe) continue; e.n = [pitch(pe, el)]; }
          bucket.ev.push(e); lastEv = e;
        }
      });
    });
    function pitch(pe, el) {
      const step = q(pe, 'step').textContent.trim();
      const alter = num(pe, 'alter', 0); const oct = num(pe, 'octave', 4);
      const m = 12 * (oct + 1) + STEP[step] + alter;
      const acc = alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : '';
      const n = { m, k: step.toLowerCase() + acc + '/' + oct };
      if ([...el.querySelectorAll(':scope > tie')].some(t => t.getAttribute('type') === 'stop')) n.tie = 1;
      return n;
    }
    const len = time[0] * 4 / time[1];
    let start = 0;
    const measures = perMeasure.map((slot, i) => {
      const ms = { num: i + 1, start, len, R: [], L: [] };
      for (const st of ['R', 'L']) {
        ms[st] = Object.values(slot[st]).filter(v => v.ev.some(e => !e.rest)).map(v => {
          v.ev.forEach(e => delete e._vk);
          v.ev.sort((a, b) => a.t - b.t);
          return v;
        });
      }
      // pickup / short bars
      const maxEnd = Math.max(0, ...['R', 'L'].flatMap(st => ms[st].flatMap(v => v.ev.map(e => e.t + e.ql))));
      if (i === 0 && maxEnd > 0 && maxEnd < len - EPS) ms.len = maxEnd;
      start += ms.len;
      return ms;
    });
    let ttl = title;
    const wt = doc.querySelector('work-title, movement-title'); if (wt && wt.textContent.trim()) ttl = wt.textContent.trim();
    const comp = doc.querySelector('creator[type="composer"]');
    return {
      id: 'imp-' + Date.now().toString(36), title: ttl || 'Imported song', composer: comp ? comp.textContent.trim() : 'Imported',
      level: 'advanced', bpm: bpm || 90, time, key: KEYS_BY_FIFTHS[fifths] || 'C', source: 'Imported MusicXML file', measures, imported: true,
    };
  }

  return { prepare, steps, makeEasy, arrange, flatten, fromNotes, spellIn, TPQ, LEVEL_NAMES, fromMidi, fromMusicXml, isBlack, wpos, qlToDur, parseMidiFile };
})();
