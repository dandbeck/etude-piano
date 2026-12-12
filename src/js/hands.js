// Two hands seen from above, the way a camera over the piano sees a player's hands: fingertips rest on the
// keys, knuckles just past the front edge of the keys, the back of the hand and wrist below the keyboard.
// Fingertips glide to the keys they should play (from the app's fingering); the finger to play next is
// outlined in the hand's colour and shows its number, and dips when you play it.
const Hands = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  // left-to-right slot of each finger: right hand thumb on the left, left hand thumb on the right
  const slot = (hand, f) => (hand === 'R' ? f - 1 : 5 - f);
  const EDGE = '#9a5f43', NAIL = '#f6d7cc', NAIL_EDGE = '#c98f7a', WRINKLE = 'rgba(120,64,40,.28)';
  // finger widths and lengths in white-key widths (a real index finger is about 0.75 of a key wide)
  const WIDTH = { 1: 0.86, 2: 0.74, 3: 0.76, 4: 0.7, 5: 0.6 };
  const REST = { 1: 0, 2: 0.1, 3: 0, 4: 0.08, 5: 0.22 }; // how much shorter each finger reaches when free
  let uid = 0;

  // a tapered finger: round tip at b, width wa at a and wb at b, with a slight bulge at the middle joint
  function fingerPath(a, b, wa, wb) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const ra = wa / 2, rb = wb / 2, rm = (ra + rb) / 2 * 1.04;
    const m = [a[0] + dx * 0.55, a[1] + dy * 0.55];
    const P = (p, r, s) => `${(p[0] + nx * r * s).toFixed(1)},${(p[1] + ny * r * s).toFixed(1)}`;
    const tip = [b[0] + ux * rb * 1.1, b[1] + uy * rb * 1.1];
    const base = [a[0] - ux * ra * 0.6, a[1] - uy * ra * 0.6];
    return `M${P(a, ra, 1)} Q${P(m, rm, 1.08)} ${P(b, rb, 1)} Q${(tip[0] + nx * rb * 0.95).toFixed(1)},${(tip[1] + ny * rb * 0.95).toFixed(1)} ${tip[0].toFixed(1)},${tip[1].toFixed(1)}` +
      ` Q${(tip[0] - nx * rb * 0.95).toFixed(1)},${(tip[1] - ny * rb * 0.95).toFixed(1)} ${P(b, rb, -1)} Q${P(m, rm, -1.08)} ${P(a, ra, -1)}` +
      ` Q${P(base, ra, 0)} ${P(a, ra, 1)} Z`;
  }
  // smooth closed curve through points (Catmull-Rom as cubic Béziers)
  function smooth(P) {
    const n = P.length; let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d + ' Z';
  }
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // a short curved line across the finger at fraction t from a to b (skin wrinkles over a joint)
  function across(a, b, t, w, bow = 1.5) {
    const p = lerp(a, b, t), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, r = w * 0.28;
    return `M${(p[0] + nx * r).toFixed(1)},${(p[1] + ny * r).toFixed(1)} Q${(p[0] + dx / L * bow).toFixed(1)},${(p[1] + dy / L * bow).toFixed(1)} ${(p[0] - nx * r).toFixed(1)},${(p[1] - ny * r).toFixed(1)}`;
  }

  function create(container, geom) {
    const id = 'hd' + (++uid);
    const svg = mk('svg', { class: 'hands-layer', 'aria-hidden': 'true' });
    container.appendChild(svg);
    const defs = mk('defs', {}, svg);
    const hands = {};
    for (const h of ['L', 'R']) {
      // skin: warm light tone on the back of the hand, a little darker toward the wrist and the edges
      const grad = mk('radialGradient', { id: `${id}-skin-${h}`, gradientUnits: 'userSpaceOnUse' }, defs);
      [['0', '#f6d2b8'], ['0.55', '#ecbf9f'], ['1', '#cf9677']].forEach(([o, c]) => mk('stop', { offset: o, 'stop-color': c }, grad));
      const g = mk('g', { class: 'hand-' + h, style: 'filter:drop-shadow(0 3px 4px rgba(0,0,0,.38))' }, svg);
      const layers = {};
      for (const name of ['hi', 'edge', 'skin', 'shade', 'detail']) layers[name] = mk('g', {}, g);
      const fill = `url(#${id}-skin-${h})`;
      const palmEdge = mk('path', { fill: 'none', stroke: EDGE, 'stroke-width': 2.2 }, layers.edge);
      const palmSkin = mk('path', { fill }, layers.skin);
      const sleeve = mk('path', { fill: h === 'R' ? '#3a4152' : '#394150' }, layers.detail);
      const tendons = mk('path', { fill: 'none', stroke: 'rgba(255,240,228,.35)', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, layers.shade);
      const hiColor = h === 'R' ? 'var(--rh)' : 'var(--lh)';
      const fingers = [];
      for (let f = 1; f <= 5; f++) {
        fingers.push({
          f,
          hi: mk('path', { fill: 'none', stroke: hiColor, 'stroke-width': 5, 'stroke-linejoin': 'round' }, layers.hi),
          edge: mk('path', { fill: 'none', stroke: EDGE, 'stroke-width': 2.2 }, layers.edge),
          skin: mk('path', { fill }, layers.skin),
          shine: mk('path', { fill: 'none', stroke: 'rgba(255,244,236,.28)', 'stroke-linecap': 'round' }, layers.shade),
          wrinkles: mk('path', { fill: 'none', stroke: WRINKLE, 'stroke-width': 1, 'stroke-linecap': 'round' }, layers.shade),
          nail: mk('path', { fill: NAIL, stroke: NAIL_EDGE, 'stroke-width': 0.8 }, layers.detail),
          badge: mk('circle', { r: 8.5, fill: hiColor, stroke: '#fff', 'stroke-width': 1.5 }, layers.detail),
          num: mk('text', { 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#fff', 'dominant-baseline': 'central' }, layers.detail),
          x: null, tx: null, down: 0, tdown: 0, active: false, assigned: false, tblack: false,
        });
        fingers[f - 1].num.textContent = f;
      }
      hands[h] = { g, grad, palmEdge, palmSkin, sleeve, tendons, fingers, visible: false, dim: false };
    }

    let W = 0, H = 0, ww = 20, ky0 = 0, ky1 = 60, kb = 37;
    function resize() {
      const r = container.getBoundingClientRect();
      W = r.width; H = r.height;
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      ww = geom.whiteWidth();
      const k = geom.keys(); ky0 = k.top; ky1 = k.bottom; kb = k.blackBottom;
    }

    // anchors: [{f, midi, active}] for one hand
    function setTargets(h, anchors, dim) {
      const hd = hands[h];
      hd.dim = dim;
      const pts = anchors.filter(a => a.f).map(a => ({ s: slot(h, a.f), x: geom.cx(a.midi), black: geom.black(a.midi), f: a.f, active: a.active }));
      if (!pts.length) { if (!hd.visible) return; hd.fingers.forEach(fi => { fi.tdown = 0; fi.active = false; }); return; }
      hd.visible = true;
      const bySlot = new Map(); for (const p of pts) if (!bySlot.has(p.s) || p.active) bySlot.set(p.s, p);
      const sorted = [...bySlot.values()].sort((a, b) => a.s - b.s);
      const sp = ww * 1.02;
      for (const fi of hd.fingers) {
        const s = slot(h, fi.f);
        let x;
        const lo = [...sorted].reverse().find(p => p.s <= s), hi = sorted.find(p => p.s >= s);
        if (lo && hi && lo !== hi) x = lo.x + (hi.x - lo.x) * (s - lo.s) / (hi.s - lo.s);
        else if (lo && lo.s === s) x = lo.x;
        else if (lo) x = lo.x + (s - lo.s) * sp;
        else x = hi.x - (hi.s - s) * sp;
        const p = bySlot.get(s);
        fi.tx = x; fi.tblack = p ? p.black : false; fi.active = !!(p && p.active); fi.tdown = fi.active ? 1 : 0; fi.assigned = !!p;
      }
      const order = hd.fingers.slice().sort((a, b) => slot(h, a.f) - slot(h, b.f));
      for (let i = 1; i < order.length; i++) if (order[i].tx < order[i - 1].tx + ww * 0.6) order[i].tx = order[i - 1].tx + ww * 0.6;
      for (const fi of hd.fingers) if (fi.x == null) fi.x = fi.tx;
    }

    function pulse(h, f) { const fi = hands[h].fingers[f - 1]; if (fi) fi.down = 1.6; }

    function frame(dt) {
      const k = Math.min(1, dt * 12);
      const KH = ky1 - ky0, bed = H - ky1;
      // finger width from the key width, but never so wide that a short keyboard looks crowded
      const unit = Math.max(9, Math.min(34, ww, KH * 0.42));
      for (const h of ['L', 'R']) {
        const hd = hands[h];
        hd.g.style.display = hd.visible ? '' : 'none';
        if (!hd.visible) continue;
        hd.g.style.opacity = hd.dim ? 0.42 : 1;
        const out = h === 'R' ? -1 : 1; // toward the thumb
        for (const fi of hd.fingers) { fi.x += (fi.tx - fi.x) * k; fi.down += (fi.tdown - fi.down) * Math.min(1, dt * 10); }
        const F = hd.fingers;
        const cx = (F[1].x + F[2].x + F[3].x + F[4].x) / 4;
        // knuckles of fingers 2-5 sit on an arc just past the front of the keys (middle finger highest)
        const kY = ky1 + Math.max(4, bed * 0.28);
        const knuck = {}, tips = {};
        for (const fi of F.slice(1)) {
          const s = slot(h, fi.f) - (h === 'R' ? 1 : 0); // 0..3 left to right among fingers 2-5
          const nat = cx + (s - 1.5) * unit * 0.95;
          const kx = nat * 0.45 + fi.x * 0.55; // knuckles spread with the fingers, but less
          const ky = kY + { 2: 2, 3: 0, 4: 3, 5: 9 }[fi.f] * unit / 20;
          // tip: on a white key in front of the black keys, on a black key near its end; free fingers hover nearer the edge
          let ty = fi.assigned ? (fi.tblack ? kb - KH * 0.1 : ky0 + KH * 0.8) : ky0 + KH * (0.8 + REST[fi.f]);
          ty = Math.min(ty, ky - unit * 1.3);
          ty += fi.down * KH * 0.05;
          knuck[fi.f] = [kx, ky]; tips[fi.f] = [fi.x, ty];
        }
        // thumb: from the base of the palm on the thumb side, angled in toward the keys
        const th = F[0], k2 = knuck[2];
        // a thumb lies flatter than the fingers: its tip plays near the front edge of the key, and when free it
        // stays tucked in next to the index finger
        const cmc = [k2[0] + out * unit * 1.25, kY + unit * 1.6];
        if (!th.assigned) th.x = th.tx = k2[0] + out * unit * 1.1;
        let tty = th.assigned ? (th.tblack ? kb - KH * 0.02 : ky0 + KH * 0.9) : ky1 - unit * 0.1;
        tty = Math.max(tty, kY - unit * 2.6);
        tty += th.down * KH * 0.04;
        const ttip = [th.x, tty];
        // a stretched thumb pulls its base along, so it reads as a thumb and not a long finger
        const reach = (ttip[0] - k2[0]) * out - unit * 1.4;
        if (reach > 0) cmc[0] += out * reach * 0.6;
        const mcp0 = lerp(cmc, ttip, 0.5);
        const mcp = [mcp0[0] + out * unit * 0.4, mcp0[1] + unit * 0.2];
        tips[1] = ttip; knuck[1] = mcp;
        // back of the hand: index knuckle, across the knuckles, down the little-finger side to the wrist, back up the thumb side
        const k3 = knuck[3], k4 = knuck[4], k5 = knuck[5];
        const wristY = H + unit * 1.2;
        const wx = (k2[0] + k5[0]) / 2 + out * unit * 0.25, half = Math.max(unit * 1.55, Math.abs(k5[0] - k2[0]) * 0.42);
        const P = [
          [k2[0] + out * unit * 0.32, k2[1] + unit * 0.05], [k2[0], k2[1] - unit * 0.32], [k3[0], k3[1] - unit * 0.34], [k4[0], k4[1] - unit * 0.3],
          [k5[0] - out * unit * 0.1, k5[1] - unit * 0.24], [k5[0] - out * unit * 0.4, k5[1] + unit * 0.3],
          [lerp([k5[0] - out * unit * 0.45, 0], [wx - out * half, 0], 0.5)[0], (k5[1] + wristY) / 2],
          [wx - out * half, wristY], [wx + out * half, wristY],
          [cmc[0] + out * unit * 0.45, cmc[1] + unit * 0.5], [mcp[0] + out * unit * 0.1, mcp[1] + unit * 0.2],
        ];
        const d = smooth(P);
        hd.palmEdge.setAttribute('d', d); hd.palmSkin.setAttribute('d', d);
        // shirt cuff at the very bottom, when there is room for it
        const cy = H - Math.min(10, bed * 0.18);
        hd.sleeve.setAttribute('d', `M${wx - out * half * 1.25},${H + 2} L${wx - out * half * 1.15},${cy} Q${wx},${cy - 4} ${wx + out * half * 1.15},${cy} L${wx + out * half * 1.25},${H + 2} Z`);
        hd.sleeve.style.display = bed > 30 ? '' : 'none';
        // skin light: brightest over the middle knuckles
        const mid = [(k3[0] + k4[0]) / 2, kY + unit * 0.6];
        hd.grad.setAttribute('cx', mid[0]); hd.grad.setAttribute('cy', mid[1]); hd.grad.setAttribute('fx', mid[0] - out * unit * 0.5); hd.grad.setAttribute('fy', mid[1] - unit * 0.3);
        hd.grad.setAttribute('r', unit * 4.2);
        // faint tendons from each knuckle toward the wrist
        let td = '';
        for (const f of [2, 3, 4, 5]) { const a = knuck[f], b = [wx + (a[0] - wx) * 0.35, wristY - unit * 0.2]; td += `M${lerp(a, b, 0.12).map(v => v.toFixed(1)).join(',')} L${lerp(a, b, 0.62).map(v => v.toFixed(1)).join(',')} `; }
        hd.tendons.setAttribute('d', td);
        for (const fi of F) {
          const base = WIDTH[fi.f] * unit;
          let a, b, wa, wb;
          if (fi.f === 1) { a = lerp(cmc, mcp, 0.35); b = ttip; wa = base * 1.3; wb = base * 0.84; }
          else { a = [knuck[fi.f][0], knuck[fi.f][1] + unit * 0.25]; b = tips[fi.f]; wa = base; wb = base * 0.82; }
          const fp = fingerPath(a, b, wa, wb);
          fi.edge.setAttribute('d', fp); fi.skin.setAttribute('d', fp); fi.hi.setAttribute('d', fp);
          fi.hi.style.display = fi.active ? '' : 'none';
          // light along the top of the finger, wrinkles over the two joints
          const s0 = lerp(a, b, fi.f === 1 ? 0.35 : 0.12), s1 = lerp(a, b, 0.86), sh = -wb * 0.12;
          fi.shine.setAttribute('d', `M${(s0[0] + sh).toFixed(1)},${s0[1].toFixed(1)} L${(s1[0] + sh).toFixed(1)},${s1[1].toFixed(1)}`);
          fi.shine.setAttribute('stroke-width', Math.max(1.5, wb * 0.22));
          fi.wrinkles.setAttribute('d', fi.f === 1 ? across(a, b, 0.62, wb * 1.05) : across(a, b, 0.52, wa) + ' ' + across(a, b, 0.78, wb));
          // nail: a rounded oblong at the tip, pointing along the finger
          const ux = b[0] - a[0], uy = b[1] - a[1], L = Math.hypot(ux, uy) || 1, nxv = ux / L, nyv = uy / L;
          const nc = [b[0] + nxv * wb * 0.05, b[1] + nyv * wb * 0.05];
          const nw = wb * 0.33, nl = wb * 0.5, ang = Math.atan2(uy, ux) * 180 / Math.PI - 90;
          fi.nail.setAttribute('d', `M${-nw},${-nl * 0.55} Q${-nw},${nl * 0.75} 0,${nl * 0.78} Q${nw},${nl * 0.75} ${nw},${-nl * 0.55} Q0,${-nl * 0.75} ${-nw},${-nl * 0.55} Z`);
          fi.nail.setAttribute('transform', `translate(${nc[0].toFixed(1)} ${nc[1].toFixed(1)}) rotate(${ang.toFixed(1)})`);
          const showBadge = fi.active || fi.down > 0.4;
          fi.badge.style.display = fi.num.style.display = showBadge ? '' : 'none';
          const by = b[1] + wb * 0.95; // on the finger, just behind the nail, so the key itself stays visible
          fi.badge.setAttribute('cx', b[0]); fi.badge.setAttribute('cy', by);
          fi.num.setAttribute('x', b[0]); fi.num.setAttribute('y', by);
        }
      }
    }
    function hide() { for (const h of ['L', 'R']) { hands[h].visible = false; hands[h].fingers.forEach(fi => { fi.x = null; }); } }
    return { resize, setTargets, frame, pulse, hide, svg };
  }
  return { create };
})();
