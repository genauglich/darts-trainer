'use strict';
// Seiten «Verlauf» (Kurven, Felder, Übungsplan) und «Daten» (Speicher, Backup, Fotos)
const History = (() => {
  const { el, box, segment, segmentWrap, show, get, set } = Home.ui;
  const row = (a, b) => box('rrow', el('span', '', a), el('b', '', b));
  const num = (v, L) => v.toFixed(L.dec).replace('.', ',') + L.unit, day = t => new Date(t).toLocaleDateString('de-CH', { day: 'numeric', month: 'numeric' });
  let raw = null, who = 'me', days = 30, info = null, job = null, found = null, msg = '';

  function open(page) {
    raw = info = job = found = null; msg = ''; S.view = page; show();
    if (page === 'history') Promise.all([Store.all('turns'), Store.all('games')]).then(([turns, games]) => { raw = { turns, games }; if (S.view === 'history') show(); }).catch(() => { raw = { turns: [], games: [] }; show(); });
    else count();
  }
  const back = () => box('row2 stick', el('button', 'btn primary', 'Fertig', () => { S.view = 'home'; raw = job = found = null; show(); }));

  /* ---------- Kurve ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, at, text) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
  function chart(L, r) {
    const W = 340, H = 128, l = 34, rt = 14, top = 12, bot = 24, p = r.pts, vs = p.map(q => q.v);
    let lo = Math.min(...vs), hi = Math.max(...vs); const pad = Math.max((hi - lo) * 0.2, L.dec ? 3 : 2); lo = Math.max(0, lo - pad); hi += pad;
    const step = [1, 2, 5, 10, 20, 25, 50].find(s => (hi - lo) / s <= 3) || 100, t0 = p[0].at, t1 = p[p.length - 1].at;
    const x = t => l + (W - l - rt) * (t - t0) / (t1 - t0), y = v => top + (H - top - bot) * (hi - v) / (hi - lo);
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'line', role: 'img', 'aria-label': `${L.name}: ${p.map(q => `${day(q.at)} ${num(q.v, L)}`).join(', ')}` });
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g.append(svg('line', { x1: l, x2: W - rt, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: l - 6, y: y(v) + 4, 'text-anchor': 'end' }, v));
    g.append(svg('text', { x: l, y: H - 6 }, day(t0)), svg('text', { x: W - rt, y: H - 6, 'text-anchor': 'end' }, day(t1)));
    g.append(svg('path', { d: 'M' + p.map(q => `${x(q.at).toFixed(1)} ${y(q.v).toFixed(1)}`).join('L'), class: 'curve' }));
    const cross = svg('line', { y1: top, y2: H - bot, class: 'cross', visibility: 'hidden' }), dot = svg('circle', { r: 5, class: 'dot' }), last = p[p.length - 1];
    dot.setAttribute('cx', x(last.at)); dot.setAttribute('cy', y(last.v)); g.append(cross, dot);
    const tip = el('div', 'ctip', 'Kurve antippen für einzelne Werte');
    const at = e => {
      const b = g.getBoundingClientRect(), mx = (e.clientX - b.left) / b.width * W, q = p.reduce((a, c) => Math.abs(x(c.at) - mx) < Math.abs(x(a.at) - mx) ? c : a);
      cross.setAttribute('x1', x(q.at)); cross.setAttribute('x2', x(q.at)); cross.setAttribute('visibility', 'visible'); dot.setAttribute('cx', x(q.at)); dot.setAttribute('cy', y(q.v));
      tip.textContent = `${r.week ? 'Woche ab ' : ''}${day(q.at)}: ${num(q.v, L)} (${q.n} ${L.id === 'avg' ? 'Aufnahmen' : 'Darts'})`;
    };
    g.addEventListener('pointerdown', at); g.addEventListener('pointermove', at);
    return box('', g, tip);
  }
  function card(L, data) {
    const r = Trend.line(L, data), c = box('trend', box('thead', el('span', '', L.name), el('b', '', r ? num(r.v, L) : '–')));
    if (!r) { c.append(el('p', 'about small', L.id === 'avg' ? 'Noch zu wenige Aufnahmen im 501.' : 'Noch zu wenige Darts.')); return c; }
    if (r.move) { const m = r.move; c.append(el('div', 'move', (m.dir > 0 ? '▲ besser: ' : m.dir < 0 ? '▼ schlechter: ' : '● etwa gleich: ') + `${num(m.from, L)} → ${num(m.to, L)}`)); }
    c.append(r.pts.length > 1 ? chart(L, r) : el('p', 'about small', 'Die Kurve erscheint ab zwei Trainingstagen.'));
    return c;
  }

  /* ---------- Übungsplan ---------- */
  function planBox(data) {
    const p = Trend.plan(data), mine = who === 'me', old = get('plan', null), kids = [el('h3', '', 'Was soll ich heute üben?')];
    kids.push(el('p', 'about small', p.first ? `Für einen Vorschlag aus deinen Würfen brauche ich ${Trend.NEED} Darts mit Ziel, bisher sind es ${p.n}. Fang so an:` : 'Aus deinen letzten Würfen, die grösste Baustelle zuerst. Zusammen rund eine halbe Stunde.'));
    p.blocks.forEach((b, i) => kids.push(box('tip', el('b', '', `${i + 1}. ${b.title}`), el('span', '', b.why), mine ? el('button', 'btn', 'Starten', () => {
      if (b.watch.length) { // merken, womit später verglichen wird
        const same = old && Date.now() - old.at < Trend.DAY; set('plan', { at: same ? old.at : Date.now(), watch: [...new Set([...(same ? old.watch : []), ...b.watch])] });
      }
      Home.launch(b.mode, b.opts);
    }) : null)));
    if (p.pause) kids.push(el('p', 'about small', p.pause));
    const pr = mine ? Trend.progress(data, old) : [];
    if (pr.length) kids.push(el('h3', '', `Seit dem Übungsplan vom ${day(old.at)}`), box('rows', ...pr.map(x => row(x.key, `${Math.round(x.was.off)} → ${Math.round(x.now.off)} mm daneben (${x.now.n} Darts)`))));
    return kids;
  }

  function table(list) {
    return box('rows', ...list.map(f => row(f.key, `${f.hit} von ${f.n} (${Math.round(f.hit / f.n * 100)} %)${f.off == null ? '' : ` · ${Math.round(f.off)} mm`}`)));
  }
  function history() {
    if (!raw) return [el('h2', '', 'Verlauf'), el('p', 'about', 'Einen Moment …')];
    const names = new Map(get('players', [{ id: 'me', name: 'Ich' }]).map(p => [p.id, p.name])); raw.games.forEach(g => g.players.forEach(p => { if (!names.has(p.id)) names.set(p.id, p.name); }));
    const ids = [...new Set(raw.turns.filter(t => t.mode !== 'frei' && t.mode !== 'bull').map(t => t.player))].sort((a, b) => (b === 'me') - (a === 'me')); if (!ids.includes(who)) who = ids[0] || 'me';
    const all = Trend.read(raw.turns, raw.games, who), d = days ? Trend.since(all, Date.now() - days * Trend.DAY) : all, fs = Trend.fields(d.darts), kids = [el('h2', '', 'Verlauf')];
    if (ids.length > 1) kids.push(segmentWrap(ids.slice(0, 8).map(id => [id, names.get(id) || '?']), who, v => { who = v; show(); }));
    kids.push(...planBox(all), el('h3', '', 'Entwicklung'), segment([[30, '30 Tage'], [90, '90 Tage'], [0, 'Alles']], days, v => { days = v; show(); }), box('trends', ...Trend.LINES.map(L => card(L, d))));
    const dbl = fs.filter(f => f.type === 'D' && f.n >= 6).sort((a, b) => b.hit / b.n - a.hit / a.n || a.off - b.off);
    if (dbl.length) kids.push(el('h3', '', dbl.length > 6 ? 'Deine besten Doppel' : 'Deine Doppel'), table(dbl.length > 6 ? dbl.slice(0, 3) : dbl)); if (dbl.length > 6) kids.push(el('h3', '', 'Deine schwächsten Doppel'), table(dbl.slice(-3).reverse()));
    const co = Trend.checkouts(d.outs).filter(c => c.n); if (co.length) kids.push(el('h3', '', 'Checkouts pro Aufnahme'), box('rows', ...co.map(c => row(`Rest ${c.a} bis ${c.b}`, `${c.ok} von ${c.n} (${Math.round(c.ok / c.n * 100)} %)`))));
    const st = Trend.stamina(d.darts); if (st.length > 1) kids.push(el('h3', '', 'Genauigkeit nach Spielzeit'), box('rows', ...st.map(s => row(s.b > 1e6 ? `über ${s.a} Minuten` : `${s.a} bis ${s.b} Minuten`, `${Math.round(s.off)} mm daneben`))));
    if (fs.length) { const x = el('details', 'explain'); x.append(el('summary', '', `Alle Felder (${fs.length})`), table(fs.sort((a, b) => b.n - a.n))); kids.push(x); }
    kids.push(el('p', 'about small', 'Gezählt werden Darts mit klarem Ziel, ohne «Frei werfen». Besser oder schlechter steht nur da, wenn der Unterschied grösser ist als normaler Zufall. Verglichen wird das erste mit dem letzten Drittel des Zeitraums.'), back());
    return kids;
  }

  /* ---------- Daten ---------- */
  const size = b => b > 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
  async function count() {
    try {
      const [turns, games, ids] = await Promise.all([Store.count('turns'), Store.count('games'), Store.keys('images')]), some = ids.slice(-20), l = await Promise.all(some.map(id => Store.get('images', id)));
      const per = l.length ? l.reduce((s, i) => s + i.blob.size, 0) / l.length : 0, est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : {};
      info = { turns, games, ids, photos: per * ids.length, use: est.usage, quota: est.quota, safe: navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false };
    } catch { info = { err: true, ids: [] }; }
    if (S.view === 'data') show();
  }
  async function build(ids, kind) { // zuerst erstellen, dann mit einem zweiten Tipp sichern: das iPhone verlangt fürs Teilen einen frischen Tipp
    job = { text: 'Wird erstellt …' }; msg = ''; show();
    try { job = { ...await Backup.make(ids, (i, n) => { const e = $('jobText'); if (e) e.textContent = `Fotos: ${i} von ${n}`; }), kind }; } catch { job = null; msg = 'Das hat nicht geklappt. Ist noch genug Speicher frei?'; }
    if (S.view === 'data') show();
  }
  async function save() {
    const f = job.file, done = () => { if (job && job.kind === 'daten') { set('backup', Date.now()); } msg = 'Gesichert.'; job = null; show(); };
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); done(); } catch (e) { if (e.name !== 'AbortError') { msg = 'Teilen ging nicht.'; show(); } } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); done();
  }
  async function picked(file) {
    if (!file) return; found = null; msg = 'Datei wird gelesen …'; show();
    try { found = await Backup.look(file); msg = ''; } catch (e) { msg = e.message && /Backup|Originaldatei/.test(e.message) ? e.message : 'Diese Datei kann ich nicht lesen.'; }
    if (S.view === 'data') show();
  }
  const PART = 400;                                    // Fotos pro Datei, sonst wird es fürs Handy zu gross
  function data() {
    const kids = [el('h2', '', 'Daten')], last = get('backup', 0), many = (n, a, b) => `${n} ${n === 1 ? a : b}`;
    if (!info) kids.push(el('p', 'about', 'Einen Moment …'));
    else if (info.err) kids.push(el('p', 'about', 'Der Speicher lässt sich gerade nicht lesen.'));
    else kids.push(box('rows', row('Spiele', info.games), row('Aufnahmen', info.turns), row('Fotos', `${info.ids.length}${info.ids.length ? ' · rund ' + size(info.photos) : ''}`), info.use ? row('Belegt insgesamt', size(info.use) + (info.quota ? ` von ${size(info.quota)}` : '')) : null, row('Letztes Backup', last ? new Date(last).toLocaleDateString('de-CH') : 'noch keins')));
    if (msg) kids.push(box('tip', el('span', '', msg)));
    if (job) kids.push(job.file ? box('tip', el('b', '', 'Datei ist bereit'), el('span', '', `${job.file.name} · ${size(job.file.size)}${job.kind === 'fotos' ? ` · ${many(job.photos, 'Foto', 'Fotos')}` : ''}`), el('button', 'btn primary', 'Sichern', save)) : (() => { const b = el('span', '', job.text); b.id = 'jobText'; return box('tip', b); })());
    kids.push(el('h3', '', 'Backup'), el('p', 'about small', 'Alle Spiele, Würfe und Mitspieler in einer kleinen Datei. Wähl beim Sichern «In Dateien sichern» und dann iCloud Drive, so ist sie auch da, wenn dem Handy etwas passiert.'),
      el('button', 'btn primary', 'Backup erstellen', () => build(null, 'daten')));
    if (found) {
      const n = found.turns.length + found.games.length + found.photos.length;
      kids.push(box('tip', el('b', '', n ? 'Das ist neu' : 'Alles schon da'), el('span', '', (n ? `${many(found.games.length, 'Spiel', 'Spiele')}, ${many(found.turns.length, 'Aufnahme', 'Aufnahmen')}, ${many(found.photos.length, 'Foto', 'Fotos')}. Was schon auf dem Gerät ist, bleibt unverändert.` : 'In dieser Datei ist nichts, was hier fehlt.') + (found.bad ? ` ${many(found.bad, 'Eintrag ist', 'Einträge sind')} beschädigt und wird übersprungen.` : '')),
        n ? el('button', 'btn primary', 'Übernehmen', async () => { const f = found; found = null; msg = 'Wird übernommen …'; show(); try { await Backup.restore(f); msg = 'Übernommen.'; } catch { msg = 'Nicht alles konnte übernommen werden. Ist der Speicher voll?'; } count(); }) : null));
    }
    const file = el('input'); file.type = 'file'; file.accept = '.zip,application/zip'; file.hidden = true; file.id = 'fileBackup'; file.onchange = () => picked(file.files[0]);
    kids.push(file, el('button', 'btn', 'Backup einlesen', () => file.click()));
    if (info && info.ids.length) {
      kids.push(el('h3', '', 'Fotos'), el('p', 'about small', 'Zu jeder Aufnahme liegt ein Foto mit den Positionen der Darts. Damit lässt sich später ein KI-Modell trainieren. Fürs Spielen und den Verlauf braucht es sie nicht.'));
      const parts = Math.ceil(info.ids.length / PART);
      for (let i = 0; i < parts; i++) kids.push(el('button', 'btn', parts > 1 ? `Fotos exportieren, Teil ${i + 1} von ${parts}` : 'Fotos exportieren', () => build(info.ids.slice(i * PART, (i + 1) * PART), 'fotos')));
      kids.push(el('button', 'link', 'Alle Fotos vom Gerät löschen', async () => {
        if (!confirm(`${many(info.ids.length, 'Foto', 'Fotos')} löschen? Das lässt sich nicht rückgängig machen. Spiele und Würfe bleiben.`)) return;
        try { await Store.removeAll('images', info.ids); msg = 'Fotos gelöscht.'; } catch { msg = 'Löschen ging nicht.'; } count();
      }));
    }
    kids.push(back());
    return kids;
  }
  return { open, history, data };
})();
