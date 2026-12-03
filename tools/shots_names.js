// Screenshots of the note-name display (phone landscape): letters, a chord, solfège, the delayed "?" state.
const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF, OUT = process.env.OUT || '/tmp';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 780, height: 340 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  const open = (title, level) => page.evaluate(([t, l]) => window.__etude.openSong(window.__etude.builtIn.find(s => s.id.includes(t) && s.level === l)), [title, level]);
  const advance = k => page.evaluate(async k => {
    for (let i = 0; i < k; i++) {
      const s = window.__etude.steps()[window.__etude.state().stepIdx]; if (!s) break;
      for (const n of s.notes) Input.emit('on', n.midi, .8);
      for (const n of s.notes) Input.emit('off', n.midi, 0);
    }
  }, k);
  const text = () => page.evaluate(() => ({ box: document.getElementById('nameBox').innerText.replace(/\n/g, ' | '), keys: [...document.querySelectorAll('.kname')].map(e => e.textContent) }));
  await open('dminor', 'easy'); await page.waitForTimeout(800);
  console.log('start', JSON.stringify(await text()));
  await page.screenshot({ path: OUT + '/names-letters.png' });
  await advance(13); await page.waitForTimeout(300);
  console.log('bar2', JSON.stringify(await text()));
  await page.screenshot({ path: OUT + '/names-bar2.png' });
  await open('dminor', 'advanced'); await page.waitForTimeout(800); await advance(52); await page.waitForTimeout(300);
  console.log('adv', JSON.stringify(await text()));
  await page.screenshot({ path: OUT + '/names-advanced.png' });
  await page.click('#soundBtn');
  await page.selectOption('#optSolfege', '1');
  await page.selectOption('#optKeyLabels', 'all');
  await page.screenshot({ path: OUT + '/names-options.png' });
  await page.click('#closeSound'); await page.waitForTimeout(200);
  console.log('solfege', JSON.stringify(await text()));
  await page.screenshot({ path: OUT + '/names-solfege.png' });
  await page.click('#soundBtn'); await page.selectOption('#optNameDelay', '1000'); await page.selectOption('#optKeyLabels', 'c'); await page.click('#closeSound');
  await advance(1); await page.waitForTimeout(100);
  console.log('delay-before', JSON.stringify(await text()));
  await page.screenshot({ path: OUT + '/names-delay-hidden.png' });
  await page.waitForTimeout(1200);
  console.log('delay-after', JSON.stringify(await text()));
  await page.click('#namesBtn'); await page.waitForTimeout(100);
  console.log('off', JSON.stringify(await text()));
  console.log('errors', errors);
  await browser.close();
})();
