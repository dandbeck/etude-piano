// Open every built-in song, play it through in wait mode with simulated MIDI, and screenshot the start.
const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF, OUT = process.env.OUT || '/tmp', ONLY = process.env.ONLY;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 420 }, deviceScaleFactor: 1, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  if (process.env.PW) { await page.click('#unlockBtn'); await page.fill('#unlockPw', process.env.PW); await page.click('#unlockGo'); await page.waitForTimeout(1500); }
  await page.screenshot({ path: OUT + '/lib.png', fullPage: true });
  const ids = await page.evaluate(() => window.__etude.builtIn.map(s => s.id));
  for (const id of ids) {
    if (ONLY && !id.includes(ONLY)) continue;
    await page.evaluate(i => window.__etude.openSong(window.__etude.builtIn.find(s => s.id === i)), id);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${id}.png` });
    const res = await page.evaluate(async () => {
      let presses = 0, k = 0;
      for (; k < 20000; k++) {
        const st = window.__etude.state(); const s = window.__etude.steps()[st.stepIdx];
        if (!s) break;
        for (const n of s.notes) { Input.emit('on', n.midi, 0.8); presses++; }
        for (const n of s.notes) Input.emit('off', n.midi, 0);
      }
      return { presses, steps: window.__etude.steps().length, end: window.__etude.state().stepIdx };
    });
    console.log(id, JSON.stringify(res));
    await page.waitForTimeout(700);
    await page.evaluate(() => { const d = document.getElementById('doneSheet'); if (d) d.classList.add('hidden'); });
    await page.click('#backBtn');
  }
  console.log('errors', errors.slice(0, 20));
  await browser.close();
})();
