'use strict';
// Backup als ZIP (daten.json, auf Wunsch mit Fotos) und Wiederherstellen. ZIP ohne Kompression, Fotos sind schon komprimiert.
const Backup = (() => {
  const TAB = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const enc = new TextEncoder(), dec = new TextDecoder();

  // files: [{ name, blob }]
  async function zip(files, step = () => {}) {
    const parts = [], dir = []; let at = 0;
    const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
    for (let i = 0; i < files.length; i++) {
      const { name, blob } = files[i], n = enc.encode(name), c = crc(new Uint8Array(await blob.arrayBuffer())), h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46));
      const put = (v, o, l) => l.forEach(([w, x], k) => { w === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); o += w; });
      const common = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, c], [4, blob.size], [4, blob.size], [2, n.length], [2, 0]];
      put(h, 0, [[4, 0x04034b50], ...common]);
      put(d, 0, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]);
      parts.push(h.buffer, n, blob); dir.push(d.buffer, n); at += 30 + n.length + blob.size;
      if (i % 20 === 19) { step(i + 1, files.length); await new Promise(r => setTimeout(r)); }
    }
    const len = dir.reduce((s, b) => s + b.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, len, true); e.setUint32(16, at, true);
    return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
  }
  // Liest ZIP-Dateien ohne Kompression, wie sie diese App schreibt
  async function unzip(file) {
    const tail = new DataView(await file.slice(Math.max(0, file.size - 22)).arrayBuffer());
    if (tail.byteLength < 22 || tail.getUint32(0, true) !== 0x06054b50) throw new Error('Das ist kein Backup dieser App.');
    const n = tail.getUint16(10, true), dir = await file.slice(tail.getUint32(16, true), tail.getUint32(16, true) + tail.getUint32(12, true)).arrayBuffer(), v = new DataView(dir), out = new Map();
    for (let i = 0, o = 0; i < n; i++) {
      if (v.getUint32(o, true) !== 0x02014b50 || v.getUint16(o + 10, true) !== 0) throw new Error('Diese Datei wurde neu gepackt. Nimm bitte die Originaldatei.');
      const size = v.getUint32(o + 24, true), l = v.getUint16(o + 28, true), at = v.getUint32(o + 42, true), name = dec.decode(new Uint8Array(dir, o + 46, l)), head = new DataView(await file.slice(at + 26, at + 30).arrayBuffer());
      const from = at + 30 + head.getUint16(0, true) + head.getUint16(2, true); out.set(name, file.slice(from, from + size));
      o += 46 + l + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
    }
    return out;
  }

  const SETTINGS = ['players', 'sel', 'sound', 'plan'];
  const json = o => new Blob([JSON.stringify(o)], { type: 'application/json' });
  // Beschriftung eines Fotos: Eckpunkte und Dartspitzen als 0..1 im Bild, dazu die Punkte in der Reihenfolge von DeepDarts
  function label(t) {
    if (!t.calib || !t.size) return null;
    const H = boardToImage(t.calib); if (!H) return null;
    const p = (x, y) => Board.apply(H, x, y).map(v => +v.toFixed(5));
    return { bild: `fotos/${t.id}.jpg`, w: t.size[0], h: t.size[1], ecken: t.calib.pts, ecken_deepdarts: [351, 171, 261, 81].map(a => p(...Board.polar(Board.R.doubleOut, a))),
      darts: t.darts.filter(d => d.x != null).map(d => ({ punkt: p(d.x, d.y), feld: d.field, quelle: d.source })), unsicher: t.darts.some(d => d.open || (d.x == null && d.source !== 'abpraller')) };
  }
  const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };

  async function make(ids, step) { // ids = Fotos, die mitsollen
    const [turns, games] = await Promise.all([Store.all('turns'), Store.all('games')]), files = [];
    const settings = Object.fromEntries(SETTINGS.map(k => [k, localStorage.getItem('darts.' + k)]).filter(e => e[1]));
    files.push({ name: 'daten.json', blob: json({ app: 'darts-trainer', format: 1, version: VERSION, at: new Date().toISOString(), turns, games, settings }) });
    if (ids) {
      const by = new Map(turns.map(t => [t.id, t])), set = ids.filter(id => by.has(id));
      files.push({ name: 'beschriftung.json', blob: json(set.map(id => label(by.get(id))).filter(Boolean)) });
      for (const id of set) { const im = await Store.get('images', id); if (im) files.push({ name: `fotos/${id}.jpg`, blob: im.blob }); }
    }
    return { file: new File([await zip(files, step)], `darts-${ids ? 'fotos' : 'backup'}-${stamp()}.zip`, { type: 'application/zip' }), turns: turns.length, games: games.length, photos: files.length - (ids ? 2 : 1) };
  }

  const num = v => typeof v === 'number' && Number.isFinite(v);
  const goodTurn = t => t && num(t.id) && typeof t.at === 'string' && !isNaN(Date.parse(t.at)) && typeof t.player === 'string' && Array.isArray(t.darts) && t.darts.length <= 3 &&
    t.darts.every(d => d && Trend.okField(d.field) && (!d.aim || Trend.okField(d.aim)) && (d.x == null || num(d.x) && num(d.y)));
  const goodGame = g => g && num(g.id) && !!Modes.LIST[g.mode] && Array.isArray(g.players) && g.players.every(p => p && typeof p.id === 'string' && typeof p.name === 'string') && Array.isArray(g.turns) && g.opts && typeof g.opts === 'object';

  // Datei prüfen und sagen, was neu wäre. Vorhandenes bleibt immer unverändert.
  async function look(file) {
    const z = await unzip(file), d = z.get('daten.json'); let o;
    try { o = JSON.parse(await d.text()); } catch { throw new Error('Das ist kein Backup dieser App.'); }
    if (o.app !== 'darts-trainer' || !Array.isArray(o.turns) || !Array.isArray(o.games)) throw new Error('Das ist kein Backup dieser App.');
    const have = async s => new Set(await Store.keys(s)), [t, g, i] = await Promise.all(['turns', 'games', 'images'].map(have));
    const photos = [...z].filter(([n]) => /^fotos\/\d+\.jpg$/.test(n)).map(([n, blob]) => ({ id: +n.slice(6, -4), blob }));
    return { at: o.at, turns: o.turns.filter(x => goodTurn(x) && !t.has(x.id)), games: o.games.filter(x => goodGame(x) && !g.has(x.id)), photos: photos.filter(p => !i.has(p.id)), settings: o.settings || {}, bad: o.turns.filter(x => !goodTurn(x)).length + o.games.filter(x => !goodGame(x)).length };
  }
  async function restore(r) {
    await Store.putAll('turns', r.turns); await Store.putAll('games', r.games);
    for (const p of r.photos) await Store.put('images', { id: p.id, blob: new Blob([await p.blob.arrayBuffer()], { type: 'image/jpeg' }) });
    // Mitspieler ergänzen, übrige Einstellungen nur, wenn es hier noch keine gibt
    const read = v => { try { return JSON.parse(v); } catch { return null; } }, theirs = read(r.settings.players), mine = read(localStorage.getItem('darts.players'));
    if (Array.isArray(theirs)) { const l = mine || []; theirs.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && !l.some(q => q.id === p.id)).forEach(p => l.push(p)); if (l.length) localStorage.setItem('darts.players', JSON.stringify(l)); }
    for (const k of SETTINGS) if (k !== 'players' && read(r.settings[k]) && !localStorage.getItem('darts.' + k)) localStorage.setItem('darts.' + k, r.settings[k]);
  }
  return { make, look, restore, zip, unzip, label };
})();
