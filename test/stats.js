// jsc js/board.js js/modes.js js/stats.js test/stats.js
let bad = 0, n = 0; const ok = (c, t) => { n++; if (!c) { bad++; print('FALSCH', t); } };
for (const l of ['T20', 'D5', '7', 'Bull', 'T3', 'D11']) ok(Board.score(...Stats.center(l)).label === l, 'Mitte ' + l);
// 4000 Zufallsdarts mit bekannter Abweichung (-8/+5) und Streuung (12 quer, 24 hoch) auf T20
const nd = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random()), c = Stats.center('T20'), darts = [];
for (let i = 0; i < 4000; i++) darts.push({ x: c[0] - 8 + 12 * nd(), y: c[1] + 5 + 24 * nd() });
const S = (mode, ds, aims) => Stats.collect({ mode, turns: [{ darts: ds }] }, [{ p: 0, aims }], 0);
const r = S('drill', darts, darts.map(() => 'T20')), m = Stats.measure(r.darts), e = m.ell;
ok(Math.abs(m.mx + 8) < 1 && Math.abs(m.my - 5) < 1.5, 'Abweichung ' + m.mx + ' ' + m.my);
ok(Math.abs(e.a - 1.48 * 24) < 2 && Math.abs(e.b - 1.48 * 12) < 1.2 && Math.abs(Math.abs(e.rot) - Math.PI / 2) < 0.1, 'Ellipse ' + JSON.stringify(e));
const inside = r.darts.filter(d => { const x = d.dx - m.mx, y = d.dy - m.my, u = x * Math.cos(e.rot) + y * Math.sin(e.rot), v = -x * Math.sin(e.rot) + y * Math.cos(e.rot); return (u / e.a) ** 2 + (v / e.b) ** 2 < 1; }).length / 4000;
ok(Math.abs(inside - 0.667) < 0.03, 'zwei Drittel: ' + inside);
ok(Stats.drift({ mx: -8.2, my: 5.1 }) === '8 mm links, 5 mm tief' && Stats.drift({ mx: 3, my: -4 }) === '3 mm rechts, 4 mm hoch', 'Richtung');
const at = l => { const [x, y] = Stats.center(l); return { x, y }; };
let q = S('x01', [at('T19'), at('3'), { f: {}, x: null }, { bounce: true }], ['T20', 'D16', 'T20', 'T20']);
ok(q.darts[0].aim === 'T19' && q.darts[0].hit && q.darts.length === 2 && q.blind === 2, 'Ziel geschätzt');
q = S('x01', [at('D6')], ['D16']); ok(q.darts[0].aim === null, 'klar woanders hin');
q = S('drill', [at('T19')], ['T20']); ok(q.darts[0].aim === 'T20' && !q.darts[0].hit, 'Drill: Ziel fest');
q = S('clock', [at('T7'), at('D7')], ['7', '7']); ok(q.darts.every(d => d.hit), 'Clock: jedes 7er-Feld zählt');
ok(Stats.measure(q.darts) === null, 'zu wenige Darts');
// Ganze Aufnahme um ein anderes Triple; Checkout-Weg bleibt
const near = (l, dx, dy) => { const [x, y] = Stats.center(l); return { x: x + dx, y: y + dy }; }, A = (ds, aims, free) => Stats.aimsOf('x01', ds, { aims, free }).join();
ok(A([near('T19', 12, 5), near('T19', -15, 20), near('T19', 5, -25)], ['T20', 'T20', 'T20'], [true, true, true]) === 'T19,T19,T19', 'klar um T19');
ok(A([near('T20', 30, 5), near('T20', -25, 10), near('T20', 5, -25)], ['T20', 'T20', 'T20'], [true, true, true]) === 'T20,T20,T20', 'gestreut um T20');
ok(A([near('T20', 5, 5), near('T19', 3, 3)], ['T20', 'T20'], [true, true]) === 'T20,', 'ein Dart woanders');
ok(A([near('D16', 5, 5)], ['D16'], [false]) === 'D16', 'Checkout');
// Hinweise: klare Fehler finden, ohne Fehler still bleiben
const game = (n, f) => Array.from({ length: n }, (_, i) => { const [dx, dy] = f(i, i / n); return { aim: 'T20', dx, dy, k: i % 3, hit: false }; });
const share = (n, f, re) => { let c = 0; for (let i = 0; i < 300; i++) if (Stats.tips(game(n, f)).some(t => re.test(t.text))) c++; return c / 300; };
const g0 = s => [s * nd(), s * nd()];
const quote = { ohne: 1 - share(30, () => g0(20), /gleichmässig/), rechts: share(30, () => { const [a, b] = g0(18); return [a + 14, b]; }, /rechts/), links: share(30, () => { const [a, b] = g0(18); return [a + 14, b]; }, /links/),
  unten: share(30, () => { const [a, b] = g0(18); return [a, b + 12]; }, /unter dem Triple/), muede: share(45, (i, t) => g0(10 + 20 * t), /gegen Ende grösser/), dritter: share(60, i => g0(i % 3 === 2 ? 32 : 14), /dritter Dart/), hoehe: share(30, () => [10 * nd(), 24 * nd()], /in der Höhe/) };
print(JSON.stringify(quote));
ok(quote.ohne < 0.15 && quote.links === 0 && quote.rechts > 0.85 && quote.unten > 0.75 && quote.muede > 0.6 && quote.dritter > 0.8 && quote.hoehe > 0.85, 'Hinweise');
ok(Stats.tips(game(8, () => [20, 0])).length === 0, 'zu wenige für Hinweise');
q = S('halve', [at('15'), at('D7'), near('T19', 6, 0)], ['15', '*D', '19']);
ok(q.darts.map(d => d.aim).join() === 'T15,D7,T19' && q.darts.every(d => d.hit), 'Halve: Ziele');
ok(JSON.stringify(Stats.groups('halve', q.darts).map(g => g.slice(0, 3))) === '[["15",1,1],["Doppel",1,1],["19",1,1]]', 'Gruppen Halve');
ok(Stats.groups('rand', S('rand', [at('D7'), at('3'), at('T4')], ['D7', 'D7', 'T4']).darts).map(g => g.slice(0, 3).join(':')).join() === 'Doppel:1:2,Triple:1:1', 'Gruppen Feldtyp');
print(bad ? bad + ' falsch' : `Alle ${n} Prüfungen ok`);
