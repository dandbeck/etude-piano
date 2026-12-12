// Main app: library, player engine (wait / tempo modes), keyboard, hand hints.
(() => {
  const $ = id => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('etude:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('etude:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // ---------------- Library ----------------
  const builtIn = (window.SONGS || []).slice();
  let imported = store.get('imported', []);

  function groupSongs() {
    const groups = new Map();
    const add = (s, builtin) => {
      const base = s.id.replace(/-(easy|advanced|beginner|intermediate|original)$/, '');
      if (!groups.has(base)) groups.set(base, { base, title: s.title, composer: s.composer, levels: {}, builtin, private: !!s.private });
      groups.get(base).levels[s.level] = s;
    };
    builtIn.forEach(s => add(s, true));
    imported.forEach(s => add(s, false));
    return [...groups.values()];
  }

  function renderLibrary() {
    const list = $('libList');
    list.innerHTML = '';
    for (const g of groupSongs()) {
      const card = document.createElement('div');
      card.className = 'card';
      const h = document.createElement('h3'); h.textContent = g.title; card.appendChild(h);
      const by = document.createElement('div'); by.className = 'by'; by.textContent = g.composer || ''; card.appendChild(by);
      const row = document.createElement('div'); row.className = 'row';
      for (const lvl of ['beginner', 'intermediate', 'original', 'easy', 'advanced']) {
        const s = g.levels[lvl]; if (!s) continue;
        const b = document.createElement('button'); b.className = 'lvl';
        const bars = s.measures.length;
        b.innerHTML = `${Song.LEVEL_NAMES[lvl]}<small>${bars} bars · ${Math.round(s.bpm)} bpm</small>`;
        b.onclick = () => openSong(s);
        row.appendChild(b);
      }
      if (!g.builtin) {
        const del = document.createElement('button'); del.className = 'del'; del.textContent = 'Remove';
        del.onclick = () => { imported = imported.filter(s => !s.id.startsWith(g.base)); store.set('imported', imported); renderLibrary(); };
        row.appendChild(del);
      }
      card.appendChild(row);
      // free study links: video tutorials (many show the player's hands) and sheet music to read
      const q = encodeURIComponent(`${g.title} ${(g.composer || '').replace(/, transposed$/, '')}`.trim());
      const links = document.createElement('div'); links.className = 'links';
      const pd = g.builtin && !g.private;
      links.innerHTML = `<a href="https://www.youtube.com/results?search_query=${q}%20piano%20tutorial" target="_blank" rel="noopener">▶ Watch tutorials</a>` +
        (pd ? `<a href="https://imslp.org/index.php?search=${q}" target="_blank" rel="noopener">Free score (IMSLP)</a>` : '') +
        `<a href="https://musescore.com/sheetmusic?text=${q}%20piano" target="_blank" rel="noopener">Scores (MuseScore)</a>`;
      card.appendChild(links);
      list.appendChild(card);
    }
  }

  $('importBtn').onclick = () => $('importFile').click();
  $('importFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      let song;
      if (/\.mxl$/i.test(file.name)) throw new Error('Compressed .mxl is not supported yet. In MuseScore use File > Export > MusicXML and pick "uncompressed (.musicxml)".');
      if (/\.(xml|musicxml)$/i.test(file.name)) song = Song.fromMusicXml(await file.text(), name);
      else song = Song.fromMidi(await file.arrayBuffer(), name);
      song.id = song.id + '-original'; song.level = 'original';
      imported.push(Song.arrange(song, 'beginner'), Song.arrange(song, 'intermediate'), song);
      if (!store.set('imported', imported)) alertMsg('Imported, but this browser will not keep it after closing.');
      renderLibrary();
      openSong(imported[imported.length - 3]);
    } catch (err) {
      showToast(err.message || String(err), 4000, true);
    }
  };

  // ---------------- Private songs (encrypted in the build, unlocked with a password) ----------------
  // window.PRIVATE_SONGS = { salt, iv, iter, data } (base64; AES-GCM over gzip'd JSON, key = PBKDF2-SHA256(password)).
  // The derived key is kept on this device so the password is asked only once.
  const priv = window.PRIVATE_SONGS;
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  async function openPrivate(key) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(priv.iv) }, key, b64(priv.data));
    const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const songs = JSON.parse(text);
    songs.forEach(s => { s.private = true; builtIn.push(s); });
    $('unlockBtn').classList.add('hidden'); $('unlockBox').classList.add('hidden');
    renderLibrary();
    return songs.length;
  }
  async function keyFrom(pw) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(priv.salt), iterations: priv.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  if (priv && window.crypto && crypto.subtle) {
    $('unlockBtn').classList.remove('hidden');
    $('unlockBtn').onclick = () => { $('unlockBox').classList.toggle('hidden'); $('unlockPw').focus(); };
    const tryUnlock = async () => {
      try {
        const key = await keyFrom($('unlockPw').value);
        const n = await openPrivate(key);
        store.set('privKey', toB64(await crypto.subtle.exportKey('raw', key)));
        $('unlockPw').value = '';
        showToast(`Unlocked ${n / 2} songs`, 2500);
      } catch (err) { showToast('Wrong password', 2500, true); }
    };
    $('unlockGo').onclick = tryUnlock;
    $('unlockPw').onkeydown = e => { if (e.key === 'Enter') tryUnlock(); };
    const saved = store.get('privKey', null);
    if (saved) crypto.subtle.importKey('raw', b64(saved), 'AES-GCM', true, ['decrypt']).then(openPrivate).catch(() => store.set('privKey', null));
  }

  // ---------------- Connection UI ----------------
  let bleKeepAwake = false;
  function updateConn(devs, reconnecting) {
    const on = devs.length > 0;
    for (const d of [$('libDot'), $('barDot')]) d.classList.toggle('on', on);
    $('libConn').textContent = on ? devs.map(d => d.name).join(', ') : reconnecting ? `Reconnecting to ${reconnecting}…` : 'No piano connected';
    // A Bluetooth piano drops whenever the screen goes off, so keep it on in the library too while one is linked.
    bleKeepAwake = devs.some(d => d.kind === 'ble') || !!reconnecting;
    queueMicrotask(() => { // first call comes before the player state below is set up
      if (reconnecting && !on && song) showToast(`Piano disconnected, reconnecting to ${reconnecting}…`, 3000, true);
      keepAwake(!!song || bleKeepAwake);
    });
    $('connBtn').title = on ? 'Connected: ' + devs.map(d => d.name).join(', ') : 'Connect piano';
    const ul = $('devList'); ul.innerHTML = '';
    for (const d of devs) { const li = document.createElement('li'); li.textContent = '● ' + d.name + (d.kind === 'ble' ? ' (Bluetooth)' : ''); ul.appendChild(li); }
  }
  Input.onStatus(updateConn);
  Input.autoconnect();
  const openConnect = () => { $('connErr').classList.add('hidden'); $('connectSheet').classList.remove('hidden'); };
  $('libConnect').onclick = openConnect;
  $('connBtn').onclick = openConnect;
  $('closeConnect').onclick = () => $('connectSheet').classList.add('hidden');
  const blockedHint = err => {
    const m = (err && err.message) || String(err);
    if (/SecurityError|NotAllowedError/.test(err && err.name) || /policy|disabled|sandbox|not allowed/i.test(m))
      return 'This page is not allowed to use Bluetooth or MIDI here (previews embedded in another site block it). Open the app from its own address in Chrome. Details: ' + m;
    return m;
  };
  const connErr = msg => { const el = $('connErr'); el.textContent = msg; el.classList.remove('hidden'); };
  $('bleBtn').onclick = async () => {
    Synth.ensure();
    try { const n = await Input.connectBle(); showToast('Connected to ' + (n || 'Bluetooth MIDI')); $('connectSheet').classList.add('hidden'); }
    catch (err) {
      if (err && err.name === 'NotFoundError' && !/globally disabled|not allowed|permissions policy/i.test(err.message || '')) return;
      connErr(blockedHint(err));
    }
  };
  $('webMidiBtn').onclick = async () => {
    Synth.ensure();
    try {
      const n = await Input.connectWebMidi();
      if (n) { showToast('MIDI connected'); $('connectSheet').classList.add('hidden'); }
      else connErr('No MIDI devices found. Plug the USB cable in (or pair the adapter) and try again.');
    } catch (err) { connErr(blockedHint(err)); }
  };

  // ---------------- Player state ----------------
  const opts = store.get('opts', { accomp: true, guide: false, echo: false, metro: false, labels: true, mode: 'wait', hands: 'B' });
  // note names: opts.names on/off, shown after opts.nameDelay ms (0 = right away), letters or solfège,
  // and which other keys carry a faint name (keyLabels: 'c' | 'all' | 'none'; older 'labels' flag migrates)
  if (opts.names == null) opts.names = true;
  if (opts.nameDelay == null) opts.nameDelay = 0;
  if (opts.solfege == null) opts.solfege = false;
  if (opts.keyLabels == null) opts.keyLabels = opts.labels === false ? 'none' : 'c';
  // "Play my part too" is on by default, so Play in a tempo mode with Both hands sounds the whole song
  // (with it off, Both meant every note was yours and nothing sounded). One-time switch for saved settings.
  if (!opts.guideV) { opts.guide = true; opts.guideV = 2; }
  if (opts.chordWin == null) opts.chordWin = 150; // ms allowed between the first and last note of a chord (0 = one at a time is fine)
  let scoreOff = 0; // px of room left of the score for the note-name readout
  let song = null, layout = null, stepsArr = [], keyEls = new Map(), kbRange = [48, 72];
  let mode = opts.mode, hands = opts.hands;
  let playing = false, pos = 0; // pos in quarters
  let stepIdx = 0, satisfied = new Set();
  let lastFrame = 0, raf = 0;
  let stats = { hit: 0, wrong: 0, missed: 0 };
  const held = new Set();
  const voices = new Map(); // sounding notes for keys held down
  let tempoNotes = [], tempoIdx = 0, autoIdx = 0, metroBeat = 0;
  // practice loop: whole bars a..b (indexes into song.measures), kept per song on this device
  let loop = null, loopCount = 0;
  const loopT = () => loop ? { t0: song.measures[loop.a].start, t1: song.measures[loop.b].start + song.measures[loop.b].len } : null;

  function saveOpts() { Object.assign(opts, { mode, hands }); store.set('opts', opts); }

  // ---------------- Keep the screen on ----------------
  // While a song is open, hold a screen wake lock so the phone doesn't dim mid-practice
  // (you play on the piano, not the screen, so the OS sees no activity). The browser drops
  // the lock whenever the page is hidden, so take it again when it comes back.
  let wakeLock = null, wantWake = false;
  async function grabWake() {
    if (!wantWake || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
      if (!wantWake) releaseWake();
    } catch (e) { wakeLock = null; }
  }
  function releaseWake() { const l = wakeLock; wakeLock = null; if (l) l.release().catch(() => {}); }
  function keepAwake(on) { wantWake = on; if (on) grabWake(); else releaseWake(); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') grabWake(); });
  // some browsers only grant it after a tap: retry on the next tap if it isn't held yet
  document.addEventListener('pointerdown', () => { if (wantWake && !wakeLock) grabWake(); }, true);

  function openSong(s) {
    song = Song.prepare(JSON.parse(JSON.stringify(s)));
    $('library').classList.add('hidden');
    $('player').classList.remove('hidden');
    $('songTitle').textContent = `${song.title} · ${Song.LEVEL_NAMES[song.level] || song.level}`;
    setSeg('modeSeg', 'mode', mode); setSeg('handSeg', 'hands', hands);
    loop = store.get('loop:' + song.id, null);
    if (loop && !(loop.a >= 0 && loop.b < song.measures.length && loop.a <= loop.b)) loop = null;
    layoutAll();
    reset(loop ? loopT().t0 : null);
    keepAwake(true);
    if (!Input.devices().length) showToast('Tap the dot (top right) to connect your piano', 3500);
  }

  function layoutAll() {
    if (!song) return;
    buildKeyboard();
    const wrap = $('scoreWrap');
    const h = wrap.clientHeight || 220;
    Score.heightFor(song);
    layout = Score.render($('score'), song, h - 4); // fits the score to the available height
    // with note names on, start the music to the right of the name readout so it never hides the clef or key
    scoreOff = 0; // note names are written above the keys now, so the score needs no room for them
    layout.svg.style.marginLeft = scoreOff + 'px';
    $('score').style.width = layout.width + scoreOff + 'px';
    let cur = document.getElementById('cursor');
    if (!cur) { cur = document.createElement('div'); cur.id = 'cursor'; }
    $('score').appendChild(cur);
    drawLoop();
    setupHands();
    refreshVisuals(true);
    paintScoreStates();
  }

  // ---------------- Keyboard ----------------
  function buildKeyboard() {
    const kb = $('keyboard');
    kb.innerHTML = ''; keyEls.clear();
    let [lo, hi] = song ? song.range : [48, 72];
    lo = Math.min(lo, 60) - 2; hi = Math.max(hi, 60) + 2;
    while (Song.isBlack(lo)) lo--; while (Song.isBlack(hi)) hi++;
    // at least 2 octaves
    while (hi - lo < 24) { lo -= 1; hi += 1; while (Song.isBlack(lo)) lo--; while (Song.isBlack(hi)) hi++; }
    kbRange = [lo, hi];
    const whites = []; for (let m = lo; m <= hi; m++) if (!Song.isBlack(m)) whites.push(m);
    const ww = 100 / whites.length;
    let wi = 0;
    for (let m = lo; m <= hi; m++) {
      const el = document.createElement('div');
      el.dataset.m = m;
      if (!Song.isBlack(m)) {
        el.className = 'key w';
        el.style.left = (wi * ww) + '%'; el.style.width = ww + '%';
        if (opts.keyLabels === 'all' || (opts.keyLabels === 'c' && m % 12 === 0)) {
          const l = document.createElement('span'); l.className = 'lab' + (m % 12 ? ' all' : '');
          l.innerHTML = m % 12 ? letterName(m) : nameHtml(keyName(m)); el.appendChild(l);
        }
        el._cx = (wi + 0.5) * ww;
        wi++;
      } else {
        el.className = 'key b';
        const bw = ww * 0.62;
        el.style.left = (wi * ww - bw / 2) + '%'; el.style.width = bw + '%';
        el._cx = wi * ww;
      }
      kb.appendChild(el); keyEls.set(m, el);
    }
    // touch / mouse
    const active = new Map();
    const keyAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.dataset && el.dataset.m ? +el.dataset.m : null; };
    kb.onpointerdown = e => { Synth.ensure(); const m = keyAt(e.clientX, e.clientY); if (m == null) return; kb.setPointerCapture(e.pointerId); active.set(e.pointerId, m); Input.emit('on', m, 0.7, 'local'); };
    kb.onpointermove = e => {
      if (!active.has(e.pointerId)) return;
      const m = keyAt(e.clientX, e.clientY); const prev = active.get(e.pointerId);
      if (m != null && m !== prev) { Input.emit('off', prev, 0); Input.emit('on', m, 0.7, 'local'); active.set(e.pointerId, m); }
    };
    const up = e => { if (!active.has(e.pointerId)) return; Input.emit('off', active.get(e.pointerId), 0); active.delete(e.pointerId); };
    kb.onpointerup = up; kb.onpointercancel = up;
  }

  function flashKey(m, cls, ms = 380) {
    const el = keyEls.get(m); if (!el) return;
    el.classList.remove('hit', 'miss'); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove(cls), ms);
  }
  function autoKey() { /* key colour comes from paintSounding() */ }
  // Orange = a note of the song is sounding at the cursor: lit from its start for exactly its length,
  // so you can see how long to hold it. In wait mode the notes to play now are lit too.
  let soundingKeys = new Set();
  // the step to play next in tempo modes: the first one that has not started yet (or only just started)
  function nextStepIndex() {
    let i = stepIdx;
    while (i < stepsArr.length && stepsArr[i].time < pos - 0.02) i++;
    return i;
  }
  // Key colours from the song:
  //  bright orange ("next") = the note(s) to play next, both hands together, in time order;
  //  pale orange ("hold")   = notes already started that are still sounding: keep holding them.
  function paintSounding() {
    const next = new Set(), hold = new Set();
    if (song) {
      const ns = mode === 'wait' ? stepsArr[stepIdx] : stepsArr[nextStepIndex()];
      if (ns) for (const n of ns.notes) if (!(mode === 'wait' && satisfied.has(n.i))) next.add(n.midi);
      for (const n of song.notes) {
        if (n.time > pos + 1e-3) break;
        if (pos < n.time + n.dur - 1e-3 && !next.has(n.midi)) hold.add(n.midi);
      }
      if (mode === 'wait') { const s = stepsArr[stepIdx]; if (s) for (const n of s.notes) if (satisfied.has(n.i)) hold.add(n.midi); }
      if (mode !== 'wait' && pos < countInUntil) hold.clear();
    }
    for (const el of keyEls.values()) {
      const m = +el.dataset.m;
      el.classList.toggle('next', next.has(m));
      el.classList.toggle('hold', hold.has(m) && !next.has(m));
    }
  }

  // ---------------- Hands ----------------
  // ---------------- Note names ----------------
  const LETTER = { c: 'C', d: 'D', e: 'E', f: 'F', g: 'G', a: 'A', b: 'B' };
  const SOLFEGE = { c: 'Do', d: 'Re', e: 'Mi', f: 'Fa', g: 'Sol', a: 'La', b: 'Si' };
  const ACC = { '': '', n: '', '#': '♯', '##': '𝄪', b: '♭', bb: '𝄫' };
  // { name, oct } from the spelling in the score ("c#/4"), so a D-minor B-flat reads B♭, not A♯.
  // Octaves: C4 is middle C. Solfège uses the Spanish / French count, where middle C is Do3.
  function keyName(m, spelled) {
    let letter, acc, oct;
    const k = spelled && /^([a-g])(#{1,2}|b{1,2}|n)?\/(-?\d+)/i.exec(spelled);
    if (k) { letter = k[1].toLowerCase(); acc = (k[2] || '').toLowerCase(); oct = +k[3]; }
    else { const nm = NAMES[m % 12]; letter = nm[0].toLowerCase(); acc = nm[1] || ''; oct = Math.floor(m / 12) - 1; }
    return { name: (opts.solfege ? SOLFEGE : LETTER)[letter] + ACC[acc], oct: opts.solfege ? oct - 1 : oct };
  }
  const letterName = m => keyName(m).name;
  const nameHtml = (k, withOct = true) => k.name + (withOct ? `<sub>${k.oct}</sub>` : '');
  const noteKeyName = n => keyName(n.midi, n.n && n.n.k);
  // hide the names until nameDelay has passed on the current target, so you can try to name it first
  let nameTarget = '', nameSince = 0, nameTimer = 0;
  function namesVisible(targetId) {
    if (!opts.names) return false;
    if (targetId !== nameTarget) {
      nameTarget = targetId; nameSince = performance.now(); clearTimeout(nameTimer);
      if (opts.nameDelay > 0) nameTimer = setTimeout(() => { if (song) drawMarkers(); }, opts.nameDelay + 20);
    }
    return opts.nameDelay <= 0 || performance.now() - nameSince >= opts.nameDelay;
  }
  function setNamesBtn() {
    const b = $('namesBtn'); if (!b) return;
    b.classList.toggle('on', !!opts.names); b.setAttribute('aria-pressed', String(!!opts.names));
    b.textContent = opts.solfege ? 'Do Re' : 'C D E';
  }

  // ---------------- Hint markers on keys ----------------
  function upcomingNotes() {
    // returns [{note, soon:boolean}] for the current target and the next one
    const res = [];
    if (mode === 'wait') {
      const cur = stepsArr[stepIdx]; if (cur) cur.notes.forEach(n => { if (!satisfied.has(n.i)) res.push({ n, soon: false }); });
      const nx = stepsArr[stepIdx + 1]; if (nx) nx.notes.forEach(n => res.push({ n, soon: true }));
    } else {
      // one "next" group across both hands (notes that start together), then the group after it
      const i = nextStepIndex();
      if (stepsArr[i]) stepsArr[i].notes.forEach(n => res.push({ n, soon: false }));
      if (stepsArr[i + 1]) stepsArr[i + 1].notes.forEach(n => res.push({ n, soon: true }));
    }
    return res;
  }
  let hands3 = null, handsRaf = 0, handsLast = 0;
  function setupHands() {
    const wrap = $('kbWrap');
    if (hands3) hands3.svg.remove();
    let whites = 0; for (let m = kbRange[0]; m <= kbRange[1]; m++) if (!Song.isBlack(m)) whites++;
    const W = () => $('keyboard').getBoundingClientRect().width;
    hands3 = Hands.create(wrap, {
      cx: m => { const mm = Math.max(kbRange[0], Math.min(kbRange[1], m)); const el = keyEls.get(mm); return el ? el._cx * W() / 100 : 0; },
      black: m => Song.isBlack(m),
      whiteWidth: () => W() / whites,
      keys: () => { const kr = $('keyboard').getBoundingClientRect(), wr = wrap.getBoundingClientRect(); return { top: kr.top - wr.top, bottom: kr.bottom - wr.top, blackBottom: kr.top - wr.top + kr.height * 0.62 }; },
    });
    hands3.resize();
    cancelAnimationFrame(handsRaf);
    const loop = t => {
      const dt = Math.min(0.1, (t - (handsLast || t)) / 1000); handsLast = t;
      if (song && !$('player').classList.contains('hidden')) hands3.frame(dt);
      handsRaf = requestAnimationFrame(loop);
    };
    handsRaf = requestAnimationFrame(loop);
  }
  // the next chord (same start time) for one hand at or after the cursor
  function nextGroup(h) {
    const out = []; let t = null;
    for (const n of song.notes) {
      if (n.hand !== h || n.time < pos - 1e-3 || n._hit || (mode === 'wait' && satisfied.has(n.i))) continue;
      if (t == null) t = n.time; else if (n.time > t + 1e-4) break;
      if (n.finger) out.push({ f: n.finger, midi: n.midi, active: false });
    }
    return out;
  }
  function pulseFinger(n) { if (hands3 && n && n.finger) hands3.pulse(n.hand, n.finger); }

  // wait mode: the keys of the notes to play now stay orange until you play them
  function drawMarkers() {
    paintSounding();
    const kb = $('keyboard');
    kb.querySelectorAll('.mark,.chordbar').forEach(m => m.remove());
    const anchors = { L: [], R: [] }, soonA = { L: [], R: [] };
    const seen = new Set();
    const up = upcomingNotes();
    const cur = up.filter(u => !u.soon).map(u => u.n);
    const tIdx = mode === 'wait' ? stepIdx : nextStepIndex();
    const show = cur.length > 0 && namesVisible(mode + ':' + hands + ':' + tIdx);
    // names of the notes to play now, written above their keys ("?" first with "Let me name it first")
    const strip = $('nameStrip'); strip.innerHTML = '';
    if (opts.names && cur.length) {
      const named = new Set();
      for (const n of cur) {
        const el = keyEls.get(n.midi); if (!el || named.has(n.midi)) continue; named.add(n.midi);
        const t = document.createElement('div');
        t.className = 'kname ' + n.hand + (show ? '' : ' q');
        t.textContent = show ? noteKeyName(n).name : '?';
        t.style.left = el._cx + '%';
        strip.appendChild(t);
      }
    }
    for (const { n, soon } of up) {
      if (n.finger) (soon ? soonA : anchors)[n.hand].push({ f: n.finger, midi: n.midi, active: !soon });
      const key = n.midi + (soon ? 's' : '');
      if (seen.has(n.midi)) continue; seen.add(n.midi);
      const el = keyEls.get(n.midi); if (!el) continue;
      if (!soon && n.finger && hands3) continue; // the hand's fingertip shows it
      const mk = document.createElement('div');
      mk.className = 'mark ' + n.hand + (soon ? ' soon' : '');
      mk.textContent = n.finger || ''; mk.dataset.m = n.midi;
      mk.style.left = el._cx + '%';
      mk.style.top = Song.isBlack(n.midi) ? 'calc(62% - 26px)' : 'calc(100% - 28px)';
      kb.appendChild(mk);
    }
    const cs = mode === 'wait' && stepsArr[stepIdx];
    if (isChordStep(cs)) {
      const xs = stepPitches(cs).map(p => keyEls.get(p)).filter(Boolean).map(el => el._cx);
      if (xs.length > 1) {
        const lo = Math.min(...xs), hi = Math.max(...xs);
        const bar = document.createElement('div');
        bar.className = 'chordbar';
        bar.style.left = lo + '%'; bar.style.width = (hi - lo) + '%';
        bar.innerHTML = `<span>together ×${xs.length}</span>`;
        kb.appendChild(bar);
      }
    }
    if (hands3) for (const h of ['L', 'R']) {
      // position on the notes to play now; otherwise move ahead to the next ones
      let a = anchors[h];
      if (!a.length) a = nextGroup(h); // hand is free: move it to its next notes, wherever they are
      hands3.setTargets(h, a, hands !== 'B' && hands !== h);
    }
  }

  // ---------------- Score visuals ----------------
  function paintScoreStates() {
    if (!layout) return;
    for (const [id, el] of layout.elByEvent) {
      const ev = song.events[id];
      el.classList.remove('vn-hit', 'vn-miss', 'vn-cur', 'vn-dim');
      if (ev._state) el.classList.add('vn-' + ev._state);
      if (hands !== 'B' && ev.hand !== hands && !ev.rest) el.classList.add('vn-dim');
    }
  }
  function markEvent(ev, state) {
    if (ev._state === 'miss' && state === 'hit') return;
    ev._state = state;
    const el = layout && layout.elByEvent.get(ev.id);
    if (el) { el.classList.remove('vn-hit', 'vn-miss', 'vn-cur'); el.classList.add('vn-' + state); }
  }
  function refreshVisuals(jump) {
    if (!layout) return;
    const x = layout.xAt(pos) + scoreOff;
    const cur = $('cursor'); cur.style.left = x + 'px';
    const wrap = $('scoreWrap');
    const target = Math.max(0, x - wrap.clientWidth * 0.3);
    if (jump || Math.abs(wrap.scrollLeft - target) > wrap.clientWidth * 0.6) wrap.scrollLeft = target;
    else if (playing || mode === 'wait') wrap.scrollLeft += (target - wrap.scrollLeft) * 0.25;
    drawMarkers();
    updateStat();
  }
  function updateStat() {
    const total = stats.hit + stats.wrong + stats.missed;
    const acc = total ? Math.round(100 * stats.hit / total) : 100;
    const ms = song ? song.measures.find(m => pos >= m.start - 1e-6 && pos < m.start + m.len) : null;
    $('stat').innerHTML = `Bar <b>${ms ? ms.num : '–'}</b> · <b>${stats.hit}</b> right · <b>${stats.wrong + stats.missed}</b> wrong/missed · <b>${acc}%</b>`;
  }

  // ---------------- Engine ----------------
  function reset(toPos = null) {
    stop();
    stepsArr = Song.steps(song, hands);
    if (toPos == null) { pos = stepsArr.length ? Math.min(0, stepsArr[0].time) : 0; stats = { hit: 0, wrong: 0, missed: 0 }; song.events.forEach(e => delete e._state); }
    else pos = toPos;
    stepIdx = stepsArr.findIndex(s => s.time >= pos - 1e-6); if (stepIdx < 0) stepIdx = stepsArr.length;
    if (mode === 'wait' && stepsArr[stepIdx]) pos = stepsArr[stepIdx].time;
    satisfied = new Set();
    clearTimeout(chordTimer); chordT.clear(); chordFailed = false;
    paintScoreStates();
    refreshVisuals(true);
  }

  function bpmNow() { return song.bpm * (mode === 'wait' ? 1 : +mode); }

  function start() {
    if (!song) return;
    Synth.ensure();
    if (loop) { const { t0, t1 } = loopT(); if (pos < t0 - 1e-6 || pos >= t1 - 1e-6) reset(t0); loopCount = 0; }
    if (mode !== 'wait') {
      if (pos >= song.total - 1e-6) reset();
      // count-in of one bar, then run
      const beatQ = 4 / song.time[1];
      // count-in: at least two clicks and about 2.5 seconds
      const clickQ = beatQ > 1 ? 1 : beatQ;
      const leadQ = clickQ * Math.max(2, Math.ceil(2.5 / (clickQ * secPerQ())));
      countClickQ = clickQ;
      tempoNotes = song.notes;
      tempoIdx = tempoNotes.findIndex(n => n.time >= pos - 1e-6); if (tempoIdx < 0) tempoIdx = tempoNotes.length;
      autoIdx = tempoIdx;
      stepIdx = stepsArr.findIndex(s => s.time >= pos - 1e-6); if (stepIdx < 0) stepIdx = stepsArr.length;
      const startPos = pos;
      const first = song.notes.length ? song.notes[0].time : 0;
      if (startPos <= first + 1e-6) {
        // start of the song: the score scrolls in through the count-in
        pos = startPos - leadQ;
        metroBeat = Math.floor(pos / beatQ); countBeat = Math.round(pos / clickQ);
        countInUntil = startPos; holdQ = 0;
      } else {
        // mid-song: the score stays put for 4 clicks while you place your hands, then carries on
        holdQ = 4 * clickQ; holdClicks = 0;
        metroBeat = Math.floor(pos / beatQ - 1e-6); countBeat = 0;
        countInUntil = startPos;
        holdTick();
      }
    }
    playing = true; setPlayIcon();
    lastFrame = performance.now();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    if (mode === 'wait') playAutoAtStep();
  }
  let countInUntil = -1e9, countClickQ = 1, countBeat = 0;
  let holdQ = 0, holdClicks = 0; // mid-song count-in: quarters left with the score held still, clicks given
  function holdTick() {
    // click (and show the count) on each beat of a held count-in; the last click is accented
    const left = Math.ceil(holdQ / countClickQ - 1e-6);
    while (holdClicks < 4 && holdClicks <= 4 - left) {
      holdClicks++;
      Synth.click(holdClicks === 4);
      showToast(String(5 - holdClicks), Math.max(300, countClickQ * secPerQ() * 1000 - 50));
    }
  }
  function stop() {
    holdQ = 0;
    playing = false; setPlayIcon(); cancelAnimationFrame(raf);
    if (mode !== 'wait' && pos < countInUntil) pos = countInUntil;
  }
  function setPlayIcon() {
    $('playBtn').innerHTML = playing ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  }

  const secPerQ = () => 60 / bpmNow();
  function tick(now) {
    if (!playing) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
    if (mode === 'wait') {
      // glide cursor towards current step
      const target = stepsArr[stepIdx] ? stepsArr[stepIdx].time : song.total;
      pos += (target - pos) * Math.min(1, dt * 12);
      if (Math.abs(target - pos) < 1e-3) pos = target;
    } else if (holdQ > 0) {
      // held count-in: the clock runs, the score doesn't
      holdQ -= dt / secPerQ();
      if (holdQ > 1e-6) holdTick();
      else { pos += -holdQ; holdQ = 0; }
    } else {
      const prev = pos;
      pos += dt / secPerQ();
      // metronome / count-in clicks
      const beatQ = 4 / song.time[1];
      while (countBeat * countClickQ < countInUntil - 1e-6 && countBeat * countClickQ <= pos) {
        Synth.click(countBeat * countClickQ >= countInUntil - countClickQ - 1e-6); countBeat++;
      }
      while ((metroBeat + 1) * beatQ <= pos) {
        metroBeat++;
        if (opts.metro && metroBeat * beatQ >= countInUntil - 1e-6) Synth.click(((metroBeat % song.time[0]) + song.time[0]) % song.time[0] === 0);
      }
      // auto-play accompaniment / guide
      while (autoIdx < tempoNotes.length && tempoNotes[autoIdx].time <= pos) {
        const n = tempoNotes[autoIdx++];
        const mine = hands === 'B' || n.hand === hands;
        const durS = n.dur * secPerQ();
        if ((!mine && opts.accomp) || (mine && opts.guide)) { Synth.note(n.midi, durS, mine ? 0.45 : 0.6); }
        autoKey(n.midi, Math.max(120, durS * 1000)); // every note lights its key for as long as it lasts
        if (!mine) { markEvent(n.ev, 'hit'); pulseFinger(n); }
        else if (opts.guide) pulseFinger(n);
      }
      if (loop && pos >= loopT().t1 && pos >= countInUntil) {
        for (; stepIdx < stepsArr.length && stepsArr[stepIdx].time < loopT().t1 - 1e-6; stepIdx++)
          for (const n of stepsArr[stepIdx].notes) if (!n._hit) { stats.missed++; markEvent(n.ev, 'miss'); }
        loopBack();
      }
      // missed notes: steps whose window passed
      const win = Math.max(0.35, 0.3 / secPerQ()); // quarters
      while (stepIdx < stepsArr.length && stepsArr[stepIdx].time < pos - win) {
        for (const n of stepsArr[stepIdx].notes) if (!n._hit) { stats.missed++; markEvent(n.ev, 'miss'); }
        stepIdx++;
      }
      if (pos >= song.total) { pos = song.total; finish(); return; }
      void prev;
    }
    refreshVisuals(false);
    raf = requestAnimationFrame(tick);
  }

  function playAutoAtStep() {
    // In wait mode, sound the other hand's notes that sit at the current step time.
    const s = stepsArr[stepIdx]; if (!s) return;
    if (hands === 'B') return;
    for (const n of song.notes) {
      if (Math.abs(n.time - s.time) > 1e-4 || n.hand === hands) continue;
      if (opts.accomp) Synth.note(n.midi, n.dur * 60 / song.bpm, 0.55);
      autoKey(n.midi, n.dur * 60000 / song.bpm); markEvent(n.ev, 'hit'); pulseFinger(n);
    }
  }
  function autoBetween(t0, t1) {
    // wait mode: play other-hand notes strictly between steps (e.g. LH moves while RH holds)
    if (hands === 'B') return;
    for (const n of song.notes) {
      if (n.hand === hands || n.time <= t0 + 1e-4 || n.time >= t1 - 1e-4) continue;
      const delay = (n.time - t0) * 60 / song.bpm;
      setTimeout(() => { if (opts.accomp) Synth.note(n.midi, n.dur * 60 / song.bpm, 0.55); autoKey(n.midi, n.dur * 60000 / song.bpm); markEvent(n.ev, 'hit'); pulseFinger(n); }, delay * 1000);
    }
  }

  function finish() {
    playing = false; setPlayIcon(); cancelAnimationFrame(raf);
    refreshVisuals(false);
    const total = stats.hit + stats.wrong + stats.missed;
    const acc = total ? Math.round(100 * stats.hit / total) : 100;
    $('doneText').textContent = `${stats.hit} notes right, ${stats.wrong} wrong, ${stats.missed} missed. Accuracy ${acc}%.`;
    $('doneSheet').classList.remove('hidden');
  }

  // ---------------- Input handling ----------------
  Input.on((type, m, vel, src) => {
    const el = keyEls.get(m);
    if (type === 'off') { held.delete(m); if (el) el.classList.remove('pressed', 'miss', 'hit'); const v = voices.get(m); if (v) { v.stop(); voices.delete(m); } return; }
    held.add(m);
    if (el) el.classList.add('pressed');
    if (src === 'local' || opts.echo) { // on-screen / computer keys always sound; a real piano sounds by itself
      const old = voices.get(m); if (old) old.stop();
      const v = Synth.noteOn(m, Math.max(0.35, vel)); if (v) voices.set(m, v);
    } // on-screen / computer keys always sound; a real piano sounds by itself
    if (!song || $('player').classList.contains('hidden')) return;
    if (mode === 'wait') onWaitPress(m);
    else onTempoPress(m);
    updateStat();
  });

  // Chords in wait mode: every note of the step must be struck together, i.e. all note-ons within
  // opts.chordWin ms of each other. Holding one key and adding the other later does not count.
  let chordT = new Map(), chordTimer = 0, chordFailed = false;
  const stepPitches = s => [...new Set(s.notes.map(n => n.midi))];
  const isChordStep = s => !!s && opts.chordWin > 0 && stepPitches(s).length > 1;
  function onWaitPress(m) {
    if (!playing) { start(); }
    const s = stepsArr[stepIdx];
    if (!s) return;
    if (isChordStep(s) && s.notes.some(n => n.midi === m)) return onChordPress(s, m);
    const match = s.notes.filter(n => n.midi === m && !satisfied.has(n.i));
    if (match.length) {
      match.forEach(n => { satisfied.add(n.i); markEvent(n.ev, 'hit'); pulseFinger(n); });
      stats.hit++;
      flashKey(m, 'hit', 60000);
      if (s.notes.every(n => satisfied.has(n.i))) advanceWait();
      else drawMarkers();
    } else if (s.notes.some(n => n.midi === m)) {
      flashKey(m, 'hit', 60000); // repeated press of a satisfied note
    } else {
      stats.wrong++;
      flashKey(m, 'miss', 60000);
      s.notes.forEach(n => { if (!satisfied.has(n.i) && n.ev._state !== 'hit') markEvent(n.ev, 'miss'); });
    }
  }
  function onChordPress(s, m) {
    const now = performance.now(), win = opts.chordWin;
    for (const [k, t] of chordT) if (now - t > win) chordT.delete(k);
    chordT.set(m, now);
    flashKey(m, 'hit', 60000);
    const need = stepPitches(s);
    if (need.every(p => chordT.has(p))) {
      clearTimeout(chordTimer); chordT.clear();
      for (const n of s.notes) { satisfied.add(n.i); markEvent(n.ev, 'hit'); pulseFinger(n); }
      stats.hit += need.length;
      advanceWait();
      return;
    }
    // not complete yet: if the rest do not arrive within the window, the attempt fails
    if (chordT.size === 1) {
      clearTimeout(chordTimer);
      const idx = stepIdx;
      chordTimer = setTimeout(() => {
        if (stepIdx !== idx || !chordT.size) return;
        chordT.clear();
        if (!chordFailed) { chordFailed = true; stats.wrong++; updateStat(); }
        showToast(need.length === 2 ? "Play both notes together" : `Play all ${need.length} notes together`, 1800);
        const el = $('keyboard').querySelector('.chordbar'); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
      }, win + 15);
    }
  }
  function advanceWait() {
    const t0 = stepsArr[stepIdx].time;
    stepIdx++; satisfied = new Set();
    clearTimeout(chordTimer); chordT.clear(); chordFailed = false;
    const t1 = stepsArr[stepIdx] ? stepsArr[stepIdx].time : song.total;
    if (loop && t1 >= loopT().t1 - 1e-6) { autoBetween(t0, loopT().t1); loopBack(); return; }
    autoBetween(t0, t1);
    if (stepIdx >= stepsArr.length) { pos = song.total; setTimeout(finish, 300); return; }
    playAutoAtStep();
    drawMarkers();
  }
  function onTempoPress(m) {
    if (!playing) return flashKey(m, stepsArr.some(s => Math.abs(s.time - pos) < 0.5 && s.notes.some(n => n.midi === m)) ? 'hit' : 'miss');
    const win = Math.max(0.35, 0.3 / secPerQ());
    let best = null, bd = 1e9;
    for (let i = Math.max(0, stepIdx - 2); i < stepsArr.length && stepsArr[i].time <= pos + win; i++) {
      for (const n of stepsArr[i].notes) {
        if (n._hit || n.midi !== m) continue;
        const d = Math.abs(n.time - pos); if (d <= win && d < bd) { bd = d; best = n; }
      }
    }
    if (best) { pulseFinger(best); best._hit = true; stats.hit++; markEvent(best.ev, 'hit'); flashKey(m, 'hit', 60000); }
    else { stats.wrong++; flashKey(m, 'miss', 60000); }
  }

  // ---------------- Controls ----------------
  function setSeg(id, attr, val) { $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset[attr] === String(val))); }
  $('modeSeg').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    mode = b.dataset.mode; setSeg('modeSeg', 'mode', mode); saveOpts();
    song.notes.forEach(n => delete n._hit);
    reset(currentBarStart());
    showToast(mode === 'wait' ? 'Wait mode: play the marked keys and the music waits for you' : `${mode === '1' ? 'Original tempo' : 'Half speed'}: press play, 4-beat count-in`);
  };
  $('handSeg').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    hands = b.dataset.hands; setSeg('handSeg', 'hands', hands); saveOpts();
    reset(currentBarStart());
  };
  function currentBarStart() {
    if (!song) return 0;
    const ms = song.measures.find(m => pos >= m.start - 1e-6 && pos < m.start + m.len - 1e-6);
    return ms ? ms.start : 0;
  }
  let waitHintShown = false;
  $('playBtn').onclick = () => {
    if (playing) return stop();
    start();
    if (mode === 'wait' && !waitHintShown) { // once per session: Play in Wait mode makes no sound until you play
      waitHintShown = true;
      showToast('Wait mode waits for you to play the lit keys. To hear the song play, pick 100% or 50%', 3500);
    }
  };
  $('restartBtn').onclick = () => { song.notes.forEach(n => delete n._hit); reset(loop ? loopT().t0 : null); };
  $('backBtn').onclick = () => { stop(); keepAwake(bleKeepAwake); $('player').classList.add('hidden'); $('library').classList.remove('hidden'); song = null; };
  // ---------------- Scrubbing: drag the score left / right to move through the song ----------------
  // The cursor stays put and the music slides under it; the keys, names and hands follow as you drag.
  // A tap (no drag) jumps to the start of the tapped bar. Mouse wheel / trackpad scrolls the same way.
  function seek(t, settle) {
    if (!song) return;
    t = Math.max(Math.min(0, stepsArr.length ? stepsArr[0].time : 0), Math.min(song.total, t));
    if (settle) { song.notes.forEach(n => delete n._hit); reset(t); return; }
    pos = t;
    stepIdx = stepsArr.findIndex(s => s.time >= pos - 1e-6); if (stepIdx < 0) stepIdx = stepsArr.length;
    satisfied = new Set();
    refreshVisuals(true);
  }
  let drag = null;
  const sw = $('scoreWrap');
  sw.addEventListener('pointerdown', e => {
    if (!layout || e.button > 0 || e.target.closest('.loop-h')) return;
    drag = { id: e.pointerId, x0: e.clientX, cx0: layout.xAt(pos), moved: false, wasPlaying: playing };
  });
  sw.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) < 8) return;
    if (!drag.moved) { drag.moved = true; if (playing) stop(); try { sw.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } }
    seek(layout.timeAt(drag.cx0 - dx), false);
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.moved) { seek(pos, true); return; }
    if (playing || e.type === 'pointercancel') return;
    // tap: start of the tapped bar
    const r = $('score').getBoundingClientRect();
    const t = layout.timeAtX(e.clientX - r.left - scoreOff);
    const ms = song.measures.find(m => t >= m.start - 1e-6 && t < m.start + m.len);
    seek(ms ? ms.start : t, true);
  };
  sw.addEventListener('pointerup', endDrag); sw.addEventListener('pointercancel', endDrag);
  let wheelT = 0;
  sw.addEventListener('wheel', e => {
    if (!layout) return;
    e.preventDefault();
    if (playing) stop();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    seek(layout.timeAt(layout.xAt(pos) + d), false);
    clearTimeout(wheelT); wheelT = setTimeout(() => seek(pos, true), 250);
  }, { passive: false });

  // ---------------- Loop a section ----------------
  // Loop button: loops the bar you are in plus the next one; drag the two big handles to change it
  // (they snap to bar lines). Wait mode and 100% / 50% both go back to the loop start at its end.
  function barAt(t) { const i = song.measures.findIndex(m => t >= m.start - 1e-6 && t < m.start + m.len - 1e-6); return i < 0 ? song.measures.length - 1 : i; }
  function setLoop(l) {
    loop = l; loopCount = 0;
    store.set('loop:' + song.id, loop);
    drawLoop();
  }
  function drawLoop() {
    const btn = $('loopBtn');
    btn.classList.toggle('on', !!loop); btn.setAttribute('aria-pressed', String(!!loop));
    let box = $('loopBox');
    if (!loop || !layout) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'loopBox';
      box.innerHTML = '<div class="loop-h a" data-end="a" title="Drag to move the loop start"><span>⟨</span></div><div class="loop-h b" data-end="b" title="Drag to move the loop end"><span>⟩</span></div><div class="loop-lbl"></div>';
      for (const h of box.querySelectorAll('.loop-h')) h.addEventListener('pointerdown', loopHandleDown);
    }
    if (box.parentNode !== $('score')) $('score').appendChild(box); // moving it would drop a handle's pointer capture
    const { t0, t1 } = loopT();
    const x0 = layout.xAt(t0) + scoreOff, x1 = layout.xAt(t1) + scoreOff;
    box.style.left = x0 + 'px'; box.style.width = Math.max(10, x1 - x0) + 'px';
    const na = song.measures[loop.a].num, nb = song.measures[loop.b].num;
    box.querySelector('.loop-lbl').textContent = na === nb ? `Loop · bar ${na}` : `Loop · bars ${na}–${nb}`;
  }
  function loopHandleDown(e) {
    e.preventDefault(); e.stopPropagation();
    if (playing) stop();
    const h = e.currentTarget, end = h.dataset.end;
    h.setPointerCapture(e.pointerId);
    const move = ev => {
      const r = $('score').getBoundingClientRect();
      const t = layout.timeAt(ev.clientX - r.left - scoreOff);
      const bar = barAt(end === 'a' ? t + 0.01 : t - 0.01);
      // the start handle snaps to the nearest bar line at or before the finger, the end handle to the one after
      let { a, b } = loop;
      if (end === 'a') { const m = song.measures[bar]; a = Math.min(b, (t - m.start) > m.len / 2 ? Math.min(bar + 1, b) : bar); }
      else { const m = song.measures[bar]; b = Math.max(a, (t - m.start) < m.len / 2 && bar > a ? bar - 1 : bar); }
      if (a !== loop.a || b !== loop.b) { loop = { a, b }; drawLoop(); }
    };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); setLoop(loop); seek(loopT().t0, true); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }
  $('loopBtn').onclick = () => {
    if (!song) return;
    if (loop) { setLoop(null); showToast('Loop off', 1200); return; }
    const a = barAt(pos), b = Math.min(song.measures.length - 1, a + 1);
    setLoop({ a, b });
    seek(loopT().t0, true);
    showToast('Looping these bars. Drag the handles to change them', 2600);
  };
  // jump back to the loop start without stopping (wait and tempo modes)
  function loopBack() {
    const { t0, t1 } = loopT();
    loopCount++;
    for (const n of song.notes) if (n.time >= t0 - 1e-6 && n.time < t1 - 1e-6) { delete n._hit; delete n.ev._state; }
    pos = t0;
    stepIdx = stepsArr.findIndex(s => s.time >= pos - 1e-6); if (stepIdx < 0) stepIdx = stepsArr.length;
    if (mode === 'wait' && stepsArr[stepIdx]) pos = stepsArr[stepIdx].time;
    satisfied = new Set(); clearTimeout(chordTimer); chordT.clear(); chordFailed = false;
    if (mode !== 'wait') {
      tempoIdx = tempoNotes.findIndex(n => n.time >= pos - 1e-6); if (tempoIdx < 0) tempoIdx = tempoNotes.length;
      autoIdx = tempoIdx;
      metroBeat = Math.floor(pos / (4 / song.time[1]) - 1e-6);
    }
    paintScoreStates();
    refreshVisuals(true);
    showToast(`Again · ${loopCount + 1}`, 900);
    if (mode === 'wait') playAutoAtStep();
  }
  window.addEventListener('keydown', e => { if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && song && !$('player').classList.contains('hidden')) toggleNames(); });
  window.addEventListener('keydown', e => { if (e.code === 'Space' && song && !$('player').classList.contains('hidden')) { e.preventDefault(); $('playBtn').click(); } });

  // sound sheet
  const optMap = { optAccomp: 'accomp', optGuide: 'guide', optEcho: 'echo', optMetro: 'metro', optNames: 'names' };
  for (const [id, k] of Object.entries(optMap)) {
    $(id).checked = !!opts[k];
    $(id).onchange = () => { opts[k] = $(id).checked; saveOpts(); if (k === 'names') { setNamesBtn(); if (song) layoutAll(); } };
  }
  const redrawNames = () => { nameTarget = ''; setNamesBtn(); if (song) { buildKeyboard(); setupHands(); drawMarkers(); } };
  $('optNameDelay').checked = opts.nameDelay > 0;
  $('optNameDelay').onchange = () => { opts.nameDelay = $('optNameDelay').checked ? 1000 : 0; saveOpts(); redrawNames(); };
  $('optSolfege').value = opts.solfege ? '1' : '0';
  $('optSolfege').onchange = () => { opts.solfege = $('optSolfege').value === '1'; saveOpts(); redrawNames(); };
  $('optKeyLabels').value = opts.keyLabels;
  $('optKeyLabels').onchange = () => { opts.keyLabels = $('optKeyLabels').value; saveOpts(); redrawNames(); };
  const toggleNames = () => { opts.names = !opts.names; $('optNames').checked = opts.names; saveOpts(); setNamesBtn(); if (song) layoutAll(); showToast(opts.names ? 'Note names on' : 'Note names off', 1200); };
  $('namesBtn').onclick = toggleNames;
  setNamesBtn();
  $('optChord').value = String(opts.chordWin);
  $('optChord').onchange = () => { opts.chordWin = +$('optChord').value; saveOpts(); clearTimeout(chordTimer); chordT.clear(); if (song) drawMarkers(); };
  $('soundBtn').onclick = () => $('soundSheet').classList.remove('hidden');
  $('closeSound').onclick = () => $('soundSheet').classList.add('hidden');
  $('doneAgain').onclick = () => { $('doneSheet').classList.add('hidden'); song.notes.forEach(n => delete n._hit); reset(); };
  $('doneLib').onclick = () => { $('doneSheet').classList.add('hidden'); $('backBtn').click(); };
  for (const sh of document.querySelectorAll('.sheet')) sh.addEventListener('click', e => { if (e.target === sh) sh.classList.add('hidden'); });

  // toast
  let toastT = 0;
  function showToast(text, ms = 2200, err) {
    const el = $('msg');
    if ($('player').classList.contains('hidden')) { // library: reuse connect status area
      const lc = $('libConn'); const old = lc.textContent; lc.textContent = text; lc.style.color = err ? 'var(--bad)' : '';
      clearTimeout(toastT); toastT = setTimeout(() => { lc.style.color = ''; updateConn(Input.devices()); }, ms); return;
    }
    el.textContent = text; el.style.opacity = 1;
    clearTimeout(toastT); toastT = setTimeout(() => (el.style.opacity = 0), ms);
  }
  const alertMsg = t => showToast(t, 4000, true);

  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (song) { layoutAll(); } }, 200); });

  // score note state styles
  const st = document.createElement('style');
  st.textContent = `.vn-hit path,.vn-hit rect{fill:var(--ok);stroke:var(--ok)}.vn-miss path,.vn-miss rect{fill:var(--bad);stroke:var(--bad)}.vn-dim{opacity:.35}`;
  document.head.appendChild(st);

  // test hooks
  window.__etude = { openSong: s => openSong(s), state: () => ({ pos, stepIdx, stats: { ...stats }, mode, hands, playing, steps: stepsArr.length }), builtIn, steps: () => stepsArr };

  renderLibrary();

  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.__noSW) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
