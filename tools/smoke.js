// Headless smoke test: open the app, play songs in wait mode with simulated MIDI, check tempo mode, screenshot.
const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF;
const OUT = process.env.OUT || '/tmp';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 860, height: 400 }, deviceScaleFactor: 1, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  await page.screenshot({ path: OUT + '/lib.png' });
  for (const idx of [0, 1, 2, 3]) {
    await page.evaluate(i => window.__etude.openSong(window.__etude.builtIn[i]), idx);
    await page.waitForTimeout(300);
    await page.screenshot({ path: OUT + `/song${idx}.png` });
    // wait mode: press every expected note
    const res = await page.evaluate(async () => {
      const st = window.__etude.state();
      const t0 = performance.now();
      let presses = 0;
      // we can't access steps directly; drive through Input with the expected keys from hint markers
      for (let k = 0; k < 4000; k++) {
        const _st = window.__etude.state(); const _s = window.__etude.steps()[_st.stepIdx]; const marks = _s ? _s.notes.map(n => ({ dataset: { m: n.midi } })) : [];
        if (!marks.length) break;
        // find midi under each mark by left position
        const keys = [...document.querySelectorAll('#keyboard .key')];
        for (const mk of marks) {
          const m = +mk.dataset.m;
          Input.emit('on', m, 0.8); Input.emit('off', m, 0); presses++;
        }
        if (k === 40) await new Promise(r => setTimeout(r, 400));
      }
      return { presses, ms: performance.now() - t0, end: window.__etude.state() };
    });
    console.log('song', idx, JSON.stringify(res));
    await page.waitForTimeout(500);
    await page.screenshot({ path: OUT + `/song${idx}-end.png` });
    await page.evaluate(() => document.getElementById('doneSheet').classList.add('hidden'));
  }
  // tempo mode at 50%, right hand only, a few seconds
  await page.evaluate(() => window.__etude.openSong(window.__etude.builtIn[0]));
  await page.click('#modeSeg button[data-mode="0.5"]');
  await page.click('#handSeg button[data-hands="R"]');
  await page.click('#playBtn');
  await page.waitForTimeout(6000);
  console.log('tempo', JSON.stringify(await page.evaluate(() => window.__etude.state())));
  await page.screenshot({ path: OUT + '/tempo.png' });
  console.log('errors', errors.slice(0, 20));
  await browser.close();
})();
