// Renders a song as one long two-staff line with VexFlow, and maps time <-> x position.
const Score = (() => {
  const VF = () => Vex.Flow;
  let STAVE_GAP = 92; // distance between treble and bass staff tops (set per song)
  let TOP = 30;
  let HEIGHT = TOP + STAVE_GAP + 110;
  // vertical room depends on how far notes go above the treble / below the bass staff
  function heightFor(song) {
    let hi = 77, lo = 43, lowT = 64, hiB = 57;
    for (const ms of song.measures) {
      for (const v of ms.R || []) for (const e of v.ev) for (const n of e.n || []) { hi = Math.max(hi, n.m); lowT = Math.min(lowT, n.m); }
      for (const v of ms.L || []) for (const e of v.ev) for (const n of e.n || []) { lo = Math.min(lo, n.m); hiB = Math.max(hiB, n.m); }
    }
    const step = 5 * 7 / 12; // px per semitone, roughly
    // room between the staves for ledger lines below the treble and above the bass, plus stems and finger numbers
    STAVE_GAP = Math.round(40 + Math.max(24, (64 - lowT) * step + 26) + Math.max(22, (hiB - 57) * step + 24));
    TOP = Math.round(Math.max(22, (hi - 77) * step + 30));
    const bottom = Math.round(Math.max(28, (43 - lo) * step + 32));
    HEIGHT = TOP + STAVE_GAP + 40 + bottom;
    return HEIGHT;
  }

  function durGhosts(ql) {
    // fill a gap of ql quarters with invisible ghost notes
    const out = [];
    const table = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.25, '16', 0], [0.125, '32', 0]];
    let left = ql;
    let guard = 0;
    while (left > 1e-3 && guard++ < 32) {
      const r = table.find(([v]) => v <= left + 1e-6);
      if (!r) break;
      out.push(r); left -= r[0];
    }
    return out;
  }

  function measureWidth(ms) {
    const onsets = new Set();
    for (const st of ['R', 'L']) for (const v of ms[st] || []) for (const e of v.ev) onsets.add(Math.round(e.t * 48));
    return Math.max(110, 30 + onsets.size * 27);
  }

  function makeNote(e, clef) {
    const F = VF();
    const dur = e.d + (e.rest ? 'r' : '');
    let note;
    if (e.rest) {
      note = new F.StaveNote({ keys: [clef === 'treble' ? 'b/4' : 'd/3'], duration: dur, clef, dots: e.dots || 0, align_center: e.d === 'w' });
    } else {
      const ns = e.n.slice().sort((a, b) => a.m - b.m);
      note = new F.StaveNote({ keys: ns.map(n => n.k), duration: dur, clef, dots: e.dots || 0, auto_stem: true });
      note._ns = ns;
    }
    if (e.dots) F.Dot.buildAndAttach([note], { all: true });
    note._ev = e;
    return note;
  }

  function buildVoice(voice, clef, ms, time) {
    const F = VF();
    const tickables = [];
    const real = [];
    let pos = 0;
    for (const e of voice.ev) {
      if (e.t > pos + 1e-3) for (const [, d, dots] of durGhosts(e.t - pos)) {
        const g = new F.GhostNote({ duration: d, dots });
        if (dots) F.Dot.buildAndAttach([g], { all: true });
        tickables.push(g);
      }
      const n = makeNote(e, clef);
      tickables.push(n); real.push(n);
      pos = Math.max(pos, e.t + e.ql);
    }
    const v = new F.Voice({ num_beats: time[0], beat_value: time[1] }).setMode(F.Voice.Mode.SOFT);
    v.addTickables(tickables);
    return { v, real, tickables };
  }

  function beamAndTuplets(real) {
    const F = VF();
    const beams = [], tuplets = [];
    // tuplets: consecutive events with tup, grouped by their summed real length
    let i = 0;
    while (i < real.length) {
      const e = real[i]._ev;
      if (e.tup) {
        const [act, norm] = e.tup;
        const grp = [real[i]]; let sum = e.ql;
        const target = (e.ql * act); // e.g. three triplet eighths = 1 quarter
        let j = i + 1;
        while (j < real.length && real[j]._ev.tup && sum < target - 1e-3) { grp.push(real[j]); sum += real[j]._ev.ql; j++; }
        try { tuplets.push(new F.Tuplet(grp, { num_notes: act, notes_occupied: norm, bracketed: false, ratioed: false })); } catch (err) { /* skip */ }
        const beamable = grp.filter(n => !n._ev.rest && ['8', '16', '32'].includes(n._ev.d));
        if (beamable.length === grp.length && grp.length > 1) { try { beams.push(new F.Beam(grp)); } catch (err) { /* skip */ } }
        i = j;
      } else {
        const run = [];
        while (i < real.length && !real[i]._ev.tup) { run.push(real[i]); i++; }
        if (run.length > 1) {
          try { beams.push(...F.Beam.generateBeams(run, { maintain_stem_directions: false, beam_rests: false })); } catch (err) { /* skip */ }
        }
      }
    }
    return { beams, tuplets };
  }

  // Render. Returns layout info with time->x map and note element lookup.
  function render(container, song, scale) {
    const F = VF();
    container.innerHTML = '';
    const widths = song.measures.map(measureWidth);
    song._manyTuplets = song.events.filter(e => e.tup).length > 60; // printed editions stop marking every triplet
    const firstExtra = 110;
    const totalW = widths.reduce((a, b) => a + b, 0) + firstExtra + 40;
    const renderer = new F.Renderer(container, F.Renderer.Backends.SVG);
    renderer.resize(totalW, HEIGHT);
    const ctx = renderer.getContext();
    const svg = container.querySelector('svg');
    const fitH = scale; // the caller passes the pixel height available; the scale is set after drawing
    let x = 10;
    const points = []; // {time, x}
    const elByEvent = new Map();
    const measureX = [];
    song.measures.forEach((ms, mi) => {
      const w = widths[mi] + (mi === 0 ? firstExtra : 0);
      const tre = new F.Stave(x, TOP, w);
      const bas = new F.Stave(x, TOP + STAVE_GAP, w);
      if (mi === 0) {
        tre.addClef('treble').addKeySignature(song.key).addTimeSignature(song.time.join('/'));
        bas.addClef('bass').addKeySignature(song.key).addTimeSignature(song.time.join('/'));
      }
      tre.setMeasure(ms.num);
      tre.setContext(ctx).draw(); bas.setContext(ctx).draw();
      if (mi === 0) {
        new F.StaveConnector(tre, bas).setType(F.StaveConnector.type.BRACE).setContext(ctx).draw();
        new F.StaveConnector(tre, bas).setType(F.StaveConnector.type.SINGLE_LEFT).setContext(ctx).draw();
      }
      new F.StaveConnector(tre, bas).setType(F.StaveConnector.type.SINGLE_RIGHT).setContext(ctx).draw();
      const built = [];
      const tv = (ms.R || []).map(v => ({ ...buildVoice(v, 'treble', ms, song.time), stave: tre, hand: v.hand }));
      const bv = (ms.L || []).map(v => ({ ...buildVoice(v, 'bass', ms, song.time), stave: bas, hand: v.hand }));
      built.push(...tv, ...bv);
      // stem directions for 2-voice staves
      for (const group of [tv, bv]) if (group.length > 1) group.forEach((b, k) => b.real.forEach(n => { if (!n._ev.rest) n.setStemDirection(k === 0 ? 1 : -1); }));
      const fmt = new F.Formatter();
      try {
        if (tv.length) { F.Accidental.applyAccidentals(tv.map(b => b.v), song.key); }
        if (bv.length) { F.Accidental.applyAccidentals(bv.map(b => b.v), song.key); }
      } catch (err) { /* ignore accidental errors */ }
      const bt = built.map(b => ({ ...b, ...beamAndTuplets(b.real) }));
      // finger numbers
      for (const b of bt) for (const n of b.real) {
        if (n._ev.rest) continue;
        n._ns.forEach((nn, idx) => {
          if (nn.f == null || nn.tie) return;
          const fg = new F.FretHandFinger(String(nn.f));
          fg.setPosition(b.hand === 'R' ? F.Modifier.Position.ABOVE : F.Modifier.Position.BELOW);
          if (b.real.length && n._ns.length > 1) fg.setPosition(F.Modifier.Position.LEFT);
          try { n.addModifier(fg, idx); } catch (err) { /* ignore */ }
        });
      }
      const voicesAll = bt.map(b => b.v);
      if (voicesAll.length) {
        try {
          if (tv.length) fmt.joinVoices(tv.map(b => b.v));
          if (bv.length) fmt.joinVoices(bv.map(b => b.v));
          const startX = Math.max(tre.getNoteStartX(), bas.getNoteStartX());
          tre.setNoteStartX(startX); bas.setNoteStartX(startX);
          fmt.format(voicesAll, Math.max(40, w - (startX - x) - 18));
        } catch (err) { console.warn('format', ms.num, err); }
      }
      for (const b of bt) {
        try { b.v.draw(ctx, b.stave); } catch (err) { console.warn('draw', ms.num, err); }
        b.beams.forEach(bm => { try { bm.setContext(ctx).draw(); } catch (err) { /* */ } });
        if (mi < 2 || !song._manyTuplets) b.tuplets.forEach(tp => { try { tp.setContext(ctx).draw(); } catch (err) { /* */ } });
        for (const n of b.real) {
          const el = n.getSVGElement && n.getSVGElement();
          if (el) { el.classList.add('vn'); elByEvent.set(n._ev.id, el); }
          points.push({ time: ms.start + n._ev.t, x: n.getAbsoluteX() + 6 });
        }
      }
      measureX.push({ start: ms.start, x0: x, x1: x + w });
      points.push({ time: ms.start, x: Math.max(tre.getNoteStartX(), x + 10) - 4, bar: true });
      x += w;
    });
    // build monotonic time->x map: for each time keep min x among notes at that time
    const byT = new Map();
    for (const p of points) {
      const k = Math.round(p.time * 960);
      if (!byT.has(k) || (!p.bar && byT.get(k).bar) || (p.bar === byT.get(k).bar && p.x < byT.get(k).x)) byT.set(k, p);
    }
    const map = [...byT.values()].sort((a, b) => a.time - b.time);
    const last = song.measures[song.measures.length - 1];
    if (last) map.push({ time: last.start + last.len, x: x - 4 });
    for (let i = 1; i < map.length; i++) if (map[i].x < map[i - 1].x) map[i].x = map[i - 1].x;
    // fit the drawing's real vertical extent (ledger lines, stems, finger numbers) into the space available
    let y0 = 0, hh = HEIGHT;
    try { const bb = svg.getBBox(); if (bb.height > 0) { y0 = Math.floor(bb.y) - 6; hh = Math.ceil(bb.y + bb.height) + 6 - y0; } } catch (err) { /* not in DOM */ }
    scale = Math.max(0.4, Math.min(1.15, fitH / hh));
    svg.setAttribute('viewBox', `0 ${y0} ${totalW} ${hh}`);
    svg.setAttribute('width', totalW * scale); svg.setAttribute('height', hh * scale);
    svg.style.width = totalW * scale + 'px'; svg.style.height = hh * scale + 'px';
    return {
      svg, scale, width: totalW * scale, height: hh * scale, measureX, elByEvent,
      xAt(time) {
        let lo = 0, hi = map.length - 1;
        if (time <= map[0].time) return map[0].x * scale;
        if (time >= map[hi].time) return map[hi].x * scale;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (map[mid].time <= time) lo = mid; else hi = mid; }
        const a = map[lo], b = map[hi];
        return (a.x + (b.x - a.x) * (time - a.time) / (b.time - a.time)) * scale;
      },
      // continuous inverse of xAt, for dragging the score
      timeAt(px) {
        const xx = px / scale;
        if (xx <= map[0].x) return map[0].time;
        for (let i = 1; i < map.length; i++) if (map[i].x >= xx) { const a = map[i - 1], b = map[i]; return b.x > a.x ? a.time + (b.time - a.time) * (xx - a.x) / (b.x - a.x) : a.time; }
        return map[map.length - 1].time;
      },
      timeAtX(px) {
        const xx = px / scale;
        for (let i = 1; i < map.length; i++) if (map[i].x >= xx) return map[i - 1].time;
        return map[map.length - 1].time;
      },
    };
  }

  return { render, heightFor };
})();
