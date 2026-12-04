// Wait mode chords: notes struck within the window pass; one-then-the-other does not.
const { chromium } = require('playwright');
const path = require('path');
const VF = process.env.VF, OUT = process.env.OUT || '/tmp';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 860, height: 400 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/vexflow@4.2.3/**', r => r.fulfill({ path: VF, contentType: 'application/javascript' }));
  await page.goto('file://' + path.resolve(__dirname, '../dist/etude.html'));
  await page.evaluate(() => window.__etude.openSong(window.__etude.builtIn.find(s => s.level === 'beginner')));
  await page.waitForTimeout(300);
  const sleep = ms => page.waitForTimeout(ms);
  const step = () => page.evaluate(() => { const st = window.__etude.state(); const s = window.__etude.steps()[st.stepIdx]; return { idx: st.stepIdx, midis: [...new Set(s.notes.map(n => n.midi))], stats: st.stats }; });
  const press = ms => page.evaluate(async ms => { const s = window.__etude.steps()[window.__etude.state().stepIdx]; for (const m of [...new Set(s.notes.map(n => n.midi))]) { Input.emit('on', m, 0.8); await new Promise(r => setTimeout(r, ms)); } }, ms);
  // advance to the first chord step
  let s = await step();
  while (s.midis.length < 2) { await press(0); s = await step(); }
  console.log('chord step', s.idx, s.midis);
  await page.screenshot({ path: OUT + '/chord.png' });
  await press(400); await sleep(300);
  let a = await step(); console.log('sequential 400ms -> idx', a.idx, 'wrong', a.stats.wrong, a.idx === s.idx ? 'OK (blocked)' : 'FAIL');
  await page.screenshot({ path: OUT + '/chord-fail.png' });
  await press(60); await sleep(50);
  let b = await step(); console.log('together 60ms -> idx', b.idx, b.idx > s.idx ? 'OK (passed)' : 'FAIL');
  // right hand only: a single-note step should not need chords
  console.log('errors', errors);
  await browser.close();
})();
