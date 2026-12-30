// Kommt die App bei unruhigem Bild von «Scheibe leer lassen» weg? Nach test/load.js laden, dann await startTest()
async function startTest() {
  const out = [], base = R.opt, px = (x, y) => { const p = Board.apply(boardToImage(activeCalib()), x, y); return [p[0] * R.w, p[1] * R.h]; };
  const blob = (x, y, amp, r = 45) => (g, w, h, t) => { const [a, b] = px(x + amp * Math.sin(t / 130), y + amp * Math.cos(t / 170)); g.fillStyle = '#c98f6b'; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); };
  const flicker = (g, w, h, t) => { g.fillStyle = `rgba(0,0,0,${0.12 + 0.12 * Math.sin(t / 90)})`; g.fillRect(0, 0, w, h); };
  const cases = { ruhig: [base, null], rauschen: [{ noise: 22 }, null], flackern: [base, flicker], person: [base, blob(-215, 150, 25)] };
  const game = () => ({ id: Date.now(), at: '', mode: 'x01', opts: { bo: 1 }, players: [{ id: 'me', name: 'Nico', start: 501 }, { id: 'p', name: 'Max', start: 501 }], turns: [] });
  for (const [name, [opt, hand]] of Object.entries(cases)) {
    R.darts = []; R.hand = null; R.opt = base; await R.till(() => activeCalib()); await R.wait(300);
    R.opt = opt; R.hand = hand; await R.wait(200);
    startPlay(game()); const r = { fall: name, start: await R.till(() => PL.state !== 'start', 5000) };
    if (r.start !== 'NIE') {
      r.wurf = await R.throw(R.at('T20', 3, 2)); r.feld = R.labels();
      if (!r.wurf.includes('NIE')) { R.darts = []; $('btnNext').onclick(); r.gross = $('goWho').textContent + ' ' + $('goMain').textContent; r.weiter = await R.till(() => PL.state !== 'start', 5000); await R.wait(1500); r.aufnahmen = PL.game.turns.length; r.anzeige = $('goMain').textContent; }
    }
    out.push(JSON.stringify(r)); stopPlay();
  }
  R.hand = null; R.opt = base; return out;
}
