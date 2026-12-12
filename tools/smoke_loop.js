// Scrubbing (drag / wheel on the score) and the practice loop in Wait and 100% modes. VF=path/to/vexflow.js node tools/smoke_loop.js
const { chromium } = require('playwright');
const VF = process.env.VF, OUT = process.env.OUT || '/tmp/shots';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 780, height: 360 }, deviceScaleFactor: 1 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + require('path').resolve(__dirname, '../dist/etude.html'));
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => window.__etude.openSong(window.__etude.builtIn.find(s => s.id.includes('fur-elise') && s.level === 'beginner')));
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => window.__etude.state());
  const box = await page.locator('#scoreWrap').boundingBox();
  const y = box.y + box.height / 2;
  console.log('start pos', (await st()).pos);
  await page.mouse.move(600, y); await page.mouse.down(); await page.mouse.move(450, y, { steps: 5 }); await page.mouse.move(300, y, { steps: 5 });
  console.log('mid-drag pos', (await st()).pos);
  await page.mouse.up(); await page.waitForTimeout(200);
  const afterDrag = await st(); console.log('after drag', afterDrag.pos, afterDrag.stepIdx);
  await page.mouse.move(300, y); await page.mouse.down(); await page.mouse.move(500, y, { steps: 5 }); await page.mouse.up();
  console.log('drag back', (await st()).pos);
  await page.mouse.wheel(0, 200); await page.waitForTimeout(400);
  console.log('wheel', (await st()).pos);
  // loop
  await page.click('#loopBtn'); await page.waitForTimeout(300);
  const lb = await page.locator('#loopBox').boundingBox(); console.log('loopbox', lb && Math.round(lb.width), await page.locator('.loop-lbl').textContent());
  await page.screenshot({ path: OUT + '/loop.png' });
  // drag end handle right by ~ a bar
  const hb = await page.locator('.loop-h.b').boundingBox();
  await page.mouse.move(hb.x + 22, hb.y + 22); await page.mouse.down(); await page.mouse.move(hb.x + 22 + 200, hb.y + 22, { steps: 8 }); await page.mouse.up();
  console.log('after handle', await page.locator('.loop-lbl').textContent(), JSON.stringify(await page.evaluate(() => localStorage.getItem('etude:loop:fur-elise-beginner'))));
  // wait mode: play through more steps than the loop has
  const res = await page.evaluate(async () => {
    const seen = [];
    for (let i = 0; i < 60; i++) {
      const s = window.__etude.steps()[window.__etude.state().stepIdx]; if (!s) break;
      for (const n of s.notes) Input.emit('on', n.midi, .8); for (const n of s.notes) Input.emit('off', n.midi, 0);
      { const st = window.__etude.state(); const s2 = window.__etude.steps()[st.stepIdx]; seen.push(s2 ? +s2.time.toFixed(2) : 'end'); }
    }
    return seen;
  });
  console.log('wait positions', res.join(' '));
  // tempo mode 100%
  await page.click('#modeSeg button[data-mode="1"]'); await page.waitForTimeout(200);
  await page.click('#playBtn');
  const tp = [];
  for (let i = 0; i < 24; i++) { await page.waitForTimeout(500); tp.push(+(await st()).pos.toFixed(2)); }
  console.log('tempo positions', tp.join(' '));
  await page.screenshot({ path: OUT + '/loop-tempo.png' });
  console.log('errors', errors);
  await browser.close();
})();
