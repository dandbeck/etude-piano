// Animated hands drawn over the on-screen keyboard. Fingertips glide to the keys they should play,
// using the app's computed fingering; the finger that plays next dips and shows its number.
const Hands = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  // left-to-right slot of each finger: right hand thumb on the left, left hand thumb on the right
  const slot = (hand, f) => (hand === 'R' ? f - 1 : 5 - f);
  const FINGER_LEN = [0.62, 0.92, 1.0, 0.95, 0.78]; // relative lengths, thumb..little

  function create(container, geom) {
    const svg = mk('svg', { class: 'hands-layer', 'aria-hidden': 'true' });
    container.appendChild(svg);
    const defs = mk('defs', {}, svg);
    const g1 = mk('linearGradient', { id: 'skinF', x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    mk('stop', { offset: '0', 'stop-color': '#c98d68' }, g1);
    mk('stop', { offset: '.45', 'stop-color': '#f0c6a4' }, g1);
    mk('stop', { offset: '1', 'stop-color': '#cf9470' }, g1);
    const g2 = mk('radialGradient', { id: 'skinP', cx: '.5', cy: '.25', r: '.8' }, defs);
    mk('stop', { offset: '0', 'stop-color': '#f2cbab' }, g2);
    mk('stop', { offset: '1', 'stop-color': '#c48663' }, g2);

    const hands = {};
    for (const h of ['L', 'R']) {
      const g = mk('g', { class: 'hand-' + h }, svg);
      const palm = mk('path', { fill: 'url(#skinP)', stroke: '#a86d4c', 'stroke-width': 1.2 }, g);
      const fingers = [];
      for (let f = 1; f <= 5; f++) {
        const fg = mk('g', {}, g);
        const body = mk('path', { fill: 'url(#skinF)', stroke: '#a86d4c', 'stroke-width': 1.1 }, fg);
        const knuckle = mk('path', { fill: 'none', stroke: '#b67b58', 'stroke-width': 0.9, opacity: 0.6 }, fg);
        const nail = mk('ellipse', { fill: '#f8e1d4', stroke: '#d9a98d', 'stroke-width': 0.7, opacity: 0.9 }, fg);
        const badge = mk('circle', { r: 9, fill: h === 'R' ? 'var(--rh)' : 'var(--lh)', stroke: '#fff', 'stroke-width': 1.5 }, fg);
        const num = mk('text', { 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#fff', 'dominant-baseline': 'central' }, fg);
        num.textContent = f;
        fingers.push({ f, fg, body, knuckle, nail, badge, num, x: null, y: null, tx: null, ty: null, down: 0, tdown: 0, active: false });
      }
      hands[h] = { g, palm, fingers, visible: false, dim: false };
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

    function frame(dt) {
      const k = Math.min(1, dt * 14);
      const fw = Math.max(9, Math.min(30, ww * 0.68));
      for (const h of ['L', 'R']) {
        const hd = hands[h];
        hd.g.style.display = hd.visible ? '' : 'none';
        if (!hd.visible) continue;
        hd.g.style.opacity = hd.dim ? 0.38 : 0.86;
        const knY = H * 0.9;
        let minK = Infinity, maxK = -Infinity, sumX = 0;
        for (const fi of hd.fingers) { fi.x += (fi.tx - fi.x) * k; fi.down += (fi.tdown - fi.down) * Math.min(1, dt * 10); sumX += fi.x; }
        const cx = sumX / 5;
        for (const fi of hd.fingers) {
          const s = slot(h, fi.f);
          const isThumb = fi.f === 1;
          const natural = cx + (s - 2) * ww * 0.92;
          const out = h === 'R' ? -1 : 1; // thumb side
          let kx, ky, tipY;
          if (isThumb) {
            // the thumb grows from low on the side of the palm and comes in at an angle,
            // shorter and wider than the fingers, with its tip nearer the front of the keys
            kx = (cx + out * ww * 3.4) * 0.8 + fi.x * 0.2;
            ky = H * 1.18;
            tipY = fi.assigned && fi.tblack ? H * 0.44 : H * 0.7;
          } else {
            kx = natural * 0.55 + fi.x * 0.45;
            ky = knY;
            const len = H * 0.62 * FINGER_LEN[fi.f - 1];
            // black keys sit further back (higher on screen), so fingers reach further
            tipY = fi.assigned && fi.tblack ? H * 0.36 : ky - len;
            if (!fi.assigned) tipY = ky - len * 0.9;
          }
          tipY += fi.down * H * 0.035;
          const tx = fi.x, w = isThumb ? fw * 1.32 : fw * (fi.f === 5 ? 0.88 : 1);
          // finger as a tapered capsule from knuckle to tip
          const dx = tx - kx, dy = tipY - ky, L = Math.hypot(dx, dy) || 1;
          const nx = -dy / L, ny = dx / L;
          const wb = w * 0.56, wt = w * 0.46;
          const b1 = [kx + nx * wb, ky + ny * wb], b2 = [kx - nx * wb, ky - ny * wb];
          const t1 = [tx + nx * wt, tipY + ny * wt], t2 = [tx - nx * wt, tipY - ny * wt];
          const ux = dx / L, uy = dy / L;
          const cap = [tx + ux * wt * 1.25, tipY + uy * wt * 1.25];
          fi.body.setAttribute('d', `M${b1} L${t1} Q${cap[0] + nx * wt},${cap[1] + ny * wt} ${cap} Q${cap[0] - nx * wt},${cap[1] - ny * wt} ${t2} L${b2} Z`);
          // knuckle crease about 55% up the finger
          const mx = kx + dx * 0.55, my = ky + dy * 0.55;
          fi.knuckle.setAttribute('d', `M${mx + nx * wt * 0.7},${my + ny * wt * 0.7} Q${mx + ux * 3},${my + uy * 3} ${mx - nx * wt * 0.7},${my - ny * wt * 0.7}`);
          fi.nail.setAttribute('cx', tx + ux * wt * 0.45); fi.nail.setAttribute('cy', tipY + uy * wt * 0.45);
          fi.nail.setAttribute('rx', wt * 0.62); fi.nail.setAttribute('ry', wt * 0.8);
          fi.nail.setAttribute('transform', `rotate(${Math.atan2(uy, ux) * 180 / Math.PI + 90} ${tx + ux * wt * 0.45} ${tipY + uy * wt * 0.45})`);
          const showBadge = fi.active || fi.down > 0.4;
          fi.badge.style.display = fi.num.style.display = showBadge ? '' : 'none';
          const by = tipY - wt * 0.2;
          fi.badge.setAttribute('cx', tx); fi.badge.setAttribute('cy', by);
          fi.num.setAttribute('x', tx); fi.num.setAttribute('y', by);
          fi.body.setAttribute('fill', fi.active ? 'url(#skinF)' : 'url(#skinF)');
          fi.body.setAttribute('stroke', fi.active ? (h === 'R' ? 'var(--rh)' : 'var(--lh)') : '#a86d4c');
          fi.body.setAttribute('stroke-width', fi.active ? 2 : 1.1);
          if (!isThumb) { minK = Math.min(minK, kx - wb); maxK = Math.max(maxK, kx + wb); }
          fi._kx = kx; fi._ky = ky;
        }
        // palm: from the finger knuckles down past the bottom edge, thumb side wider
        const th = hd.fingers[0];
        const thumbSide = h === 'R' ? 'left' : 'right';
        const left = thumbSide === 'left' ? minK - fw * 0.9 : minK;
        const right = thumbSide === 'right' ? maxK + fw * 0.9 : maxK;
        const top = knY - fw * 0.5, bot = H + fw * 2.5;
        hd.palm.setAttribute('d', `M${left},${bot} L${left + fw * 0.2},${top + fw * 0.6} Q${left + fw * 0.3},${top} ${left + fw},${top} L${right - fw},${top} Q${right - fw * 0.3},${top} ${right - fw * 0.2},${top + fw * 0.6} L${right},${bot} Z`);
        // layer order: thumb, then palm over the thumb's base, then fingers
        if (hd.g.firstChild !== th.fg) hd.g.insertBefore(th.fg, hd.g.firstChild);
        if (th.fg.nextSibling !== hd.palm) hd.g.insertBefore(hd.palm, th.fg.nextSibling);
      }
    }
    function hide() { for (const h of ['L', 'R']) { hands[h].visible = false; hands[h].fingers.forEach(fi => { fi.x = null; }); } }
    return { resize, setTargets, frame, pulse, hide, svg };
  }
  return { create };
})();
