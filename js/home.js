'use strict';
// Startseite, Einstellungen vor dem Spiel, Schlussresultat
const Home = (() => {
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem('darts.' + k)) || d; } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem('darts.' + k, JSON.stringify(v)); } catch { /* voll */ } };
  const el = (tag, cls, text, click) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (click) { e.onclick = click; e.type = 'button'; } return e; };
  const box = (cls, ...kids) => { const e = el('div', cls); e.append(...kids.filter(Boolean)); return e; };
  const last = {};                                     // letztes Resultat pro Modus
  let mode = null, opts = {}, players = [], sel = [], edit = null, shown = null;

  const segment = (vals, value, pick) => box('seg', ...vals.map(([v, t]) => { const b = el('button', 'btn', t, () => pick(v)); b.setAttribute('aria-pressed', v === value); return b; }));

  function open(m) {
    mode = m; edit = null;
    opts = { ...Object.fromEntries(Modes.LIST[m].opts.map(o => [o.key, o.def])), ...get('opts.' + m, {}) };
    players = get('players', [{ id: 'me', name: 'Ich', start: 501 }]);
    sel = get('sel', ['me']).filter(id => players.some(p => p.id === id)); if (!sel.length) sel = ['me'];
    S.view = 'setup'; show();
  }
  const show = () => { shown = null; render(); };
  const store = () => { set('players', players); set('sel', sel); set('opts.' + mode, opts); };

  function start() {
    store();
    const M = Modes.LIST[mode], o = M.prepare ? M.prepare(opts) : { ...opts };
    begin(mode, o, mode === 'x01' ? sel.map(id => ({ ...players.find(p => p.id === id) })) : [{ ...players.find(p => p.id === 'me') }]);
  }
  function begin(m, o, pl) { shown = null; startPlay({ id: Date.now(), at: new Date().toISOString(), mode: m, opts: o, players: pl, turns: [] }); }
  function again() {
    const g = PL.game, M = Modes.LIST[g.mode], pl = g.players.length > 1 ? [...g.players.slice(1), g.players[0]] : g.players;
    stopPlay(); begin(g.mode, M.prepare ? M.prepare(g.opts) : g.opts, pl);
  }

  /* ---------- Seiten ---------- */
  function home() {
    const old = get('game', null), kids = [];
    if (old && Modes.LIST[old.mode] && old.turns.length) kids.push(box('resume',
      el('button', 'btn primary', `${title(old)} weiterspielen`, () => startPlay(old)),
      el('button', 'link', 'Verwerfen', () => { localStorage.removeItem('darts.game'); show(); })));
    const card = (name, sub, go) => { const b = el('button', 'card', null, go); b.append(el('span', 'card-name', name), el('span', 'card-sub', sub)); return b; };
    const subs = { x01: 'Allein oder bis 4 Spieler', drill: 'T20 trainieren', bob: 'Alle Doppel', clock: '1 bis 20 und Bull', c121: 'Checkouts, immer höher', co: 'Zufälliger Rest' };
    if (S.source !== 'camera') kids.push(el('button', 'btn primary', 'Kamera starten', () => startCamera(false)));
    kids.push(box('cards', ...Object.keys(subs).map(m => card(Modes.LIST[m].name, last[m] ? 'Zuletzt: ' + last[m] : subs[m], () => open(m))),
      card('Frei werfen', 'Nur zählen', () => startPlay(null)),
      card('Kamera', 'Bild und Raster ansehen', () => { S.view = 'live'; render(); })));
    return kids;
  }
  const title = g => g.mode === 'x01' ? [...new Set(g.players.map(p => p.start))].join('/') : Modes.LIST[g.mode].name;

  function setup() {
    const M = Modes.LIST[mode], kids = [el('h2', '', M.name), el('p', 'about', M.about)];
    if (mode === 'x01') {
      kids.push(el('h3', '', 'Wer spielt?'));
      for (const p of players) {
        const on = sel.indexOf(p.id);
        if (edit === p.id) { kids.push(nameRow(p)); continue; }
        const b = el('button', 'btn who', (on < 0 ? '' : on + 1 + '. ') + p.name, () => {
          if (on >= 0) { if (sel.length > 1) sel.splice(on, 1); } else if (sel.length < 4) sel.push(p.id);
          show();
        });
        b.setAttribute('aria-pressed', on >= 0);
        const e = el('button', 'btn pen', '✎', () => { edit = p.id; show(); }); e.setAttribute('aria-label', p.name + ' umbenennen');
        kids.push(box('prow', b, segment([[301, '301'], [501, '501']], p.start, v => { p.start = v; show(); }), e));
      }
      kids.push(edit === 'new' ? nameRow(null) : el('button', 'btn', '+ Spieler', () => { edit = 'new'; show(); }));
    }
    for (const o of M.opts) if (!o.multi || sel.length > 1) kids.push(el('h3', '', o.label), segment(o.vals, opts[o.key], v => { opts[o.key] = v; show(); }));
    const cam = el('p', 'about'); cam.id = 'setupCam'; kids.push(cam);
    kids.push(box('row2', el('button', 'btn', 'Zurück', () => { store(); S.view = 'home'; show(); }), el('button', 'btn primary', 'Los', start)));
    return kids;
  }

  function nameRow(p) {
    const i = el('input', 'name'); i.maxLength = 10; i.placeholder = 'Name'; i.value = p ? p.name : ''; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Name');
    const ok = () => {
      const n = i.value.trim();
      if (n && p) p.name = n;
      else if (n) { const id = 'p' + Date.now(); players.push({ id, name: n, start: 501 }); if (sel.length < 4) sel.push(id); }
      edit = null; store(); show();
    };
    i.onkeydown = e => { if (e.key === 'Enter') ok(); };
    setTimeout(() => i.focus(), 30);
    return box('prow', i, p && p.id !== 'me' ? el('button', 'btn', 'Entfernen', () => { players = players.filter(x => x !== p); sel = sel.filter(x => x !== p.id); if (!sel.length) sel = ['me']; edit = null; store(); show(); }) : null, el('button', 'btn primary', 'OK', ok));
  }

  function result() {
    const r = PL.view.result, done = PL.view.done;
    return [el('h2', '', done ? r.title : 'Zwischenstand'), el('div', 'rbig', r.big),
      box('rows', ...r.rows.map(([a, b, head]) => box(head ? 'rrow head' : 'rrow', el('span', '', a), el('b', '', b)))),
      ...(done ? [box('row2', el('button', 'btn', 'Fertig', stopPlay), el('button', 'btn primary', 'Nochmal', again)), el('button', 'link', 'Letzten Dart korrigieren', () => { PL.fix = true; shown = null; renderPlay(); })]
        : [box('row2', el('button', 'btn', 'Beenden', stopPlay), el('button', 'btn primary', 'Weiterspielen', () => { PL.paused = false; shown = null; renderPlay(); }))])];
  }

  // Welche Seite gehört gerade über das Bild? Nur neu aufbauen, wenn sich etwas geändert hat (sonst verliert die Namenseingabe den Fokus).
  function update() {
    const want = PL.on ? (PL.game && (PL.paused || resultDue()) ? 'result' : '') : S.editing || S.view === 'live' ? '' : S.view;
    const key = want === 'result' ? want + JSON.stringify(PL.view.result) + PL.view.done : want === 'home' ? want + S.source : want, p = $('panel');
    if (key !== shown) {
      shown = key; p.hidden = !want;
      const top = p.scrollTop;
      p.replaceChildren(...(want ? { home, setup, result }[want]() : []));
      p.scrollTop = p.dataset.page === want ? top : 0; p.dataset.page = want;
    }
    if (want === 'setup') $('setupCam').textContent = S.source === 'camera' ? (activeCalib() ? '' : 'Die Kamera sucht die Scheibe noch. Stell das Handy so auf, dass sie ganz im Bild ist.') : 'Mit «Los» startet die Kamera.';
    return want;
  }

  Store.all('games').then(gs => { gs.forEach(g => { if (g.short) last[g.mode] = g.short; }); if (S.view === 'home') show(); }).catch(() => {});
  return { update, last, title };
})();
