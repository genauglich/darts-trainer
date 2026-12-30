// Korrigieren mit Vorschlägen und selbst weiter. Nach test/load.js laden, dann await fixTest()
async function fixTest() {
  const bad = []; let n = 0; const eq = (a, b, t) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${t}: ${JSON.stringify(a)} statt ${JSON.stringify(b)}`); };
  const game = () => ({ id: Date.now(), at: '', mode: 'x01', opts: { bo: 1 }, players: [{ id: 'me', name: 'Nico', start: 501 }, { id: 'p', name: 'Max', start: 501 }], turns: [] });
  const chip = i => document.querySelectorAll('.chip')[i].onclick(), opts = () => $('ask').hidden || $('dock').hidden ? [] : [...document.querySelectorAll('#askOpts .btn, #btnOther')].map(b => b.textContent);
  const opt = t => [...document.querySelectorAll('#askOpts .btn, #btnOther')].find(b => b.textContent === t).onclick(), key = t => [...$('pad').children].find(b => b.textContent === t).onclick();
  R.darts = []; startPlay(game()); await R.till(() => PL.state === 'ready');
  const edge = Board.polar(130, 9);                    // genau zwischen 20 und 1
  await R.throw(R.D(edge[0] + 0.5, edge[1]), R.at('5'), R.at('19')); eq(!!PL.turn.darts[0].alt, true, 'unsicher'); await R.pull();
  const first = field(PL.turn.darts[0]).label, other = first === '20' ? '1' : '20';
  for (const pad of [false, true]) {                   // auch wenn die Tastatur offen ist: zuerst die Vorschläge
    PL.pad = pad; $('lastTurn').onclick(); chip(0);
    eq([opts().includes('1'), opts().includes('20'), opts().includes('Anderes Feld'), $('pad').hidden], [true, true, true, true], 'Vorschläge, Tastatur ' + pad);
    opt(pad ? first : other); eq(field(PL.turn.darts[0]).label, pad ? first : other, 'gewählt'); eq(PL.corr, true, 'kurz sichtbar');
    const t = await R.till(() => !PL.corr, 5000); eq(t > 1500 && t < 3500, true, 'von selbst weiter ' + t); eq([$('sumCap').textContent, PL.pad], ['Max · Rest', pad], 'Max dran');
  }
  PL.pad = false; $('lastTurn').onclick(); chip(1); eq(opts().includes('5'), true, 'sicherer Dart: Nachbarn'); eq(opts().length > 2, true, 'Nachbarfelder');
  opt('Anderes Feld'); eq([$('pad').hidden, $('playStat').textContent], [false, 'Dart 2: neues Feld tippen'], 'Tastatur'); key('Triple'); key('T7'); eq([field(PL.turn.darts[1]).label, PL.pad], ['T7', false], 'getippt');
  chip(1); eq(opts().includes('5'), true, 'Vorschlag bleibt nach Tippen');
  eq((await R.throw(R.at('T20'))).includes('NIE'), false, 'Dart fliegt'); eq([PL.game.turns.length, PL.corr, PL.sel, R.labels(), $('sumCap').textContent], [2, false, null, 'T20', 'Max · Rest'], 'nächster Dart zählt für Max');
  // Offene Aufnahme: antippen, ziehen, danach erst wählen
  await R.throw(R.at('20'), R.at('1')); chip(1); opt('Anderes Feld'); R.darts = []; await R.till(() => PL.turn.closed); eq([PL.corr, PL.sel], [true, 1], 'gezogen während dem Ändern'); key('3'); eq([PL.game.turns.length, R.labels()], [2, 'T20 3 1'], 'gehört noch Max');
  await R.till(() => !PL.corr, 4000); eq([$('sumCap').textContent, PL.pad, PL.game.turns.length], ['Nico · Rest', false, 2], 'Nico dran');
  // Offene Aufnahme korrigieren, dann ziehen
  await R.throw(R.at('20'), R.at('20', 12), R.at('5')); chip(2); key('12'); await R.wait(100); R.darts = []; await R.till(() => PL.turn.closed); eq([PL.corr, R.labels(), $('sumCap').textContent], [false, '20 20 12', 'Max · Rest'], 'korrigiert, gezogen, weiter');
  stopPlay(); return bad.length ? bad : `Alle ${n} ok`;
}
