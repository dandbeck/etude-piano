const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 860, height: 400 } });
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: process.env.VF, contentType: 'application/javascript' }));
  await p.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  await p.evaluate(() => window.__etude.openSong(window.__etude.builtIn[0]));
  await p.click('#modeSeg button[data-mode="1"]');
  await p.click('#handSeg button[data-hands="R"]');
  await p.click('#playBtn');
  const r = await p.evaluate(() => new Promise(res => {
    const steps = window.__etude.steps(); let i = 0; const t0 = performance.now();
    const loop = () => {
      const st = window.__etude.state();
      while (i < steps.length && steps[i].time <= st.pos + 0.05) { for (const n of steps[i].notes) { Input.emit('on', n.midi, .8); Input.emit('off', n.midi, 0); } i++; }
      if (i >= 30 || performance.now() - t0 > 30000) return res(window.__etude.state());
      requestAnimationFrame(loop);
    };
    loop();
  }));
  console.log(JSON.stringify(r), errors);
  await b.close();
})();
