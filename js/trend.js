'use strict';
// Auswertung über viele Spiele: Verlauf, Felder, Checkouts, Übungsplan. Reine Rechnung ohne Anzeige.
const Trend = (() => {
  const DAY = 864e5, OK = new Set(['0', '25', 'Bull']); for (let i = 1; i <= 20; i++) OK.add('' + i).add('D' + i).add('T' + i);
  const okField = l => OK.has(l);
  const mean = l => l.reduce((s, v) => s + v, 0) / l.length;
  const RANGES = [[2, 40], [41, 80], [81, 120], [121, 170]];

  // Alles einer Person einlesen: darts (mit Ziel), turns501 (Punkte pro Aufnahme), outs (Checkout-Versuche)
  function read(turns, games, player) {
    const byId = new Map(turns.map(t => [t.id, t])), darts = [], turns501 = [], outs = [];
    for (const t of [...turns].sort((a, b) => a.id - b.id)) {
      if (t.player !== player || t.mode === 'bull') continue;
      const at = Date.parse(t.at);
      t.darts.forEach((d, k) => {
        if (!d.aim) return;
        const g = d.goal || d.aim, key = g[0] === '*' ? d.aim : g, type = key === 'Bull' || key[0] === 'D' ? 'D' : key[0] === 'T' ? 'T' : 'E';
        const [cx, cy] = Stats.center(d.aim);
        darts.push({ at, k, key, type, hit: Modes.hits(g === 'Bull' && t.mode !== 'halve' ? 'Bull!' : g, Modes.parse(d.field)), off: d.x == null ? null : Math.hypot(d.x - cx, d.y - cy) });
      });
    }
    for (const g of games) {
      if (!['x01', 'c121', 'co'].includes(g.mode)) continue;
      const p = g.players.findIndex(q => q.id === player), ts = g.turns.map(id => byId.get(id)); if (p < 0 || ts.some(t => !t)) continue;
      const info = Modes.replay({ mode: g.mode, opts: g.opts, players: g.players, turns: ts }, d => Modes.parse(d.field)).info;
      info.forEach((i, n) => {
        if (i.p !== p || !ts[n].closed || i.from == null) return;
        const at = Date.parse(ts[n].at);
        if (g.mode === 'x01') turns501.push({ at, v: i.pts, w: i.used / 3 });
        if (Modes.route(i.from, 3, i.dbl)) outs.push({ at, from: i.from, ok: i.out });
      });
    }
    turns501.sort((a, b) => a.at - b.at); outs.sort((a, b) => a.at - b.at);
    return { darts, turns501, outs };
  }
  const since = (d, t) => ({ darts: d.darts.filter(x => x.at >= t), turns501: d.turns501.filter(x => x.at >= t), outs: d.outs.filter(x => x.at >= t) });

  // Die vier Kurven. up = höher ist besser
  const LINES = [
    { id: 'avg', name: '501-Average', unit: '', dec: 1, up: true, min: 3, pick: d => d.turns501.map(t => ({ at: t.at, v: t.v, w: t.w })) },
    { id: 'off', name: 'Abstand zum Ziel', unit: ' mm', dec: 0, up: false, min: 9, pick: d => d.darts.filter(x => x.off != null).map(x => ({ at: x.at, v: Math.min(x.off, 120), w: 1 })) },
    { id: 'dbl', name: 'Doppel getroffen', unit: ' %', dec: 0, up: true, min: 9, pick: d => d.darts.filter(x => x.type === 'D').map(x => ({ at: x.at, v: x.hit ? 100 : 0, w: 1 })) },
    { id: 'trp', name: 'Triple getroffen', unit: ' %', dec: 0, up: true, min: 9, pick: d => d.darts.filter(x => x.type === 'T').map(x => ({ at: x.at, v: x.hit ? 100 : 0, w: 1 })) },
  ];
  // Mittel und Standardfehler. Beim Average zählt die Summe der Punkte pro 3 geworfene Darts
  function sum(l) {
    const w = l.reduce((s, x) => s + x.w, 0), v = l.some(x => x.w !== 1) ? l.reduce((s, x) => s + x.v, 0) / w : mean(l.map(x => x.v));
    return { v, n: l.length, se: Math.sqrt(l.reduce((s, x) => s + (x.v - v * x.w) ** 2, 0) / Math.max(1, l.length - 1) / l.length) };
  }
  const dayOf = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
  const weekOf = t => { const d = dayOf(t); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
  function line(L, data) {
    const l = L.pick(data); if (l.length < L.min) return null;
    const days = new Set(l.map(x => +dayOf(x.at))).size, week = days > 14, by = new Map();
    l.forEach(x => { const k = +(week ? weekOf : dayOf)(x.at); if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
    const pts = [...by].filter(([, g]) => g.length >= L.min).map(([at, g]) => ({ at, ...sum(g) }));
    const all = sum(l), k = Math.floor(l.length / 3); let move = null;
    if (days > 1 && k >= Math.max(8, L.min)) {
      const a = sum(l.slice(0, k)), b = sum(l.slice(-k)), z = (b.v - a.v) / Math.max(1e-6, Math.hypot(a.se, b.se));
      move = { from: a.v, to: b.v, dir: Math.abs(z) < 2 ? 0 : (z > 0) === L.up ? 1 : -1 };
    }
    return { ...all, week, pts, move };
  }

  // Trefferquote und Abstand pro Feld
  function fields(darts) {
    const by = new Map();
    darts.forEach(d => { const f = by.get(d.key) || { key: d.key, type: d.type, n: 0, hit: 0, m: 0, sum: 0 }; f.n++; f.hit += d.hit; if (d.off != null) { f.m++; f.sum += Math.min(d.off, 120); } by.set(d.key, f); });
    return [...by.values()].map(f => ({ ...f, off: f.m ? f.sum / f.m : null }));
  }
  const checkouts = outs => RANGES.map(([a, b]) => { const l = outs.filter(o => o.from >= a && o.from <= b); return { a, b, n: l.length, ok: l.filter(o => o.ok).length }; });

  // Lässt es mit der Zeit nach? Minuten seit Beginn der Session (Pause über 30 Min. = neue Session)
  function stamina(darts) {
    const out = [[0, 10], [10, 20], [20, 30], [30, 1e9]].map(([a, b]) => ({ a, b, l: [] })); let start = 0, last = -1e12;
    darts.forEach(d => { if (d.at - last > 30 * 6e4) start = d.at; last = d.at; if (d.off == null) return; const m = (d.at - start) / 6e4; out.find(o => m < o.b).l.push(Math.min(d.off, 120)); });
    return out.map(({ a, b, l }) => ({ a, b, n: l.length, off: l.length ? mean(l) : null })).filter(o => o.n >= 20);
  }

  /* ---------- Was soll ich heute üben? ---------- */
  const NEED = 60;
  const list = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1] : l[0];
  const mm = v => Math.round(v) + ' mm';
  // Blöcke: { title, why, mode, opts, watch: Felder, die man danach vergleicht }
  function plan(data) {
    const d = data.darts.slice(-500), n = d.length;
    if (n < NEED) return { first: true, n, blocks: [
      { title: 'Zufallsfelder, 10 Aufnahmen', why: 'So lerne ich dich über Einzel, Doppel und Triple kennen.', mode: 'rand', opts: { type: 'mix', per: 3, n: 10 }, watch: [] },
      { title: 'Bob’s 27', why: 'Zeigt, welche Doppel dir liegen.', mode: 'bob', opts: {}, watch: [] },
      { title: 'Scoring-Drill auf T20', why: 'Damit kenne ich deine Streuung beim Punkten.', mode: 'drill', opts: { aim: 'T20', n: 10 }, watch: [] }] };
    const fs = fields(d), of = t => fs.filter(f => f.type === t && f.off != null), offs = t => { const l = of(t), m = l.reduce((s, f) => s + f.m, 0); return m ? l.reduce((s, f) => s + f.sum, 0) / m : null; };
    const D = offs('D'), T = offs('T'), nd = of('D').reduce((s, f) => s + f.n, 0), out = [];
    // Felder mit wenigen Darts werden zum Schnitt hin gerechnet, sonst gewinnt der Zufall
    const worst = (t, avg) => of(t).filter(f => f.n >= 4).map(f => ({ ...f, s: (f.sum + 8 * avg) / (f.m + 8) })).sort((a, b) => b.s - a.s);
    const say = f => `${f.key}: im Schnitt ${mm(f.off)} daneben, ${f.hit} von ${f.n} getroffen`;
    if (nd < 30) out.push({ s: 1e3, title: 'Doppel D20, D16 und D8', why: `Doppel kommen zu kurz: nur ${nd} von deinen letzten ${n} Darts.`, mode: 'rand', opts: { fields: ['D20', 'D16', 'D8'], per: 3, n: 12 }, watch: ['D20', 'D16', 'D8'] });
    else {
      const w = worst('D', D).slice(0, 2), k = w.map(f => f.key);
      out.push({ s: D, title: `Doppel ${list(k)}`, why: `Hier streust du am meisten. ${w.map(say).join('. ')}.`, mode: 'rand', opts: { fields: k, per: 3, n: 10 }, watch: k });
    }
    const main = of('T').sort((a, b) => b.n - a.n)[0];
    if (main) {
      const w = main.n >= 20 ? main : worst('T', T)[0] || main, drill = ['T20', 'T19', 'T18'].includes(w.key);
      out.push({ s: T, title: `Scoring auf ${w.key}`, why: say(w) + '.', mode: drill ? 'drill' : 'rand', opts: drill ? { aim: w.key, n: 10 } : { fields: [w.key], per: 3, n: 10 }, watch: [w.key] });
    } else out.push({ s: 900, title: 'Scoring auf T20', why: 'Dazu habe ich noch keine Darts von dir.', mode: 'drill', opts: { aim: 'T20', n: 10 }, watch: ['T20'] });
    out.sort((a, b) => b.s - a.s);
    const c = checkouts(data.outs.slice(-150)), weak = c.filter(x => x.n >= 6 && x.b <= 120).sort((a, b) => a.ok / a.n - b.ok / b.n)[0], all = data.outs.length;
    const max = weak && weak.a > 80 ? 120 : 80;
    out.push({ title: `Checkouts 40 bis ${max}`, why: weak ? `Rest ${weak.a} bis ${weak.b}: ${weak.ok} von ${weak.n} ausgecheckt.` : all ? `Erst ${all} ${all === 1 ? 'Versuch' : 'Versuche'} gespeichert, hier lohnt sich mehr.` : 'Noch keine Versuche gespeichert.', mode: 'co', opts: { max, n: 10 }, watch: [] });
    const st = stamina(d), late = st[st.length - 1], tired = st.length > 1 && late.off > st[0].off * 1.15;
    return { n, blocks: out, pause: tired ? `Nach ${late.a} Minuten wirst du ungenauer (${mm(st[0].off)} → ${mm(late.off)}). Mach dann eine kurze Pause.` : '' };
  }
  // Wie steht es um die geübten Felder seit dem Plan?
  function progress(data, p) {
    if (!p || !p.watch || !p.watch.length) return [];
    const a = fields(data.darts.filter(d => d.at < p.at).slice(-500)), b = fields(data.darts.filter(d => d.at >= p.at));
    return p.watch.map(k => ({ key: k, was: a.find(f => f.key === k), now: b.find(f => f.key === k) })).filter(x => x.now && x.now.m >= 9 && x.was && x.was.m >= 4);
  }

  return { DAY, NEED, okField, read, since, LINES, line, fields, checkouts, stamina, plan, progress };
})();
