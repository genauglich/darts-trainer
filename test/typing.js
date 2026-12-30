// Eintippen, Zurücknehmen, Korrigieren und Ansagen beim 501. Nach test/load.js laden, dann await typeTest()
async function typeTest() {
  const bad = []; let n = 0; const eq = (a, b, t) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${t}: ${JSON.stringify(a)} statt ${JSON.stringify(b)}`); };
  const game = (...st) => ({ id: Date.now(), at: '', mode: 'x01', opts: { bo: 1 }, players: st.map((s, i) => ({ id: i ? 'p' + i : 'me', name: ['Nico', 'Max'][i], start: s })), turns: [] });
  const key = t => [...$('pad').children].find(b => b.textContent === t).onclick(), undo = () => document.querySelector('.pad .back').onclick();
  const type = (...l) => l.forEach(x => { if (/^[DT]/.test(x) && x !== 'Daneben') { key(x[0] === 'D' ? 'Doppel' : 'Triple'); key(x); } else key(x); });
  const look = () => [$('sumCap').textContent, $('sum').textContent, $('turnSum').textContent, $('avg').textContent, R.labels()], said = () => Sound.log.splice(0).filter(x => x !== 'klack').join(' | ');
  for (const cam of [false, true]) {
    const w = cam ? 'Kamera ' : 'Hand '; R.darts = [];
    startPlay(game(501, 501)); if (cam) await R.till(() => PL.state === 'ready'); else { S.source = null; switchCam(false); }
    const next = async () => { if (cam) await R.till(() => PL.turn.closed, 4000); else $('btnNext').onclick(), PL.pushed = 0; };
    PL.pad = true; renderPlay(); said();
    type('T20', '5'); undo(); type('20', '1'); eq(R.labels(), 'T20 20 1', w + 'vertippt');
    await next(); eq(look().slice(0, 4), ['Max · Rest', '501', '–', 'Schnitt –'], w + 'Max dran');
    eq($('lastText').textContent, 'Nico: 81 (T20 · 20 · 1)', w + 'Zeile'); said();
    undo(); type('5'); eq(PL.game.turns.map(t => t.darts.length), [3], w + 'dritter Dart ersetzt'); eq(R.labels(), 'T20 20 5', w + 'ersetzt'); eq(said(), 'Fünfundachtzig.', w + 'neu angesagt');
    if (!cam) await next(); eq(PL.corr, false, w + 'wieder im Spiel');
    type('20'); eq([PL.game.turns.length, $('sumCap').textContent, $('sum').textContent], [2, 'Max · Rest', '481'], w + 'Max wirft');
    undo(); eq([PL.game.turns.length, R.labels()], [1, 'T20 20 5'], w + 'zurück zu Nico');
    $('lastTurn').onclick(); document.querySelectorAll('.chip')[0].onclick(); type('20'); $('btnNext').onclick(); PL.pushed = 0; eq([R.labels(), PL.corr, $('sumCap').textContent], ['20 20 5', false, 'Max · Rest'], w + 'Korrigieren');
    type('20', '20', '20'); await next(); eq(look().slice(0, 4), ['Nico · Rest', '456', '45', 'Schnitt 45,0'], w + 'Nico: eigene letzte Aufnahme');
    if (cam) { $('btnPad').onclick(); eq((await R.throw(R.at('20'))).includes('NIE'), false, w + 'Wurf nach Eintippen'); eq(PL.game.turns.length, 3, w + 'neue Aufnahme'); await R.pull(); R.darts = []; }
    stopPlay();
    startPlay(game(42, 501)); if (cam) await R.till(() => PL.state === 'ready'); else { S.source = null; switchCam(false); } PL.pad = true; renderPlay(); said();
    type('20'); type('20'); await R.wait(50); eq(said(), 'Mad house!', w + 'Mad house'); type('Daneben'); await next(); said();
    type('20', '5', '1'); eq(said(), 'Waschmaschine!', w + '26'); await next(); eq(said().endsWith('Nico, Mad house!'), true, w + 'Mad house am Anfang');
    stopPlay(); S.source = 'camera';
  }
  return bad.length ? bad : `Alle ${n} ok`;
}
