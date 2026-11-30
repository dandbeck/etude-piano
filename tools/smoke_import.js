const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF, OUT = process.env.OUT, IMP = process.env.IMP;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 860, height: 400 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  for (const f of ['moon.mid', 'moon.musicxml']) {
    await page.setInputFiles('#importFile', IMP + '/' + f);
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => window.__etude.state());
    console.log(f, JSON.stringify(st));
    await page.screenshot({ path: OUT + '/imp-' + f + '.png' });
    await page.click('#backBtn');
  }
  await page.screenshot({ path: OUT + '/lib2.png' });
  console.log('errors', errors.slice(0, 10));
  await browser.close();
})();
