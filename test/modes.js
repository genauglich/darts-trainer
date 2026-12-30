// Regeln prüfen: jsc js/modes.js test/modes.js
let bad = 0, n = 0;
const eq = (a, b, t) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FALSCH', t, 'ist', JSON.stringify(a), 'soll', JSON.stringify(b)); } };
const { route, parse, OUT } = Modes;
// Jeder Weg muss aufgehen, mit einem Doppel enden, und nichts Mögliches darf fehlen
const all = ['25', 'Bull']; for (let i = 1; i <= 20; i++) all.push('' + i, 'D' + i, 'T' + i);
const vals = [...new Set(all.map(l => parse(l).value))], dbl = all.filter(l => parse(l).mult === 2).map(l => parse(l).value);
const can = (r, k) => dbl.includes(r) || (k > 1 && vals.some(v => r - v > 1 && can(r - v, k - 1)));
for (let r = 2; r <= 180; r++) for (let k = 1; k <= 3; k++) {
  const w = route(r, k); eq(!!w, can(r, k), `Weg ${r} mit ${k}`);
  if (w) { eq(w.reduce((s, l) => s + parse(l).value, 0), r, 'Summe ' + r); eq(parse(w[w.length - 1]).mult, 2, 'Doppel ' + r); eq(w.every(l => all.includes(l)), true, 'Felder ' + r); }
}
const T = (s, closed = true) => ({ closed, darts: s ? s.split(' ').map(parse) : [] });
const play = (mode, opts, turns, players) => Modes.replay({ mode, opts, players, turns: turns.map(t => typeof t === 'string' ? T(t) : t) });
const P = (...s) => s.map((start, i) => ({ id: i ? 'p' + i : 'me', name: 'S' + i, start }));
let r;
// 501 solo: 9-Darter
r = play('x01', { bo: 3 }, ['T20 T20 T20', 'T20 T20 T20', 'T20 T19 D12'], P(501)); eq([r.done, r.st.pl[0].darts, r.result.big, r.result.short], [true, 9, '9 Darts', 'Schnitt 167,0'], '9-Darter');
r = play('x01', { bo: 1 }, ['T20 T20 T20', 'T20 T20 T20', T('T20 T19', false)], P(501)); eq([r.show.big, r.show.text, r.n, r.info[2].aims], [24, 'D12', 2, ['T20', 'T19']], 'Vorschlag');
// Überworfen: zu viel, Rest 1, 0 ohne Doppel; 0 mit Bull geht
for (const [d, rest, over] of [['20 20', 41, true], ['20 T7', 41, true], ['1 20 20', 41, true], ['1 D20', 0, true], ['9 16 15', 41, true], ['1 20 D10', 0, true]]) {
  r = play('x01', { bo: 1 }, [T(d, false)], P(41)); eq([r.show.big, r.info[0].over], [rest, over], 'Wurf ' + d + ' auf 41');
}
r = play('x01', { bo: 1 }, ['Bull'], P(50)); eq([r.done, r.st.pl[0].darts], [true, 1], 'Bull checkt');
r = play('x01', { bo: 1 }, ['25 25'], P(50)); eq([r.done, r.show.big], [false, 50], '25 25 checkt nicht');
r = play('x01', { bo: 1 }, ['20'], P(501)); eq([r.st.pl[0].darts, r.show.big], [3, 481], 'fehlende Darts zählen');
// Mehrspieler: Reihenfolge, Legs, Anwurf wechselt, eigene Startpunkte
r = play('x01', { bo: 3 }, ['T20 T20 T20', '20 20 20'], P(501, 301, 301)); eq([r.st.p, r.show.name, r.show.tiles.map(t => t.big)], [2, 'S2', [321, 241, 301]], '3 Spieler');
r = play('x01', { bo: 3 }, ['D20'], P(40, 40)); eq([r.done, r.st.p, r.show.tiles.map(t => [t.big, t.legs])], [false, 1, [[40, 1], [40, 0]]], 'Leg 1, Anwurf wechselt');
r = play('x01', { bo: 3 }, ['D20', '1 1 1', 'D20'], P(40, 40)); eq([r.done, r.result.title, r.result.big], [true, 'S0 gewinnt', '2 : 0'], 'Match');
r = play('x01', { bo: 3 }, ['D20', 'D20', 'D20'], P(40, 40)); eq([r.done, r.st.winner], [true, 0], 'Drittes Leg wirft wieder der Erste an');
r = play('x01', { bo: 1 }, ['20', T('20', false)], P(40, 40)); eq([r.info[1].p, r.show.big], [1, 20], 'offene Aufnahme');
// Drill
r = play('drill', { aim: 'T20', n: 2 }, ['T20 20 5', '1 T20 T20']); eq([r.done, r.st.points, r.st.hits, r.result.big], [true, 206, 3, 'Schnitt 103,0'], 'Drill');
// Bob's 27
r = play('bob', {}, ['D1 1 D1', '2 2 2']); eq([r.show.big, r.show.text], [27, 'D3'], 'Bob: 27+4-4');
r = play('bob', {}, ['', '', '', '', '']); eq([r.done, r.st.score, r.result.title], [true, -3, 'Schluss bei D5'], 'Bob: 5x nichts');
r = play('bob', {}, [...Array(20)].map((_, i) => 'D' + (i + 1)).concat('Bull Bull 25')); eq([r.done, r.st.score, r.result.title], [true, 27 + 420 + 100, 'Durchgespielt!'], 'Bob: alles');
r = play('bob', {}, [...Array(20)].map((_, i) => `D${i + 1} D${i + 1} D${i + 1}`).concat('Bull Bull Bull')); eq(r.st.score, 1437, 'Bob: Maximum');
// Around the Clock
r = play('clock', { type: 'alle' }, ['1 D2 T3', '5 4 5']); eq([r.st.i, r.show.text, r.show.big], [5, '6', 6], 'Clock alle');
r = play('clock', { type: 'D' }, ['1 D1 D2']); eq(r.show.text, 'D3', 'Clock Doppel');
const run = t => ['1 2 3', '4 5 6', '7 8 9', '10 11 12', '13 14 15', '16 17 18'].map(s => s.split(' ').map(x => t + x).join(' '));
r = play('clock', { type: 'T' }, [...run('T'), 'T19 T20 25']); eq([r.done, r.st.darts], [true, 21], 'Clock Triple');
r = play('clock', { type: 'D' }, [...run('D'), 'D19 D20 25', '25 Bull']); eq([r.done, r.st.darts], [true, 23], 'Clock Doppel braucht Bull');
// 121
r = play('c121', {}, ['T20 T11 D14']); eq([r.show.big, r.st.high], [122, 121], '121 geschafft');
r = play('c121', {}, ['20 20 20', '1 1 1', '1 1 1']); eq([r.show.big, r.st.tries, r.st.v], [121, 1, 0], '121 nicht geschafft');
r = play('c121', {}, ['20 20 20', T('19', false)]); eq([r.show.big, r.show.text], [42, '10 D16'], '121 zweite Aufnahme');
// Checkout-Trainer
r = play('co', { seq: [100, 41] }, ['T20 D20', '1 20 D20']); eq([r.done, r.st.outs, r.st.firsts, r.info[0].note], [true, 1, 1, 'Geschafft! Empfohlen: T20 D20'], 'Checkout-Trainer');
for (const max of [80, 120, 170]) { const s = Modes.LIST.co.prepare({ max, n: 20 }).seq; eq(s.length === 20 && s.every(x => x >= 40 && x <= max && route(x)), true, 'Aufgaben'); }
// Ohne Double Out: Wege gehen auf, nichts Mögliches fehlt
const can1 = (r, k) => vals.includes(r) || (k > 1 && vals.some(v => r - v > 0 && can1(r - v, k - 1)));
for (let r = 1; r <= 181; r++) for (let k = 1; k <= 3; k++) { const w = route(r, k, false); eq(!!w, can1(r, k), `Single-Weg ${r} mit ${k}`); if (w) eq(w.reduce((s, l) => s + parse(l).value, 0), r, 'Single-Summe ' + r); }
eq([route(20, 3, false), route(26, 3, false), route(60, 3, false)], [['20'], ['D13'], ['T20']], 'Single-Wege');
const Q = [{ id: 'me', name: 'A', start: 41, dbl: false }, { id: 'p', name: 'B', start: 41, aim: 'T19' }];
r = play('x01', { bo: 1 }, ['20 20 1'], Q); eq([r.done, r.st.winner], [true, 0], 'Single Out checkt mit 1');
r = play('x01', { bo: 1 }, ['20 20', '20 20 1'], Q); eq([r.show.tiles.map(t => t.big), r.info[1].note], [[1, 41], 'Überworfen'], 'Rest 1 gilt nur ohne Double Out');
r = play('x01', { bo: 1 }, ['20'], [Q[1], Q[0]].map(p => ({ ...p, start: 501 }))); eq([r.info[0].aims, r.info[0].free], [['T19'], [true]], 'Eigenes Ziel');
// Ziel von Hand: 40 über 20 D10
r = Modes.replay({ mode: 'x01', opts: { bo: 1 }, players: P(40), turns: [], picks: { '0:0': '20' } }); eq([r.show.aim, r.show.text], ['20', '20 D10'], 'Ziel gewählt');
r = Modes.replay({ mode: 'x01', opts: { bo: 1 }, players: P(40), turns: [T('20', false)], picks: { '0:0': '20' } }); eq([r.info[0].aims, r.info[0].free, r.show.aim], [['20'], [false], 'D10'], 'danach normal weiter');
for (let x = 2; x <= 170; x++) for (const d of [true, false]) for (const k of [1, 2, 3]) for (const l of Modes.choices(x, k, d, 'T20')) if (route(x, k, d)) { const v = parse(l), q = x - v.value; eq(q === 0 ? v.mult === 2 || !d : !!route(q, k - 1, d), true, `Auswahl ${x} ${l}`); }
// Ausbullen
const at = (x, y) => ({ closed: true, darts: [{ f: parse(Math.hypot(x, y) < 6.35 ? 'Bull' : Math.hypot(x, y) < 16 ? '25' : '20'), x, y }] }), miss = { closed: true, darts: [{ f: parse('0'), bounce: true }] }, none = { closed: true, darts: [] };
const bull = (n, ...t) => Modes.replay({ mode: 'bull', opts: {}, players: P(...Array(n).fill(501)), turns: t }, d => d.f);
r = bull(3, at(0, 30), at(10, 0), at(0, -50)); eq([r.done, r.st.winner, r.result.rows.map(x => x[1])], [true, 1, ['30 mm', '10 mm', '50 mm']], 'Ausbullen');
r = bull(2, at(0, 5), at(1, 0)); eq([r.done, r.show.tie, r.show.name], [false, true, 'S0'], 'Beide im Bull: nochmals');
r = bull(3, at(0, 3), at(80, 0), at(1, 0), at(0, 40), at(0, 20)); eq([r.done, r.st.winner], [true, 2], 'Stechen nur unter den Besten');
r = bull(2, miss, at(0, 160)); eq([r.done, r.st.winner], [true, 1], 'Abpraller ist am weitesten');
r = bull(2, miss, none); eq(r.done, false, 'beide daneben: nochmals');
r = bull(2, at(0, 30), at(0, 31)); eq(r.done, false, 'unter 2 mm: nochmals');
// Halve-It
const H = (n, start, ...t) => play('halve', { seq: Modes.HALVE, start }, t, P(...Array(n).fill(0)));
r = H(1, 40, '15 T15 1', '1 1 1', '5 D5 20'); eq([r.show.big, r.st.pl[0].halves, r.st.i], [60, 1, 3], 'Halve: 40+60=100, 50, +10');
r = H(1, 41, '1 1 1'); eq(r.show.big, 20, 'abgerundet');
r = H(1, 40, '15', '16', 'Bull', 'D17', '18', 'T1 20 20', '19', '20', '25 Bull'); eq([r.done, r.st.pl[0].score, r.st.pl[0].halves], [true, 40 + 15 + 16 + 50 + 34 + 18 + 3 + 19 + 20 + 75, 0], 'Halve ganz');
r = H(2, 40, '15', '', '16'); eq([r.st.p, r.show.tiles.map(t => t.big), r.info[1].note], [1, [71, 20], 'Halbiert auf 20'], 'Halve zu zweit');
r = play('halve', { seq: ['T20', 'D16'], start: 0 }, ['20 T20 T20', 'D16 16'], P(0)); eq(r.result.big, '152 Punkte', 'Halve eigene Liste');
for (let i = 0; i < 50; i++) { const s = Modes.LIST.halve.prepare({ list: 'rnd', start: 40 }).seq; eq([s.length, s[8], s.every(l => l[0] === '*' || all.includes(l))], [9, 'Bull', true], 'Zufallsliste'); }
// Zufallsfelder
r = play('rand', { seq: ['D16', '7'], per: 3, n: 2 }, ['D16 16 D16', '7 T7 8']); eq([r.done, r.st.hits, r.st.by], [true, 4, { Doppel: [2, 3], Einzel: [2, 3] }], 'Zufallsfelder');
r = play('rand', { seq: ['D16', '7', 'T3'], per: 1, n: 1 }, [T('D16 3', false)]); eq([r.show.aim, r.info[0].aims, r.st.hits], ['T3', ['D16', '7'], 1], 'jeder Dart ein Feld');
for (const type of ['mix', 'E', 'D', 'T']) for (const per of [1, 3]) { const s = Modes.LIST.rand.prepare({ type, per, n: 10 }).seq; eq([s.length, s.every(l => all.includes(l))], [per === 1 ? 30 : 10, true], 'Feldliste'); }
// Zufallsspiele: nichts darf abstürzen oder hängen, Reste bleiben gültig
for (let g = 0; g < 400; g++) for (const m of Object.keys(Modes.LIST)) {
  if (m === 'bull') continue;
  const o = Modes.LIST[m].prepare ? Modes.LIST[m].prepare({ max: 170, n: 5, type: 'mix', per: g % 2 ? 1 : 3, list: 'rnd', start: 40 }) : { bo: 3, aim: 'T20', n: 5, type: ['alle', 'D', 'T'][g % 3] }, turns = [];
  for (let k = 0; k < 25; k++) turns.push(T([...Array(Math.floor(Math.random() * 4))].map(() => Math.random() < 0.2 ? '0' : all[Math.floor(Math.random() * 62)]).join(' '), k < 24));
  const q = play(m, o, turns, P(301, 501)); if (m === 'x01') q.st.pl.forEach(p => { if (p.rest < 0 || p.rest === 1) eq(p.rest, 'gültig', 'Rest'); });
  if (/undefined|NaN/.test(JSON.stringify([q.show, q.result]))) eq('undefined', '', m);
}
print(bad ? bad + ' von ' + n + ' falsch' : 'Alle ' + n + ' Prüfungen ok');
