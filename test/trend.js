// jsc js/board.js js/modes.js js/stats.js js/trend.js test/trend.js
let bad = 0, n = 0; const ok = (c, t) => { n++; if (!c) { bad++; print('FALSCH', t); } };
const nd = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
// Simulierte Wochen: sig(Ziel, Tag) = Streuung in mm
function weeks(days, sig, per = 12) {
  const turns = [], games = [], t0 = Date.parse('2026-10-01T19:00:00');
  for (let d = 0; d < days; d++) for (const [m, aims] of [['rand', ['D16', 'D20', 'D8']], ['drill', ['T20']]]) {
    const id = t0 + d * 864e5 + (m === 'drill' ? 9e5 : 0), ids = [];
    for (let i = 0; i < per; i++) { const a = aims[i % aims.length], [x, y] = Stats.center(a), s = sig(a, d), tid = id + i * 3e4; ids.push(tid);
      turns.push({ id: tid, at: new Date(tid).toISOString(), mode: m, player: 'me', closed: true, darts: [0, 1, 2].map(() => { const u = x + s * nd(), v = y + s * nd(); return { aim: a, x: u, y: v, field: Board.score(u, v).label }; }) }); }
    games.push({ id, mode: m, opts: {}, players: [{ id: 'me', name: 'Ich' }], turns: ids });
  }
  return { turns, games };
}
const L = id => Trend.LINES.find(l => l.id === id), run = (days, sig) => { const w = weeks(days, sig); return Trend.read(w.turns, w.games, 'me'); };
// Verlauf: besser, schlechter, gleich
let c = [0, 0, 0]; for (let i = 0; i < 60; i++) c[Trend.line(L('off'), run(12, () => 22)).move.dir + 1]++; ok(c[1] > 50, 'gleich bleibt meist gleich ' + c);
ok(Trend.line(L('off'), run(12, (a, d) => 30 - d)).move.dir === 1, 'besser'); ok(Trend.line(L('off'), run(12, (a, d) => 18 + d)).move.dir === -1, 'schlechter');
let r = Trend.line(L('off'), run(30, () => 20)); ok(r.week && r.pts.length >= 4 && r.pts.length <= 6, 'ab 15 Tagen pro Woche ' + r.pts.length);
ok(Math.abs(r.v - 20 * 1.2533) < 1.5, 'Abstand ' + r.v);
// Plan findet das schwache Doppel
let hit = 0; for (let i = 0; i < 40; i++) { const p = Trend.plan(run(5, a => a === 'D8' ? 38 : 20)); if (p.blocks[0].watch[0] === 'D8') hit++; } ok(hit >= 38, 'schwaches Doppel ' + hit);
let p = Trend.plan(run(5, a => a === 'T20' ? 45 : 18)); ok(p.blocks[0].mode === 'drill' && p.blocks[0].watch[0] === 'T20', 'Scoring zuerst');
ok(Trend.plan({ darts: [], turns501: [], outs: [] }).first, 'ohne Daten');
for (const b of p.blocks) { const M = Modes.LIST[b.mode], o = M.prepare ? M.prepare(b.opts) : b.opts; ok(!/undefined|NaN/.test(b.why + b.title + JSON.stringify(Modes.replay({ mode: b.mode, opts: o, players: [{ id: 'me', name: 'Ich' }], turns: [] }).show)), 'startbar ' + b.title); }
// Fortschritt seit dem Plan
const d = run(10, (a, k) => a === 'D16' && k > 4 ? 12 : 30), pr = Trend.progress(d, { at: Date.parse('2026-10-06T00:00:00'), watch: ['D16'] })[0]; ok(pr && pr.was.off > pr.now.off + 12, 'Fortschritt');
// 501: Average und Checkouts, mit Überwerfen und Gegenspieler
const T = (id, player, s) => ({ id, at: new Date(id).toISOString(), mode: 'x01', player, closed: true, darts: s.split(' ').map(f => ({ field: f, aim: null, x: null, y: null })) });
const ts = [T(1, 'me', 'T20 T20 T20'), T(2, 'p', '20 20 20'), T(3, 'me', 'T20 T20 T20'), T(4, 'p', '20'), T(5, 'me', 'T20 T20 T20'), T(6, 'p', '1 1 1'), T(7, 'me', 'T19 D12')];
const g = { id: 1, mode: 'x01', opts: { bo: 1 }, players: [{ id: 'me', name: 'A', start: 501 }, { id: 'p', name: 'B', start: 501 }], turns: [1, 2, 3, 4, 5, 6, 7] };
const x = Trend.read(ts, [g], 'me'); ok(x.turns501.map(t => t.v).join() === '180,180,0,81' || x.turns501.map(t => t.v).join() === '180,180,0,0', 'Punkte ' + x.turns501.map(t => t.v));
ok(x.outs.length === 2 && x.outs[0].from === 141, 'Checkouts ' + JSON.stringify(x.outs));
const g2 = { ...g, turns: [1, 2, 3, 4, 8] }, x2 = Trend.read([...ts, T(8, 'me', 'T20 T19 D12')], [g2], 'me'); ok(x2.outs[0].ok && Math.abs(Trend.line(L('avg'), x2).v - 167) < 0.01, '9-Darter 167');
// Halve-It: beliebiges Doppel, Zahl
const h = Trend.read([{ id: 1, at: new Date(1).toISOString(), mode: 'halve', player: 'me', closed: true, darts: [{ goal: '15', aim: 'T15', field: '15', x: 1, y: 1 }, { goal: '*D', aim: 'D7', field: 'D7', x: 1, y: 1 }, { goal: 'Bull', aim: 'Bull', field: '25', x: 1, y: 1 }] }], [], 'me');
ok(h.darts.every(q => q.hit) && h.darts.map(q => q.key).join() === '15,D7,Bull', 'Halve ' + JSON.stringify(h.darts));
// Müde
const w = weeks(3, () => 1); let day0 = 0; const tired = Array.from({ length: 200 }, (_, i) => ({ at: i * 12e3, off: i < 100 ? 20 : 40 })); const s = Trend.stamina(tired); ok(s.length >= 3 && s[s.length - 1].off > s[0].off * 1.5, 'Ausdauer');
print(bad ? bad + ' falsch' : `Alle ${n} Prüfungen ok`);
