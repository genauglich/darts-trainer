'use strict';
// Spielregeln. Ein Spiel wird immer aus allen Aufnahmen neu durchgerechnet, darum wirken Korrekturen sofort richtig.
const Modes = (() => {
  // Übliche Checkout-Wege (Double Out)
  const OUT = {};
  (`170 T20 T20 Bull|167 T20 T19 Bull|164 T20 T18 Bull|161 T20 T17 Bull|160 T20 T20 D20|158 T20 T20 D19|157 T20 T19 D20|156 T20 T20 D18|155 T20 T19 D19|154 T20 T18 D20|` +
   `153 T20 T19 D18|152 T20 T20 D16|151 T20 T17 D20|150 T20 T18 D18|149 T20 T19 D16|148 T20 T20 D14|147 T20 T17 D18|146 T20 T18 D16|145 T20 T19 D14|144 T20 T20 D12|` +
   `143 T20 T17 D16|142 T20 T14 D20|141 T20 T19 D12|140 T20 T20 D10|139 T20 T13 D20|138 T20 T18 D12|137 T20 T19 D10|136 T20 T20 D8|135 T20 T17 D12|134 T20 T14 D16|` +
   `133 T20 T19 D8|132 T20 T16 D12|131 T20 T13 D16|130 T20 T20 D5|129 T19 T16 D12|128 T18 T14 D16|127 T20 T17 D8|126 T19 T19 D6|125 T20 T19 D4|124 T20 T16 D8|` +
   `123 T19 T16 D9|122 T18 T18 D7|121 T20 T11 D14|120 T20 20 D20|119 T19 T12 D13|118 T20 18 D20|117 T20 17 D20|116 T20 16 D20|115 T20 15 D20|114 T20 14 D20|` +
   `113 T20 13 D20|112 T20 20 D16|111 T20 19 D16|110 T20 10 D20|109 T20 9 D20|108 T20 16 D16|107 T19 10 D20|106 T20 6 D20|105 T20 5 D20|104 T18 10 D20|103 T19 6 D20|` +
   `102 T20 10 D16|101 T17 10 D20|100 T20 D20|99 T19 10 D16|98 T20 D19|97 T19 D20|96 T20 D18|95 T19 D19|94 T18 D20|93 T19 D18|92 T20 D16|91 T17 D20|90 T18 D18|` +
   `89 T19 D16|88 T20 D14|87 T17 D18|86 T18 D16|85 T15 D20|84 T20 D12|83 T17 D16|82 T14 D20|81 T19 D12|80 T20 D10|79 T13 D20|78 T18 D12|77 T19 D10|76 T20 D8|75 T17 D12|` +
   `74 T14 D16|73 T19 D8|72 T16 D12|71 T13 D16|70 T18 D8|69 T19 D6|68 T20 D4|67 T17 D8|66 T10 D18|65 T19 D4|64 T16 D8|63 T13 D12|62 T10 D16|61 T15 D8|60 20 D20|` +
   `59 19 D20|58 18 D20|57 17 D20|56 16 D20|55 15 D20|54 14 D20|53 13 D20|52 12 D20|51 11 D20|50 10 D20|49 9 D20|48 16 D16|47 15 D16|46 6 D20|45 13 D16|44 12 D16|` +
   `43 11 D16|42 10 D16|41 9 D16|39 7 D16|37 5 D16|35 3 D16|33 1 D16|31 15 D8|29 13 D8|27 11 D8|25 9 D8|23 7 D8|21 5 D8|19 3 D8|17 1 D8|15 7 D4|13 5 D4|11 3 D4|9 1 D4|7 3 D2|5 1 D2|3 1 D1`)
    .split('|').forEach(s => { const [n, ...r] = s.split(' '); OUT[n] = r; });
  for (let d = 1; d <= 20; d++) OUT[d * 2] = ['D' + d];
  const TWO = { 110: ['T20', 'Bull'], 107: ['T19', 'Bull'], 104: ['T18', 'Bull'], 101: ['T17', 'Bull'] };

  // Weg zum Auschecken mit höchstens n Darts, sonst null
  function route(rest, n = 3, dbl = true) {
    if (!dbl) return single(rest, n);
    if (n === 1 && rest === 50) return ['Bull'];
    if (n === 2 && TWO[rest]) return TWO[rest];
    return OUT[rest] && OUT[rest].length <= n ? OUT[rest] : null;
  }
  const nextAim = (rest, n, dbl, score) => (route(rest, n, dbl) || (dbl !== false && OUT[rest]) || [score || 'T20'])[0];

  // Ohne Double Out: so wenige Darts wie möglich, dabei lieber grosse Felder
  const COST = [['25', 25, 2], ['Bull', 50, 4]], memo = {};
  for (let i = 20; i; i--) COST.push(['' + i, i, 1], ['D' + i, 2 * i, 3], ['T' + i, 3 * i, 3.2]);
  function single(rest, n) {
    if (rest < 1 || n < 1 || rest > 60 * n) return null;
    const key = rest + '/' + n; if (key in memo) return memo[key];
    for (let k = 1; k <= n; k++) { const w = exact(rest, k); if (w) return (memo[key] = w.way); }
    return (memo[key] = null);
  }
  const part = {};
  function exact(rest, k) {                            // günstigster Weg mit genau k Darts
    const key = rest + ':' + k; if (key in part) return part[key];
    let top = null;
    for (const [l, v, c] of COST) {
      if (k === 1 ? v !== rest : v >= rest) continue;
      const next = k > 1 ? exact(rest - v, k - 1) : { way: [], cost: 0 }; if (!next) continue;
      const cost = c + next.cost - v / 1000 * k;       // gleich gut: zuerst die grosse Zahl
      if (!top || cost < top.cost) top = { way: [l, ...next.way], cost };
    }
    return (part[key] = top);
  }
  // Womit kann man hier sinnvoll beginnen? Für «Ziel ändern»
  function choices(rest, n, dbl, score) {
    const w = route(rest, n, dbl), big = ['T20', 'T19', 'T18', 'T17', 'T16', 'T15'];
    if (!w) return [...new Set([score || 'T20', ...big, 'Bull'])];
    const ok = l => { const v = parse(l), r = rest - v.value; return r === 0 ? v.mult === 2 || !dbl : r > 0 && n > 1 && !!route(r, n - 1, dbl); };
    const rest2 = [...big, 'Bull', '20', '19', '18', '17', '16', '15', '14', '13', '12', '11', '10', '9', '8', '7', '6', '5', '4', '3', '2', '1', '25', ...Array.from({ length: 20 }, (_, i) => 'D' + (20 - i))].filter(ok);
    return [...new Set([w[0], ...rest2.filter(l => l[0] === 'D' && rest - parse(l).value === 0), ...rest2])].slice(0, 8);
  }

  function parse(label) {
    if (label === 'Bull') return { label, num: 25, mult: 2, value: 50 };
    if (label === '0') return { label, num: 0, mult: 0, value: 0 };
    const mult = label[0] === 'D' ? 2 : label[0] === 'T' ? 3 : 1, num = +label.replace(/\D/g, '');
    return { label, num, mult, value: num * mult };
  }

  const dec = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
  const avg = (points, darts) => darts ? dec(points / darts * 3) : '–';
  const pct = (a, b) => b ? Math.round(a / b * 100) + ' %' : '–';

  // Ein Dart auf einen Rest: st.rest, st.from (Rest zu Beginn der Aufnahme), st.res = go | bust | out
  function down(st, f) {
    const r = st.rest - f.value;
    if (r === 0 && (f.mult === 2 || st.dbl === false)) { st.rest = 0; st.res = 'out'; st.over = true; }
    else if (r < (st.dbl === false ? 1 : 2)) { st.rest = st.from; st.res = 'bust'; st.over = true; }
    else st.rest = r;
  }
  const start = (st, rest) => { st.rest = st.from = rest; st.res = 'go'; };
  const used = st => st.over ? st.n : 3;               // nicht erfasste Darts zählen als daneben
  const way = st => {
    if (st.over) return '';
    if (st.pick) { const v = parse(st.pick), r = st.rest - v.value, w = r > 0 ? route(r, 2 - st.n, st.dbl) : []; if (route(st.rest, 3 - st.n, st.dbl)) return [st.pick, ...(w || [])].join(' '); }
    return (route(st.rest, 3 - st.n, st.dbl) || []).join(' ');
  };
  // Abstand zum Bull in mm, null = nicht in der Scheibe
  const toBull = (f, d) => d && d.bounce ? null : d && d.x != null ? Math.hypot(d.x, d.y) : f.label === 'Bull' ? 0 : f.label === '25' ? 11 : f.num ? 100 : null;

  const outcome = (st, win) => st.res === 'bust' ? ['Überworfen.', 'Bust.'] : st.res === 'out' ? win || ['Ausgecheckt!', 'Game shot!'] : null;

  const LIST = {
    x01: {
      name: '501', about: 'Herunterspielen und auschecken. Allein oder mit bis zu 4 Spielern.', opts: [
        { key: 'bo', label: 'Legs', def: 1, vals: [[1, '1 Leg'], [3, 'Best of 3'], [5, 'Best of 5']], multi: true }],
      init: g => { const pl = g.players.map(p => ({ ...p, rest: p.start, legs: 0, points: 0, darts: 0, best: 0, high: 0 })); return { pl, p: 0, first: 0, need: pl.length > 1 ? Math.ceil(g.opts.bo / 2) : 1 }; },
      begin: st => { start(st, st.pl[st.p].rest); st.dbl = st.pl[st.p].dbl !== false; },
      aim: st => nextAim(st.rest, 3 - st.n, st.dbl, st.pl[st.p].aim),
      free: st => !route(st.rest, 3 - st.n, st.dbl),
      dart: down,
      say: st => outcome(st, st.res === 'out' && st.pl.length > 1 && st.pl[st.p].legs + 1 >= st.need ? [`Spiel und Sieg für ${st.pl[st.p].name}!`, 'Game shot, and the match!'] : null),
      note: st => st.res === 'bust' ? 'Überworfen' : st.res === 'out' ? (st.pl.length === 1 ? 'Ausgecheckt!' : st.pl[st.p].legs + 1 >= st.need ? `Sieg für ${st.pl[st.p].name}` : `Leg für ${st.pl[st.p].name}`) : '',
      end: st => {
        const me = st.pl[st.p], got = st.from - st.rest;
        me.points += got; me.darts += used(st); me.best = Math.max(me.best, got); me.rest = st.rest;
        if (st.res !== 'out') { st.p = (st.p + 1) % st.pl.length; return; }
        me.legs++; me.high = Math.max(me.high, got);
        if (me.legs >= st.need) { st.done = true; st.winner = st.p; return; }
        st.pl.forEach(p => { p.rest = p.start; });
        st.p = st.first = (st.first + 1) % st.pl.length;
      },
      show: st => {
        const me = st.pl[st.p];
        return { cap: 'Rest', big: st.rest, text: way(st), aim: st.pick || (way(st) ? nextAim(st.rest, 3 - st.n, st.dbl) : ''), goal: st.pick || LIST.x01.aim(st), name: st.pl.length > 1 ? me.name : '',
          stat: `Schnitt ${avg(me.points, me.darts)} · ${me.darts} Darts`, tiles: st.pl.length > 1 ? st.pl.map((p, i) => ({ name: p.name, big: i === st.p ? st.rest : p.rest, legs: p.legs, on: i === st.p })) : null, need: st.need };
      },
      result: st => {
        const solo = st.pl.length === 1, a = st.pl[0], me = st.pl.find(p => p.id === 'me');
        return { title: solo ? 'Ausgecheckt!' : st.done ? `${st.pl[st.winner].name} gewinnt` : '', big: solo ? (st.done ? `${a.darts} Darts` : `Rest ${a.rest}`) : st.pl.map(p => p.legs).join(' : '),
          rows: st.pl.flatMap(p => [...(solo ? [] : [[p.name, p.legs + (p.legs === 1 ? ' Leg' : ' Legs'), 1]]), ['Schnitt pro Aufnahme', avg(p.points, p.darts)], ['Beste Aufnahme', p.best], ...(p.high ? [['Höchstes Checkout', p.high]] : [])]),
          short: me ? `Schnitt ${avg(me.points, me.darts)}` : '' };
      },
    },

    drill: {
      name: 'Scoring-Drill', about: 'Immer auf dasselbe Triple. Am Schluss siehst du deinen Schnitt.', opts: [
        { key: 'aim', label: 'Ziel', def: 'T20', vals: [['T20', 'T20'], ['T19', 'T19'], ['T18', 'T18']] },
        { key: 'n', label: 'Aufnahmen', def: 10, vals: [[5, '5'], [10, '10'], [20, '20']] }],
      init: g => ({ t: g.opts.aim, of: g.opts.n, i: 0, points: 0, darts: 0, hits: 0, num: 0, best: 0 }),
      begin: st => { st.got = 0; },
      aim: st => st.t,
      dart: (st, f) => { st.got += f.value; if (f.label === st.t) st.hits++; if (f.num === parse(st.t).num) st.num++; },
      end: st => { st.points += st.got; st.darts += 3; st.best = Math.max(st.best, st.got); st.got = 0; st.i++; if (st.i >= st.of) st.done = true; },
      show: st => ({ cap: 'Punkte', big: st.points + (st.got || 0), text: st.t, aim: st.t, stat: `Aufnahme ${Math.min(st.i + 1, st.of)} von ${st.of} · Schnitt ${avg(st.points, st.darts)}` }),
      result: st => ({ title: 'Drill fertig', big: `Schnitt ${avg(st.points, st.darts)}`, short: `Schnitt ${avg(st.points, st.darts)}`,
        rows: [['Punkte', st.points], [`${st.t} getroffen`, `${st.hits} von ${st.darts} (${pct(st.hits, st.darts)})`], [`Feld ${parse(st.t).num} insgesamt`, pct(st.num, st.darts)], ['Beste Aufnahme', st.best]] }),
    },

    bob: {
      name: 'Bob’s 27', about: 'Du startest mit 27 Punkten und gehst alle Doppel durch. Jeder Treffer zählt dazu, eine Aufnahme ohne Treffer kostet den Wert des Doppels. Bei 0 ist Schluss.', opts: [],
      init: () => ({ score: 27, i: 0, all: 0, hits: 0 }),
      begin: st => { st.hits = 0; },
      aim: st => st.i < 20 ? 'D' + (st.i + 1) : 'Bull',
      dart: (st, f) => { if (f.label === LIST.bob.aim(st)) { st.hits++; st.all++; } },
      say: st => { const v = parse(LIST.bob.aim(st)).value; return st.hits ? [`Plus ${st.hits * v}.`, `Plus ${st.hits * v}.`] : [`Minus ${v}.`, `Minus ${v}.`]; },
      note: st => { const v = parse(LIST.bob.aim(st)).value; return st.hits ? `+${st.hits * v} Punkte` : `−${v} Punkte`; },
      end: st => { const v = parse(LIST.bob.aim(st)).value; st.last = LIST.bob.aim(st); st.score += st.hits ? st.hits * v : -v; st.i++; st.hits = 0; if (st.score < 1 || st.i > 20) st.done = true; },
      show: st => ({ cap: 'Punkte', turn: null, big: st.score, text: st.done ? '' : LIST.bob.aim(st), aim: st.done ? '' : LIST.bob.aim(st), stat: `Runde ${Math.min(21, st.i + 1)} von 21 · ${st.all} Doppel` }),
      result: st => ({ title: st.score < 1 ? `Schluss bei ${st.last}` : 'Durchgespielt!', big: `${st.score} Punkte`, short: st.score < 1 ? `Schluss bei ${st.last}` : `${st.score} Punkte`,
        rows: [['Gespielte Doppel', `${st.i} von 21`], ['Doppel getroffen', `${st.all} von ${st.i * 3} (${pct(st.all, st.i * 3)})`]] }),
    },

    clock: {
      name: 'Around the Clock', about: 'Der Reihe nach 1 bis 20, dann Bull. Je weniger Darts, desto besser.', opts: [
        { key: 'type', label: 'Was zählt', def: 'alle', vals: [['alle', 'Alles'], ['D', 'Doppel'], ['T', 'Triple']] }],
      init: g => ({ type: g.opts.type, i: 0, darts: 0 }),
      begin: () => {},
      aim: st => st.i > 19 ? 'Bull' : (st.type === 'alle' ? '' : st.type) + (st.i + 1),
      dart: (st, f) => {
        const hit = st.i > 19 ? (st.type === 'D' ? f.label === 'Bull' : f.num === 25) : st.type === 'alle' ? f.num === st.i + 1 : f.label === st.type + (st.i + 1);
        st.darts++; if (hit && ++st.i > 20) st.over = true;
      },
      say: st => { if (st.i > 20) return ['Geschafft!', 'Finished!']; const a = LIST.clock.aim(st), f = parse(a), n = a === 'Bull' ? a : f.num, k = f.num === 25 ? 0 : f.mult - 1; return [`Weiter mit ${['', 'Doppel ', 'Tripel '][k]}${n}.`, `Next: ${['', 'double ', 'treble '][k]}${n}.`]; },
      note: st => st.i > 20 ? 'Durch!' : `Weiter mit ${LIST.clock.aim(st)}`,
      end: st => { if (st.i > 20) st.done = true; else st.darts += 3 - st.n; },
      show: st => ({ cap: 'Darts', turn: null, big: st.darts, text: st.i > 20 ? '' : LIST.clock.aim(st), aim: st.i > 20 ? '' : LIST.clock.aim(st), stat: `${st.i} von 21 getroffen` }),
      result: st => ({ title: 'Einmal rundherum!', big: `${st.darts} Darts`, short: st.done ? `${st.darts} Darts` : '', rows: [['Getroffen', `${st.i} von 21`], ['Trefferquote', pct(st.i, st.darts)]] }),
    },

    c121: {
      name: '121', about: 'Checke 121 in 3 Aufnahmen aus. Geschafft: eins höher. Nicht geschafft: nochmals. Du hörst auf, wann du willst.', opts: [],
      init: () => ({ level: 121, high: 0, v: 0, tries: 0, outs: 0, left: 121, rest: 121 }),
      begin: st => start(st, st.left),
      aim: st => nextAim(st.rest, 3 - st.n),
      dart: down,
      say: st => outcome(st),
      note: st => st.res === 'out' ? `${st.level} geschafft!` : (st.res === 'bust' ? 'Überworfen' : '') + (st.v === 2 ? (st.res === 'bust' ? ', ' : '') + `Nochmals ab ${st.level}` : ''),
      end: st => {
        st.left = st.rest; st.v++;
        if (st.res === 'out') { st.outs++; st.tries++; st.high = Math.max(st.high, st.level); st.level++; st.left = st.level; st.v = 0; }
        else if (st.v >= 3) { st.tries++; st.left = st.level; st.v = 0; }
        st.rest = st.left;
      },
      show: st => ({ cap: 'Rest', big: st.rest, text: way(st), aim: way(st) ? nextAim(st.rest, 3 - st.n) : '', stat: `Ziel ${st.level} · Aufnahme ${st.v + 1} von 3 · ${st.outs} geschafft` }),
      result: st => ({ title: '121', big: st.high ? `Bis ${st.high}` : 'Noch keins', short: st.high ? `bis ${st.high}` : '', rows: [['Geschafft', `${st.outs} von ${st.tries}`], ['Nächstes Ziel', st.level]] }),
    },

    co: {
      name: 'Checkout-Trainer', about: 'Zufälliger Rest, eine Aufnahme zum Auschecken. Den empfohlenen Weg siehst du erst danach.', opts: [
        { key: 'max', label: 'Rest', def: 170, vals: [[80, '40–80'], [120, '40–120'], [170, '40–170']] },
        { key: 'n', label: 'Aufgaben', def: 10, vals: [[5, '5'], [10, '10'], [20, '20']] }],
      prepare: (o, rnd = Math.random) => { const all = []; for (let r = 40; r <= o.max; r++) if (route(r)) all.push(r); const seq = []; while (seq.length < o.n) { const r = all[Math.floor(rnd() * all.length)]; if (!seq.slice(-5).includes(r)) seq.push(r); } return { ...o, seq }; },
      init: g => ({ seq: g.opts.seq, i: 0, outs: 0, firsts: 0, log: [], rest: g.opts.seq[0] }),
      begin: st => { start(st, st.seq[st.i]); st.same = 0; st.follow = true; },
      aim: st => nextAim(st.rest, 3 - st.n),
      dart: (st, f) => { const r = route(st.from); if (st.follow && r[st.n - 1] === f.label) st.same++; else st.follow = false; down(st, f); },
      say: st => outcome(st),
      note: st => (st.res === 'out' ? 'Geschafft! ' : st.res === 'bust' ? 'Überworfen. ' : '') + `Empfohlen: ${route(st.from).join(' ')}`,
      end: st => { const ok = st.res === 'out'; if (ok) st.outs++; if (st.same) st.firsts++; st.log.push([st.from, ok]); st.i++; if (st.i >= st.seq.length) st.done = true; else st.rest = st.seq[st.i]; },
      show: st => ({ cap: 'Rest', big: st.rest, text: '', aim: '', stat: `Aufgabe ${Math.min(st.i + 1, st.seq.length)} von ${st.seq.length} · ${st.outs} geschafft` }),
      result: st => ({ title: 'Training fertig', big: `${st.outs} von ${st.i}`, short: `${st.outs} von ${st.i} geschafft`,
        rows: [['Ausgecheckt', pct(st.outs, st.i)], ['Erster Dart wie empfohlen', `${st.firsts} von ${st.i}`], ...st.log.map(([r, ok]) => [`${r}: ${route(r).join(' ')}`, ok ? '✓' : '–'])] }),
    },
  };

  /* ---------- Zufallsfelder ---------- */
  const any = (rnd, l) => l[Math.floor(rnd() * l.length)];
  const TYPE = { E: ['', 'Einzel'], D: ['D', 'Doppel'], T: ['T', 'Triple'] };
  const typeOf = l => l === 'Bull' || l[0] === 'D' ? 'Doppel' : l[0] === 'T' ? 'Triple' : 'Einzel';
  // Feldname zum Anzeigen und Ansagen. *D / *T = beliebiges Doppel / Triple
  const label = l => l === '*D' ? 'Doppel' : l === '*T' ? 'Triple' : l;
  function speak(l) {
    if (l === '*D') return ['Beliebiges Doppel', 'Any double']; if (l === '*T') return ['Beliebiges Tripel', 'Any treble'];
    const f = parse(l); return f.num === 25 ? ['Bull', 'Bull'] : [['', '', 'Doppel ', 'Tripel '][f.mult] + f.num, ['', '', 'double ', 'treble '][f.mult] + f.num];
  }
  const hits = (goal, f) => goal === 'Bull!' ? f.label === 'Bull' : goal === '*D' ? f.mult === 2 : goal === '*T' ? f.mult === 3 : goal === 'Bull' ? f.num === 25 : parse(goal).mult === 1 ? f.num === parse(goal).num : f.label === goal;

  LIST.rand = {
    name: 'Zufallsfelder', about: 'Die App gibt dir zufällige Felder vor. Am Schluss siehst du, wie genau du pro Feldtyp wirfst.', opts: [
      { key: 'type', label: 'Welche Felder', def: 'mix', vals: [['mix', 'Gemischt'], ['E', 'Einzel'], ['D', 'Doppel'], ['T', 'Triple']] },
      { key: 'per', label: 'Neues Feld nach', def: 3, vals: [[3, '3 Darts'], [1, 'jedem Dart']] },
      { key: 'n', label: 'Aufnahmen', def: 10, vals: [[5, '5'], [10, '10'], [20, '20']] }],
    prepare: (o, rnd = Math.random) => {
      const seq = [], len = o.per === 1 ? o.n * 3 : o.n; let bag = [];
      if (o.fields && o.fields.length) return { ...o, seq: Array.from({ length: len }, (_, i) => o.fields[i % o.fields.length]) };   // aus dem Übungsplan
      while (seq.length < len) {
        if (!bag.length) bag = ['E', 'D', 'T'].sort(() => rnd() - 0.5);     // gemischt: alle drei Typen kommen gleich oft
        const l = TYPE[o.type === 'mix' ? bag[0] : o.type][0] + (1 + Math.floor(rnd() * 20));
        if (!seq.slice(-3).some(x => parse(x).num === parse(l).num)) { seq.push(l); bag.shift(); }
      }
      return { ...o, seq };
    },
    init: g => ({ seq: g.opts.seq, per: g.opts.per, of: g.opts.n, i: 0, hits: 0, darts: 0, by: {} }),
    begin: () => {},
    aim: st => st.seq[Math.min(st.seq.length - 1, st.per === 1 ? st.i * 3 + Math.min(st.n, 2) : st.i)],
    dart: (st, f) => { st.n--; const l = LIST.rand.aim(st), b = st.by[typeOf(l)] = st.by[typeOf(l)] || [0, 0], h = l[0] === 'D' || l[0] === 'T' ? f.label === l : f.num === parse(l).num; st.n++; st.now = (st.n > 1 ? st.now : 0) + h; st.hits += h; b[0] += h; b[1]++; st.darts++; },
    say: (st, full) => full ? [`${st.n ? st.now : 0} getroffen.`, `${st.n ? st.now : 0} hit.`] : null,
    note: st => `${st.n ? st.now : 0} getroffen`,
    end: st => { st.i++; if (st.i >= st.of) st.done = true; },
    call: st => speak(LIST.rand.aim(st)),
    show: st => ({ cap: 'Treffer', turn: null, big: st.hits, text: st.done ? '' : LIST.rand.aim(st), aim: st.done ? '' : LIST.rand.aim(st), stat: `Aufnahme ${Math.min(st.i + 1, st.of)} von ${st.of} · ${st.darts} Darts` }),
    result: st => ({ title: 'Training fertig', big: `${st.hits} von ${st.darts}`, short: `${pct(st.hits, st.darts)} getroffen`, rows: Object.entries(st.by).map(([k, [a, b]]) => [k + ' getroffen', `${a} von ${b} (${pct(a, b)})`]) }),
  };

  /* ---------- Halve-It ---------- */
  const HALVE = ['15', '16', '*D', '17', '18', '*T', '19', '20', 'Bull'];
  LIST.halve = {
    name: 'Halve-It', about: 'Jede Runde hat ein Ziel, nur Treffer darauf zählen. Trifft keiner deiner drei Darts, werden deine Punkte halbiert.', many: true, opts: [
      { key: 'list', label: 'Ziele', def: 'std', vals: [['std', 'Standard'], ['rnd', 'Zufällig'], ['own', 'Eigene']] },
      { key: 'start', label: 'Startwert', def: 40, vals: [[0, '0'], [20, '20'], [40, '40'], [100, '100']] }],
    prepare: (o, rnd = Math.random) => {
      let seq = HALVE;
      if (o.list === 'own' && o.own && o.own.length) seq = o.own;
      if (o.list === 'rnd') {
        const nums = Array.from({ length: 20 }, (_, i) => '' + (i + 1)).map(v => [rnd(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
        seq = [nums[0], nums[1], '*D', nums[2], 'D' + nums[3], '*T', nums[4], 'T' + any(rnd, [15, 16, 17, 18, 19, 20]), 'Bull'];
      }
      return { ...o, seq };
    },
    init: g => ({ seq: g.opts.seq, i: 0, p: 0, pl: g.players.map(p => ({ id: p.id, name: p.name, score: g.opts.start, halves: 0, darts: 0, hits: 0, log: [] })) }),
    begin: st => { st.got = 0; st.hit = 0; },
    aim: st => st.seq[Math.min(st.i, st.seq.length - 1)],
    dart: (st, f) => { if (hits(LIST.halve.aim(st), f)) { st.got += f.value; st.hit++; } },
    after: st => { const s = st.pl[st.p].score; return st.hit ? s + st.got : Math.floor(s / 2); },
    say: (st, full) => !full ? null : st.hit ? [`Plus ${st.got}.`, `Plus ${st.got}.`] : [`Halbiert! Noch ${LIST.halve.after(st)}.`, `Halved! ${LIST.halve.after(st)} left.`],
    note: st => st.hit ? `+${st.got} Punkte` : `Halbiert auf ${LIST.halve.after(st)}`,
    end: st => {
      const me = st.pl[st.p]; me.score = LIST.halve.after(st); if (!st.hit) me.halves++; me.darts += 3; me.hits += st.hit; me.log.push([LIST.halve.aim(st), st.hit]);
      st.p = (st.p + 1) % st.pl.length; if (!st.p && ++st.i >= st.seq.length) st.done = true;
      st.got = st.hit = 0;
    },
    call: st => { const n = st.pl.length > 1 ? st.pl[st.p].name + ', ' : '', [d, e] = speak(LIST.halve.aim(st)); return [n + d, n + e]; },
    show: st => {
      const l = LIST.halve.aim(st), me = st.pl[st.p], live = me.score + (st.got || 0);
      return { cap: 'Punkte', turn: st.got || 0, big: live, text: st.done ? '' : label(l), aim: st.done ? '' : l === 'Bull' ? '25' : l, title: st.done ? '' : label(l), name: st.pl.length > 1 ? me.name : '', sub: `Runde ${Math.min(st.i + 1, st.seq.length)} von ${st.seq.length}`,
        stat: `${me.halves}-mal halbiert`, tiles: st.pl.length > 1 ? st.pl.map((p, i) => ({ name: p.name, big: i === st.p ? live : p.score, on: i === st.p })) : null, need: 1 };
    },
    result: st => {
      const solo = st.pl.length === 1, best = Math.max(...st.pl.map(p => p.score)), win = st.pl.filter(p => p.score === best), me = st.pl.find(p => p.id === 'me');
      return { title: solo ? 'Halve-It fertig' : win.length > 1 ? 'Unentschieden' : `${win[0].name} gewinnt`, big: solo ? `${best} Punkte` : st.pl.map(p => p.score).join(' : '), short: me ? `${me.score} Punkte` : '',
        rows: st.pl.flatMap(p => [...(solo ? [] : [[p.name, `${p.score} Punkte`, 1]]), ['Halbiert', `${p.halves}-mal`], ['Trefferquote', `${p.hits} von ${p.darts} (${pct(p.hits, p.darts)})`], ...p.log.map(([l, h]) => [`Ziel ${label(l)}`, h ? `${h} von 3` : 'halbiert'])]) };
    },
  };

  // Ausbullen: ein Dart pro Person, der nächste am Bull beginnt. Gleichstand = nochmals unter den Besten.
  const TIE = 2;                                       // mm, genauer misst die Kamera nicht
  const mmText = v => v == null ? 'daneben' : `${Math.round(v)} mm`;
  LIST.bull = {
    name: 'Ausbullen', about: '', opts: [],
    init: g => ({ pl: g.players, left: g.players.map((_, i) => i), k: 0, p: 0, d: g.players.map(() => undefined), now: undefined, round: 1 }),
    begin: st => { st.p = st.left[st.k]; st.now = undefined; },
    aim: () => 'Bull',
    dart: (st, f, d) => { st.now = { v: toBull(f, d), bull: f.label === 'Bull' }; st.over = true; },
    say: (st, full) => !full ? null : !st.now || st.now.v == null ? ['Daneben.', 'Missed.'] : [`${Math.round(st.now.v)} Millimeter.`, `${Math.round(st.now.v)} millimetres.`],
    note: st => mmText(st.now && st.now.v),
    end: st => {
      st.d[st.p] = st.now || { v: null }; st.k++;
      if (st.k < st.left.length) return;
      const v = i => st.d[i].v == null ? 1e6 : st.d[i].v, best = Math.min(...st.left.map(v)), top = st.left.find(i => v(i) === best);
      const tied = st.left.filter(i => v(i) - best < TIE || (st.d[i].bull && st.d[top].bull));
      if (tied.length === 1) { st.winner = tied[0]; st.done = true; return; }
      st.left = tied; st.k = 0; st.round++; st.again = true;
    },
    show: st => ({ cap: 'Abstand in mm', turn: null, big: st.now ? (st.now.v == null ? '–' : Math.round(st.now.v)) : '–', text: 'Bull', aim: 'Bull', name: st.pl[st.p].name, stat: '',
      tiles: st.pl.map((p, i) => ({ name: p.name, big: i === st.p && st.now ? mmText(st.now.v) : st.d[i] ? mmText(st.d[i].v) : '–', on: i === st.p })), need: 1, tie: st.round > 1 }),
    result: st => ({ title: st.done ? `${st.pl[st.winner].name} beginnt` : 'Ausbullen', big: st.done ? mmText(st.d[st.winner].v) : '', short: '', rows: st.pl.map((p, i) => [p.name, st.d[i] ? mmText(st.d[i].v) + (st.d[i].bull ? ' (Bull)' : '') : '–']) }),
  };

  // Alle Aufnahmen durchspielen. info[i] = { p: Spieler, aims, over, note } pro Aufnahme
  function replay(game, field = f => f) {
    const M = LIST[game.mode], st = { p: 0, ...M.init(game), n: 0, over: false, done: false }, info = [];
    const picks = game.picks || {}, pickAt = i => picks[i + ':' + st.n] || '';   // von Hand gewählte Ziele, pro Aufnahme und Dart
    const begin = () => { st.n = 0; st.over = false; M.begin(st); };
    begin();
    game.turns.forEach((t, ti) => {
      const i = { p: st.p, aims: [], free: [], over: false, note: '', say: null };   // say = Ansage [Deutsch, Englisch], sonst die Punkte
      info.push(i);
      if (st.done) return;
      for (const d of t.darts) {
        if (st.over || st.n >= 3) break;
        const pick = pickAt(ti); i.aims.push(pick || M.aim(st)); i.free.push(!pick && !!M.free && M.free(st)); st.n++; M.dart(st, field(d), d);
      }
      i.over = st.over || st.n >= 3;
      if ((i.over || t.closed) && M.note) i.note = M.note(st);
      if (M.say) i.say = M.say(st, i.over || t.closed);
      i.got = st.got || 0;
      if (st.from != null) Object.assign(i, { from: st.from, pts: st.from - st.rest, out: st.res === 'out', used: used(st), dbl: st.dbl });   // für den Verlauf
      if (t.closed) { M.end(st); if (!st.done) begin(); }
    });
    const l = game.turns.length, open = l && !game.turns[l - 1].closed; st.pick = st.done || st.over ? '' : pickAt(open ? l - 1 : l);
    return { st, info, done: st.done, n: st.done ? 0 : st.n, show: M.show(st), result: M.result(st) };
  }

  return { LIST, OUT, HALVE, label, speak, typeOf, hits, route, choices, parse, replay };
})();
