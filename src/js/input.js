// MIDI input: Web MIDI (USB / OS-paired) and Web Bluetooth (BLE MIDI, e.g. WIDI Master).
const Input = (() => {
  const listeners = new Set();
  const devices = new Map(); // id -> {name, kind}
  let statusCb = () => {};
  const BLE_SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
  const BLE_CHAR = '7772e5db-3868-4112-a1a9-f2669d106bf3';

  function emit(type, note, vel, src = 'midi') { for (const l of listeners) l(type, note, vel, src); }
  function handleMsg(status, d1, d2) {
    const t = status & 0xf0;
    if (t === 0x90 && d2 > 0) emit('on', d1, d2 / 127);
    else if (t === 0x80 || (t === 0x90 && d2 === 0)) emit('off', d1, 0);
  }
  function changed() { statusCb([...devices.values()], reconnecting); }

  // ---- Web MIDI ----
  let midiAccess = null;
  async function connectWebMidi() {
    if (!navigator.requestMIDIAccess) throw new Error('This browser has no Web MIDI. Use Chrome or Edge (on Android, Chrome).');
    midiAccess = midiAccess || await navigator.requestMIDIAccess({ sysex: false });
    const bind = () => {
      for (const [id, d] of [...devices]) if (d.kind === 'midi') devices.delete(id);
      midiAccess.inputs.forEach(inp => {
        inp.onmidimessage = e => { const d = e.data; if (d.length >= 3) handleMsg(d[0], d[1], d[2]); };
        if (inp.state !== 'disconnected') devices.set('midi:' + inp.id, { name: inp.name || 'MIDI input', kind: 'midi' });
      });
      changed();
    };
    midiAccess.onstatechange = bind;
    bind();
    return midiAccess.inputs.size;
  }

  // ---- BLE MIDI ----
  function parseBle(dv) {
    const d = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    if (d.length < 3) return;
    let i = 1, status = 0;
    while (i < d.length) {
      let b = d[i];
      if (b & 0x80) { // timestamp low byte
        i++; if (i >= d.length) break;
        b = d[i];
        if (b & 0x80) { status = b; i++; }
      }
      if (status === 0xf0) { while (i < d.length && d[i] !== 0xf7) i++; i++; continue; }
      if (!status || status >= 0xf8) { i++; continue; }
      const t = status & 0xf0;
      const n = (t === 0xc0 || t === 0xd0) ? 1 : (status >= 0xf0 ? 0 : 2);
      if (n === 0) { i++; continue; }
      if (i + n - 1 >= d.length) break;
      handleMsg(status, d[i], n === 2 ? d[i + 1] : 0);
      i += n;
    }
  }
  // Chrome drops a Web Bluetooth connection whenever the page is hidden (screen off, app switched),
  // and won't reconnect while it stays hidden. So: retry with backoff while visible, and again the
  // moment the page comes back, until the user picks another device.
  let bleDev = null, bleWanted = false, bleBusy = false, bleRetry = 0;
  const bleChars = new WeakSet(); // characteristics we already listen to (avoid doubled notes)
  const bleId = () => 'ble:' + bleDev.id;
  async function bleConnect() {
    const dev = bleDev;
    const server = await dev.gatt.connect();
    const svc = await server.getPrimaryService(BLE_SERVICE);
    const ch = await svc.getCharacteristic(BLE_CHAR);
    if (!bleChars.has(ch)) { bleChars.add(ch); ch.addEventListener('characteristicvaluechanged', e => { if (bleDev === dev) parseBle(e.target.value); }); }
    await ch.startNotifications();
    if (bleDev !== dev) return; // replaced meanwhile
    devices.set(bleId(), { name: dev.name || 'Bluetooth MIDI', kind: 'ble' });
    reconnecting = null; changed();
  }
  let reconnecting = null; // name of the device being reconnected, for the status line
  async function bleReconnect() {
    if (!bleWanted || !bleDev || bleBusy || (bleDev.gatt && bleDev.gatt.connected && devices.has(bleId()))) return;
    if (document.visibilityState !== 'visible') return; // try again when the page is shown
    bleBusy = true;
    try { await bleConnect(); bleRetry = 0; }
    catch (e) {
      bleRetry++;
      setTimeout(bleReconnect, Math.min(10000, 1000 * bleRetry)); // 1 s, 2 s, ... then every 10 s
    } finally { bleBusy = false; }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { bleRetry = 0; bleReconnect(); } });
  async function connectBle() {
    if (!navigator.bluetooth) throw new Error('Bluetooth MIDI needs Chrome on Android, Windows or macOS (not iPhone/Safari or Firefox). It also must be allowed on this page.');
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [BLE_SERVICE] }] });
    if (bleDev && bleDev !== dev) { devices.delete(bleId()); try { bleDev.gatt.disconnect(); } catch (e) { /* gone */ } }
    bleDev = dev; bleWanted = true; bleRetry = 0;
    if (!dev._etude) {
      dev._etude = true;
      dev.addEventListener('gattserverdisconnected', () => {
        if (bleDev !== dev) return;
        devices.delete(bleId()); reconnecting = dev.name || 'Bluetooth MIDI'; changed();
        setTimeout(bleReconnect, 500);
      });
    }
    await bleConnect();
    return dev.name;
  }

  // ---- Computer keyboard fallback ----
  const KEYMAP = 'awsedftgyhujkolp;'; // C .. E (17 semitones)
  let kbOctave = 60;
  const down = new Set();
  window.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const k = e.key.toLowerCase();
    if (k === 'z') { kbOctave = Math.max(24, kbOctave - 12); return; }
    if (k === 'x') { kbOctave = Math.min(96, kbOctave + 12); return; }
    const idx = KEYMAP.indexOf(k);
    if (idx < 0 || e.repeat || e.ctrlKey || e.metaKey) return;
    const m = kbOctave + idx; down.add(k + ':' + m);
    emit('on', m, 0.7, 'local');
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase(); const idx = KEYMAP.indexOf(k);
    if (idx < 0) return;
    for (const s of [...down]) if (s.startsWith(k + ':')) { down.delete(s); emit('off', +s.split(':')[1], 0, 'local'); }
  });

  // Re-attach previously granted Web MIDI quietly on load.
  async function autoconnect() {
    try {
      if (navigator.permissions && navigator.requestMIDIAccess) {
        const p = await navigator.permissions.query({ name: 'midi' });
        if (p.state === 'granted') await connectWebMidi();
      }
    } catch (e) { /* ignore */ }
  }

  return {
    on: fn => listeners.add(fn), off: fn => listeners.delete(fn),
    emit, connectWebMidi, connectBle, autoconnect, parseBle,
    onStatus: fn => { statusCb = fn; changed(); },
    devices: () => [...devices.values()],
  };
})();
