const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF, OUT = process.env.OUT;
(async () => {
  const browser = await chromium.launch();
  for (const [w, h, name] of [[780, 320, 'phone-land'], [390, 760, 'phone-port']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
    await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
    await page.screenshot({ path: `${OUT}/${name}-lib.png` });
    await page.evaluate(() => window.__etude.openSong(window.__etude.builtIn[1]));
    await page.waitForTimeout(3000);
    // jump to bar 5 by pressing through steps of bars 1-4
    await page.evaluate(async () => {
      for (let k = 0; k < 52; k++) {
        const _st = window.__etude.state(); const _s = window.__etude.steps()[_st.stepIdx]; const marks = _s ? _s.notes.map(n => ({ dataset: { m: n.midi } })) : [];
        for (const mk of marks) { const m = +mk.dataset.m; Input.emit('on', m, .8); Input.emit('off', m, 0); }
      }
      Input.emit('on', 30, .8); Input.emit('off', 30, 0); // wrong note, to show red
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${name}-bar5.png` });
    await page.close();
  }
  await browser.close();
})();
