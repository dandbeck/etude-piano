// Animated hands drawn over the on-screen keyboard. Fingertips glide to the keys they should play,
// using the app's computed fingering; the finger that plays next dips and shows its number.
const Hands = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  // left-to-right slot of each finger: right hand thumb on the left, left hand thumb on the right
  const slot = (hand, f) => (hand === 'R' ? f - 1 : 5 - f);
  const SKIN = '#efc4a3', EDGE = '#a76a4a', CREASE = 'rgba(140,80,50,.55)', NAIL = '#f9e3d6';
  const SEGS = [3, 3, 3, 3, 3];

  function create(container, geom) {
    const svg = mk('svg', { class: 'hands-layer', 'aria-hidden': 'true' });
    container.appendChild(svg);
    const hands = {};
    for (const h of ['L', 'R']) {
      const g = mk('g', { class: 'hand-' + h, style: 'filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))' }, svg);
      // the hand is drawn as thick round-capped strokes: an edge-coloured layer, a highlight layer for the
      // finger to play, then a skin layer on top, so palm, thumb and fingers merge into one outline
      const layers = {};
      for (const name of ['edge', 'hi', 'skin', 'detail']) layers[name] = mk('g', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      const palmEdge = mk('path', { fill: EDGE, stroke: EDGE, 'stroke-width': 2.4 }, layers.edge);
      const palmSkin = mk('path', { fill: SKIN, stroke: 'none' }, layers.skin);
      const hiColor = h === 'R' ? 'var(--rh)' : 'var(--lh)';
      const fingers = [];
      for (let f = 1; f <= 5; f++) {
        const segs = [];
        for (let k = 0; k < SEGS[f - 1]; k++) {
          segs.push({
            edge: mk('line', { stroke: EDGE }, layers.edge),
            hi: mk('line', { stroke: hiColor }, layers.hi),
            skin: mk('line', { stroke: SKIN }, layers.skin),
          });
        }
        const creases = [mk('path', { fill: 'none', stroke: CREASE, 'stroke-width': 1 }, layers.detail), mk('path', { fill: 'none', stroke: CREASE, 'stroke-width': 1 }, layers.detail)];
        const knuckle = mk('path', { fill: 'none', stroke: CREASE, 'stroke-width': 1, opacity: 0.7 }, layers.detail);
        const nail = mk('ellipse', { fill: NAIL, stroke: '#d8a487', 'stroke-width': 0.7 }, layers.detail);
        const badge = mk('circle', { r: 9, fill: hiColor, stroke: '#fff', 'stroke-width': 1.5 }, layers.detail);
        const num = mk('text', { 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#fff', 'dominant-baseline': 'central' }, layers.detail);
        num.textContent = f;
        fingers.push({ f, segs, creases, knuckle, nail, badge, num, x: null, tx: null, down: 0, tdown: 0, active: false });
      }
      hands[h] = { g, palmEdge, palmSkin, fingers, visible: false, dim: false };
    }

    let W = 0, H = 0, ww = 20;
    function resize() {
      const r = container.getBoundingClientRect();
      W = r.width; H = r.height;
      svg.setAttribute('width', W); svg.setAttribute('height', H);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      ww = geom.whiteWidth();
    }

    // anchors: [{f, midi, active}] for one hand
    function setTargets(h, anchors, dim) {
      const hd = hands[h];
      hd.dim = dim;
      const pts = anchors.filter(a => a.f).map(a => ({ s: slot(h, a.f), x: geom.cx(a.midi), black: geom.black(a.midi), f: a.f, active: a.active }));
      if (!pts.length) { if (!hd.visible) return; hd.fingers.forEach(fi => { fi.tdown = 0; fi.active = false; }); return; }
      hd.visible = true;
      // one point per slot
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
        // extra room next to the thumb
        if (fi.f === 1 && !bySlot.has(s)) x += (h === 'R' ? -1 : 1) * ww * 0.25;
        const p = bySlot.get(s);
        fi.tx = x;
        fi.tblack = p ? p.black : false;
        fi.active = !!(p && p.active);
        fi.tdown = fi.active ? 1 : 0;
        fi.assigned = !!p;
      }
      // keep fingers in order and not overlapping
      const order = hd.fingers.slice().sort((a, b) => slot(h, a.f) - slot(h, b.f));
      for (let i = 1; i < order.length; i++) if (order[i].tx < order[i - 1].tx + ww * 0.55) order[i].tx = order[i - 1].tx + ww * 0.55;
      for (const fi of hd.fingers) if (fi.x == null) fi.x = fi.tx;
    }

    function pulse(h, f) { const fi = hands[h].fingers[f - 1]; if (fi) fi.down = 1.6; }

    const setLine = (el, a, b, w) => { el.setAttribute('x1', a[0]); el.setAttribute('y1', a[1]); el.setAttribute('x2', b[0]); el.setAttribute('y2', b[1]); el.setAttribute('stroke-width', w); };
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    function crease(a, b, t, w) { // short line across the finger at fraction t from a to b
      const p = lerp(a, b, t), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, r = w * 0.32;
      return `M${p[0] + nx * r},${p[1] + ny * r} Q${p[0] + dx / L * 2},${p[1] + dy / L * 2} ${p[0] - nx * r},${p[1] - ny * r}`;
    }

    function frame(dt) {
      const k = Math.min(1, dt * 14);
      const fw = Math.max(9, Math.min(28, ww * 0.64));
      for (const h of ['L', 'R']) {
        const hd = hands[h];
        hd.g.style.display = hd.visible ? '' : 'none';
        if (!hd.visible) continue;
        hd.g.style.opacity = hd.dim ? 0.4 : 0.92;
        const out = h === 'R' ? -1 : 1; // direction of the thumb side
        for (const fi of hd.fingers) { fi.x += (fi.tx - fi.x) * k; fi.down += (fi.tdown - fi.down) * Math.min(1, dt * 10); }
        const F = hd.fingers;
        const cx = (F[1].x + F[2].x + F[3].x + F[4].x) / 4;
        const kY = H * 0.74;
        const knuck = {}, tips = {};
        // fingers 2-5: knuckles sit on a gentle arc across the back of the hand
        for (const fi of F.slice(1)) {
          const s = slot(h, fi.f) - (h === 'R' ? 1 : 0); // 0..3 left to right among fingers 2-5
          const nat = cx + (s - 1.5) * ww * 0.98;
          const kx = nat * 0.55 + fi.x * 0.45;
          const ky = kY + [0, 0, H * 0.012, 0, H * 0.01, H * 0.05][fi.f];
          const rest = { 2: 0.40, 3: 0.36, 4: 0.40, 5: 0.50 }[fi.f];
          let ty = fi.assigned ? (fi.tblack ? H * 0.28 : H * 0.44) : H * rest;
          if (fi.f === 5 && fi.assigned && !fi.tblack) ty = H * 0.5;
          ty += fi.down * H * 0.035;
          knuck[fi.f] = [kx, ky]; tips[fi.f] = [fi.x, ty];
        }
        // thumb: grows from the lower side of the palm, angled in, two segments
        const th = F[0];
        const k2 = knuck[2];
        const cmc = [k2[0] + out * ww * 1.15, kY + H * 0.36];
        let tty = th.assigned ? (th.tblack ? H * 0.36 : H * 0.54) : H * 0.6;
        tty += th.down * H * 0.035;
        const ttip = [th.x, tty];
        const mcp0 = lerp(cmc, ttip, 0.48);
        const mcp = [mcp0[0] + out * ww * 0.35, mcp0[1] + H * 0.02]; // knuckle bulges outward
        tips[1] = ttip; knuck[1] = mcp;
        // palm outline (index knuckle -> little knuckle -> down to the wrist -> thumb base)
        const k5 = knuck[5], k3 = knuck[3], k4 = knuck[4];
        const wristY = H * 1.6;
        const P = [
          [k2[0] + out * fw * 0.35, k2[1] + fw * 0.1], [k3[0], k3[1] - fw * 0.3], [k4[0], k4[1] - fw * 0.25],
          [k5[0] - out * fw * 0.45, k5[1] + fw * 0.1], [k5[0] - out * fw * 0.6, kY + H * 0.3], [k5[0] - out * fw * 0.4, wristY],
          [cmc[0] + out * fw * 0.5, wristY], [cmc[0] + out * fw * 0.55, cmc[1]], [mcp[0] - out * fw * 0.1, mcp[1] + fw * 0.4],
        ];
        const d = 'M' + P.map(p => p.join(',')).join(' L') + ' Z';
        hd.palmEdge.setAttribute('d', d); hd.palmSkin.setAttribute('d', d);
        for (const fi of F) {
          const w = fi.f === 1 ? fw * 1.18 : fw * (fi.f === 5 ? 0.86 : 1);
          let pts;
          if (fi.f === 1) pts = [cmc, mcp, lerp(mcp, ttip, 0.5), ttip];
          else { const a = knuck[fi.f], b = tips[fi.f]; pts = [a, lerp(a, b, 0.46), lerp(a, b, 0.76), b]; }
          const widths = fi.f === 1 ? [w * 1.45, w * 1.0, w * 0.92] : [w, w * 0.93, w * 0.86];
          fi.segs.forEach((sg, i) => {
            const a = pts[i], b = pts[i + 1];
            setLine(sg.edge, a, b, widths[i] + 2.4);
            setLine(sg.skin, a, b, widths[i]);
            setLine(sg.hi, a, b, widths[i] + 6);
            sg.hi.style.display = fi.active && !(fi.f === 1 && i === 0) ? '' : 'none'; // don't outline the thumb's base, it merges into the palm
          });
          const last = pts[pts.length - 1], prev = pts[pts.length - 2];
          fi.creases[0].setAttribute('d', crease(pts[1], pts[2], 0.02, widths[1]));
          fi.creases[1].setAttribute('d', crease(pts[2], pts[3], 0.02, widths[2]));
          fi.knuckle.setAttribute('d', fi.f === 1 ? '' : crease(pts[0], pts[1], 0.1, widths[0]));
          // nail near the tip, pointing along the finger
          const ux = (last[0] - prev[0]), uy = (last[1] - prev[1]), L = Math.hypot(ux, uy) || 1;
          const nw = widths[widths.length - 1];
          const nc = [last[0] - ux / L * nw * 0.15, last[1] - uy / L * nw * 0.15];
          fi.nail.setAttribute('cx', nc[0]); fi.nail.setAttribute('cy', nc[1]);
          fi.nail.setAttribute('rx', nw * 0.3); fi.nail.setAttribute('ry', nw * 0.38);
          fi.nail.setAttribute('transform', `rotate(${Math.atan2(uy, ux) * 180 / Math.PI + 90} ${nc[0]} ${nc[1]})`);
          const showBadge = fi.active || fi.down > 0.4;
          fi.badge.style.display = fi.num.style.display = showBadge ? '' : 'none';
          const by = last[1] - nw * 0.9;
          fi.badge.setAttribute('cx', last[0]); fi.badge.setAttribute('cy', by);
          fi.num.setAttribute('x', last[0]); fi.num.setAttribute('y', by);
        }
      }
    }
    function hide() { for (const h of ['L', 'R']) { hands[h].visible = false; hands[h].fingers.forEach(fi => { fi.x = null; }); } }
    return { resize, setTargets, frame, pulse, hide, svg };
  }
  return { create };
})();
