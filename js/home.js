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

  const segmentWrap = (...a) => { const s = segment(...a); s.classList.add('wrap'); return s; };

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
    if (!many()) return begin(mode, o, [{ ...players.find(p => p.id === 'me') }]);
    const pl = sel.map(id => ({ ...players.find(p => p.id === id) })), i = sel.indexOf(opts.first);
    if (pl.length > 1 && opts.first === 'bull') return begin('bull', { next: { mode, opts: o } }, pl);
    begin(mode, o, turnTo(pl, i));
  }
  const many = () => mode === 'x01' || !!Modes.LIST[mode].many;                   // Modi mit mehreren Spielern
  const turnTo = (pl, i) => i > 0 ? [...pl.slice(i), ...pl.slice(0, i)] : pl;   // Person i beginnt
  let bullT;
  function afterBull(i) {                              // Ausbullen fertig oder übersprungen: Spiel starten
    clearTimeout(bullT);
    const g = PL.game; if (!g || g.mode !== 'bull') return;
    const { mode: m, opts: o } = g.opts.next, pl = turnTo(g.players, i); stopPlay(); begin(m, o, pl);
  }
  function begin(m, o, pl) { shown = null; startPlay({ id: Date.now(), at: new Date().toISOString(), mode: m, opts: o, players: pl, turns: [] }); }
  // Training aus dem Übungsplan direkt starten
  function launch(m, o) {
    const M = Modes.LIST[m], me = get('players', [{ id: 'me', name: 'Ich', start: 501 }]).find(p => p.id === 'me');
    mode = m; begin(m, M.prepare ? M.prepare(o) : { ...o }, [{ ...me }]);
  }
  let ends = [];                                       // Zeitpunkte der gespeicherten Spiele
  const fresh = () => { const t = get('backup', 0); return ends.filter(e => e > t).length; };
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
    const subs = { x01: 'Allein oder bis 4 Spieler', drill: 'T20 trainieren', bob: 'Alle Doppel', clock: '1 bis 20 und Bull', c121: 'Checkouts, immer höher', co: 'Zufälliger Rest', rand: 'Einzel, Doppel, Triple', halve: 'Treffen oder halbieren' };
    if (S.source !== 'camera') kids.push(el('button', 'btn primary', 'Kamera starten', () => startCamera(false)));
    // Ans Backup erinnern: 10 Spiele seit dem letzten Mal
    if (fresh() >= 10) kids.push(el('button', 'btn', `Backup machen (${fresh()} neue Spiele)`, () => History.open('data')));
    kids.push(box('cards', ...Object.keys(subs).map(m => card(Modes.LIST[m].name, last[m] ? 'Zuletzt: ' + last[m] : subs[m], () => open(m))),
      card('Frei werfen', 'Nur zählen', () => startPlay(null))));
    return kids;
  }
  // Alles, was kein Spiel ist
  function menu() {
    const row = (name, sub, go) => { const b = el('button', 'mrow', null, go); b.append(box('', el('b', '', name), el('span', '', sub)), el('i', '', '›')); return b; };
    return [el('h2', '', 'Menü'), box('mlist',
      row('Verlauf', 'Fortschritt und Übungsplan', () => History.open('history')),
      row('Ton und Ansagen', Sound.opt.tone || Sound.opt.call ? 'Klack, Caller, Lautstärke' : 'Ausgeschaltet', () => { S.view = 'sound'; show(); }),
      row('Kamera', 'Bild und Raster ansehen', () => { S.view = 'live'; render(); }),
      row('Daten und Backup', fresh() ? `${fresh()} ${fresh() === 1 ? 'Spiel' : 'Spiele'} seit dem letzten Backup` : 'Backup, Einlesen, Fotos', () => History.open('data')))];
  }
  $('btnMenu').onclick = () => { S.view = S.view === 'menu' ? 'home' : 'menu'; show(); };
  const title = g => g.mode === 'x01' ? [...new Set(g.players.map(p => p.start))].join('/') : Modes.LIST[g.mode].name;

  function setup() {
    const M = Modes.LIST[mode], kids = [el('h2', '', M.name), el('p', 'about', M.about)];
    if (many()) {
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
        const x01 = mode === 'x01';
        kids.push(box('prow', b, x01 ? segment([[301, '301'], [501, '501']], p.start, v => { p.start = v; show(); }) : null, e));
        if (on < 0 || !x01) continue;
        const d = el('button', 'btn', p.dbl === false ? 'Single Out' : 'Double Out', () => { p.dbl = p.dbl === false; show(); }); d.setAttribute('aria-pressed', p.dbl !== false);
        kids.push(box('psub', d, segment(['T20', 'T19', 'T18', 'T17'].map(a => [a, a]), p.aim || 'T20', v => { p.aim = v; show(); })));
      }
      kids.push(edit === 'new' ? nameRow(null) : el('button', 'btn', '+ Spieler', () => { edit = 'new'; show(); }));
    }
    if (mode === 'x01') kids.push(el('p', 'about small', 'Single Out = jedes Feld darf das Spiel beenden, antippen zum Wechseln. T20 bis T17 = dein Ziel beim Punktesammeln.'));
    if (many() && sel.length > 1) {
      const f = opts.first === 'bull' || sel.includes(opts.first) ? opts.first : sel[0];
      kids.push(el('h3', '', 'Wer beginnt?'), segmentWrap([['bull', 'Ausbullen'], ...sel.map(id => [id, players.find(p => p.id === id).name])], f, v => { opts.first = v; show(); }));
    }
    for (const o of M.opts) if (!o.multi || sel.length > 1) kids.push(el('h3', '', o.label), segment(o.vals, opts[o.key], v => { opts[o.key] = v; show(); }));
    if (mode === 'halve') kids.push(...halveList());
    const cam = el('p', 'about'); cam.id = 'setupCam'; kids.push(cam);
    kids.push(box('row2', el('button', 'btn', 'Zurück', () => { store(); S.view = 'home'; show(); }), el('button', 'btn primary', 'Los', start)));
    return kids;
  }

  // Halve-It: Abfolge anzeigen, eigene Liste bearbeiten
  function halveList() {
    if (opts.list === 'rnd') return [el('p', 'about small', '9 Runden: Zahlen, Doppel und Triple bunt gemischt, am Schluss Bull.')];
    if (opts.list !== 'own') return [el('p', 'about small', Modes.HALVE.map(l => l === '*D' ? 'beliebiges Doppel' : l === '*T' ? 'beliebiges Triple' : l).join(' · '))];
    const own = opts.own = opts.own || [...Modes.HALVE], pick = el('select', 'name'), add = (v, t) => { const o = el('option', '', t); o.value = v; pick.append(o); };
    add('', '+ Ziel hinzufügen'); add('*D', 'Beliebiges Doppel'); add('*T', 'Beliebiges Triple'); add('Bull', 'Bull');
    for (const [p, t] of [['', ''], ['D', 'Doppel '], ['T', 'Triple ']]) for (let n = 20; n; n--) add(p + n, t + n);
    pick.setAttribute('aria-label', 'Ziel hinzufügen'); pick.onchange = () => { if (pick.value && own.length < 20) { own.push(pick.value); show(); } };
    const row = el('div', 'seg wrap'); own.forEach((l, i) => { const b = el('button', 'btn', `${Modes.label(l)} ✕`, () => { if (own.length > 1) own.splice(i, 1); show(); }); b.setAttribute('aria-label', `${Modes.label(l)} entfernen`); row.append(b); });
    return [row, box('prow', pick, el('button', 'btn', 'Standard', () => { opts.own = [...Modes.HALVE]; show(); }))];
  }

  // Einstellungen für Ton und Ansagen
  function soundRows() {
    const o = Sound.opt, pick = (k, vals) => segment(vals, o[k], v => { o[k] = v; Sound.save(); show(); }), on = [[true, 'Ein'], [false, 'Aus']];
    const line = (t, k, vals = on) => box('srow', el('span', '', t), pick(k, vals));
    return [line('Ton pro Dart', 'tone'), line('Punkte ansagen', 'call'), o.call ? line('Rest beim 501', 'rest') : null, o.call ? line('Sprache', 'lang', [['de', 'Deutsch'], ['en', 'Englisch']]) : null,
      o.tone || o.call ? line('Lautstärke', 'vol', [[0.3, 'Leise'], [0.8, 'Mittel'], [1, 'Laut']]) : null];
  }
  const sound = () => [el('h2', '', 'Ton und Ansagen'), el('p', 'about', 'Klack = Dart gezählt. Zwei steigende Töne = unsicher, schau kurz nach.'), ...soundRows(), box('row2', el('button', 'btn', 'Probehören', Sound.test), el('button', 'btn', 'Waschmaschine', () => { Sound.unlock(); Sound.play('wasch'); })),
    el('p', 'about small', 'Hörst du nichts? Lautstärke am Handy aufdrehen und den Stummschalter an der Seite prüfen.'), el('button', 'btn primary', 'Fertig', () => { S.view = 'home'; show(); })];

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

  // Kurze Leseanleitung zur Grafik
  function explain(around, m) {
    const d = el('details', 'explain'), li = (c, t) => { const e = box('leg', el('i', c), el('span', '', t)); return e; };
    d.open = around; d.append(el('summary', '', 'So liest du die Grafik'));
    d.append(el('p', '', around ? 'Das gelbe Fadenkreuz in der Mitte ist immer dein Ziel, also die Mitte des Felds, auf das du werfen solltest. Bei mehreren Zielen sind alle übereinandergelegt. Jeder Punkt zeigt, wie weit und in welche Richtung ein Dart davon weg war. Die Ringe geben den Abstand in Millimetern an.'
      : 'Jeder Punkt ist ein Dart, dort wo er steckte.'));
    d.append(li('hit', 'Treffer: Der Dart steckt im Zielfeld. Bei einfachen Zahlen zählt das ganze Zahlenfeld.'), li('miss', 'Nicht im Zielfeld, auch wenn es nur ein Millimeter war.'));
    if (m) d.append(li('mid', 'Deine Mitte: Dort liegen deine Darts im Durchschnitt.' + (m.n >= 5 ? ' In der weissen Ellipse stecken rund zwei Drittel der Darts. Je kleiner sie ist, desto ruhiger wirfst du.' : '')));
    return d;
  }
  function tipBox(darts) {
    const t = Stats.tips(darts), n = darts.filter(d => d.aim).length;
    if (!t.length) return [el('p', 'about small', `Tipps gibt es ab ${Stats.MIN} Darts mit klarem Ziel, bisher ${n === 1 ? 'ist es einer' : 'sind es ' + n}.`)];
    return [el('h3', '', 'Das fällt auf'), ...t.map(x => box('tip', el('b', '', x.text), el('span', '', x.tip)))];
  }

  // Trefferkarte mit Streuung, pro Person und Ziel
  function hitMap() {
    const g = PL.game, info = PL.view.info, all = g.players.map((_, p) => Stats.collect(g, info, p));
    if (!all.some(a => a.darts.length)) return null;
    let who = Math.max(0, g.players.findIndex((p, i) => p.id === 'me' && all[i].darts.length)), aim = '', around = ['rand', 'halve', 'clock', 'bob', 'drill'].includes(g.mode);   // festes Ziel pro Dart: Ziel in die Mitte
    if (!all[who].darts.length) who = all.findIndex(a => a.darts.length);
    const root = el('div', 'hitmap'), cv = el('canvas'); cv.width = cv.height = 760;
    const fill = () => {
      const { darts, blind } = all[who], count = {}, few = el('div', 'seg wrap');
      darts.forEach(d => { if (d.aim) count[d.aim] = (count[d.aim] || 0) + 1; });
      const aims = Object.keys(count).filter(a => count[a] >= 3).sort((a, b) => count[b] - count[a]).slice(0, 7);
      // Gemischte Zufallsfelder: nach Feldtyp statt nach einzelnen Feldern auswählen
      const types = g.mode === 'rand' ? [...new Set(darts.filter(d => d.aim).map(d => Modes.typeOf(d.aim)))] : []; if (types.length > 1) aims.splice(0, 9, ...types);
      if (aim && !aims.includes(aim)) aim = '';
      const list = aim ? darts.filter(d => d.aim && (d.aim === aim || Modes.typeOf(d.aim) === aim)) : darts, m = Stats.measure(list);
      const ring = around && !!m, single = types.length > 1 ? '' : aim;
      if (aims.length > 1) for (const a of ['', ...aims]) { const b = el('button', 'btn', a || 'Alle', () => { aim = a; fill(); }); b.setAttribute('aria-pressed', a === aim); few.append(b); }
      if (ring) Stats.drawAround(cv, list); else Stats.drawMap(cv, list, single || (aims.length === 1 && Object.keys(count).length === 1 ? aims[0] : ''));
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `Trefferkarte mit ${list.length} Darts`);
      const row = (a, b) => box('rrow', el('span', '', a), el('b', '', b));
      root.replaceChildren(...[el('h3', '', 'Trefferkarte'),
        g.players.length > 1 ? segment(g.players.map((p, i) => [i, p.name]), who, i => { who = i; aim = ''; fill(); }) : null,
        few.childNodes.length ? few : null,
        m ? segment([[false, 'Auf der Scheibe'], [true, 'Rund ums Ziel']], ring, v => { around = v; fill(); }) : null, cv,
        m ? box('rows', row('Ziel getroffen', `${m.hits} von ${m.n}`), row('Im Schnitt neben dem Ziel', `${Math.round(m.off)} mm`), row('Deine Mitte liegt', Stats.drift(m)), row('Streuung um deine Mitte', `${Math.round(m.spread)} mm`)) : null,
        ...(g.mode === 'rand' || g.mode === 'halve' ? [el('h3', '', g.mode === 'rand' ? 'Genauigkeit pro Feldtyp' : 'Genauigkeit pro Ziel'), box('rows', ...Stats.groups(g.mode, darts).map(([k, h, n, v]) => row(k, `${h} von ${n} · ${Math.round(v)} mm daneben`)))] : []),
        explain(ring, m),
        ...tipBox(all[who].darts),
        el('p', 'about small', [!m ? 'Für die Streuung braucht es mindestens 3 Darts auf ein Ziel.' : '',
          g.mode === 'halve' ? 'Bei Zahlen wird der Abstand zum Triple gemessen, bei beliebigem Doppel oder Triple zum nächsten.' : '',
          Stats.GUESS.includes(g.mode) ? 'Als Ziel gilt dein Standard-Ziel, beim Checkout der empfohlene Weg. Liegt eine Aufnahme klar um ein anderes Triple, gilt dieses.' : '', blind ? `${blind} ${blind === 1 ? 'Dart' : 'Darts'} ohne Position (Abpraller oder eingetippt).` : ''].filter(Boolean).join(' '))].filter(Boolean));
    };
    fill();
    return root;
  }

  function bullResult() {
    const g = PL.game, st = PL.view.st, done = PL.view.done, r = PL.view.result;
    const rows = box('rows', ...r.rows.map(([a, b]) => box('rrow', el('span', '', a), el('b', '', b))));
    if (done) {
      clearTimeout(bullT); bullT = setTimeout(() => { if (PL.on && PL.game === g && resultDue()) afterBull(st.winner); }, 6000);
      return [el('h2', '', r.title), el('div', 'rbig', r.big), rows, el('p', 'about', 'Es geht gleich von selbst los.'), el('button', 'btn primary', 'Los', () => afterBull(st.winner)),
        el('button', 'link', 'Dart korrigieren', () => { clearTimeout(bullT); PL.fix = true; shown = null; renderPlay(); })];
    }
    return [el('h2', '', 'Ausbullen'), rows, el('h3', '', 'Überspringen: Wer beginnt?'), segmentWrap(g.players.map((p, i) => [i, p.name]), -1, afterBull),
      box('row2 stick', el('button', 'btn', 'Beenden', stopPlay), el('button', 'btn primary', 'Weiter ausbullen', () => { PL.paused = false; shown = null; renderPlay(); }))];
  }

  function result() {
    if (PL.game.mode === 'bull') return bullResult();
    const r = PL.view.result, done = PL.view.done;
    return [el('h2', '', done ? r.title : 'Zwischenstand'), el('div', 'rbig', r.big),
      hitMap(),
      box('rows', ...r.rows.map(([a, b, head]) => box(head ? 'rrow head' : 'rrow', el('span', '', a), el('b', '', b)))),
      ...(done ? [] : [el('h3', '', 'Ton und Ansagen'), ...soundRows()]),
      ...(done ? [box('row2 stick', el('button', 'btn', 'Fertig', stopPlay), el('button', 'btn primary', 'Nochmal', again)), el('button', 'link', 'Letzten Dart korrigieren', () => { PL.fix = true; shown = null; renderPlay(); })]
        : [box('row2 stick', el('button', 'btn', 'Beenden', stopPlay), el('button', 'btn primary', 'Weiterspielen', () => { PL.paused = false; shown = null; renderPlay(); }))])];
  }

  // Welche Seite gehört gerade über das Bild? Nur neu aufbauen, wenn sich etwas geändert hat (sonst verliert die Namenseingabe den Fokus).
  function update() {
    const want = PL.on ? (PL.game && (PL.paused || resultDue()) ? 'result' : '') : S.editing || S.view === 'live' ? '' : S.view;
    const key = want === 'result' ? want + JSON.stringify(PL.view.result) + PL.view.done : want === 'home' ? want + S.source : want, p = $('panel');
    if (key !== shown) {
      shown = key; p.hidden = !want;
      const top = p.scrollTop;
      p.replaceChildren(...(want ? { home, menu, setup, sound, result, history: () => History.history(), data: () => History.data() }[want]().filter(Boolean) : []));
      p.scrollTop = p.dataset.page === want ? top : 0; p.dataset.page = want;
    }
    document.body.classList.toggle('page', !!want);
    $('btnMenu').hidden = want !== 'home' && want !== 'menu'; $('btnMenu').textContent = want === 'menu' ? '✕ Schliessen' : '☰ Menü';
    if (want === 'setup') $('setupCam').textContent = S.source === 'camera' ? (activeCalib() ? '' : 'Die Kamera sucht die Scheibe noch. Stell das Handy so auf, dass sie ganz im Bild ist.') : 'Mit «Los» startet die Kamera.';
    return want;
  }

  Store.all('games').then(gs => { gs.forEach(g => { if (g.short) last[g.mode] = g.short; }); ends = gs.map(g => g.id); if (S.view === 'home') show(); }).catch(() => {});
  return { update, last, title, launch, ui: { el, box, segment, segmentWrap, show, get, set } };
})();
