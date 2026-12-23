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
// Zufallsspiele: nichts darf abstürzen oder hängen, Reste bleiben gültig
for (let g = 0; g < 400; g++) for (const m of Object.keys(Modes.LIST)) {
  const o = m === 'co' ? Modes.LIST.co.prepare({ max: 170, n: 5 }) : { bo: 3, aim: 'T20', n: 5, type: ['alle', 'D', 'T'][g % 3] }, turns = [];
  for (let k = 0; k < 25; k++) turns.push(T([...Array(Math.floor(Math.random() * 4))].map(() => Math.random() < 0.2 ? '0' : all[Math.floor(Math.random() * 62)]).join(' '), k < 24));
  const q = play(m, o, turns, P(301, 501)); if (m === 'x01') q.st.pl.forEach(p => { if (p.rest < 0 || p.rest === 1) eq(p.rest, 'gültig', 'Rest'); });
  if (/undefined|NaN/.test(JSON.stringify([q.show, q.result]))) eq('undefined', '', m);
}
print(bad ? bad + ' von ' + n + ' falsch' : 'Alle ' + n + ' Prüfungen ok');
