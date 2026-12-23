// Testreihe: 3 Darts pro Aufnahme werfen, erkannte Spitze mit der echten vergleichen
function trial(cam, opt, n, seed) {
  const cv = document.getElementById('c'); Sim.seed(seed);
  const H0 = Align.find(Sim.render(cv, cam, [], opt)).H, foot = Detect.cameraFoot(H0, cam.w, cam.h);
  let ok = 0, wrong = 0, ask = 0, hit = 0, miss = 0, extra = 0, ms = 0; const errs = [], bad = [];
  for (let k = 0; k < n; k++) {
    const ds = [], empty = Detect.flatten(Sim.render(cv, cam, [], opt), H0); let ref = empty;
    const tgt = [Board.polar(103, 0), Board.polar(103, 198), Board.polar(166, 108), Board.polar(103, 288)][k % 4], col = ['#2b62c4', '#c22', '#eee', '#222', '#1a9a50'][k % 5];
    for (let i = 0; i < 3; i++) {
      const g = () => (Sim.rnd() + Sim.rnd() + Sim.rnd() - 1.5) * 36, t = { x: tgt[0] + g(), y: tgt[1] + g(), tilt: Sim.rnd() * 25 - 8, yaw: Sim.rnd() * 16 - 8, color: col };
      ds.push(t);
      const cur = Detect.flatten(Sim.render(cv, cam, ds, { ...opt, gain: 1 + (Sim.rnd() - 0.5) * 0.1 }), H0), t0 = performance.now(), r = Detect.find(ref, cur, foot, empty);
      ms = Math.max(ms, performance.now() - t0); ref = cur;
      if (!r.darts.length) { miss++; bad.push(`miss ${k}/${i}`); continue; }
      if (r.darts.length > 1) extra++;
      const b = r.darts[0], e = Math.hypot(b.x - t.x, b.y - t.y), tr = Board.score(t.x, t.y).label, got = Board.score(b.x, b.y).label, pick = Detect.doubt(b, r.darts.length > 1), q = !!pick;
      if (q && pick.some(v => v.label === tr)) hit++;
      errs.push(e); got === tr ? ok++ : wrong++; if (q) ask++;
      if (got !== tr && !q || e > 6) bad.push(`${tr}->${got} e${e.toFixed(1)} s${b.sure.toFixed(1)} ${q ? 'fragt' : 'STILL'} #${k}/${i}`);
    }
  }
  errs.sort((a, b) => a - b);
  return `ok ${ok}/${n * 3} falsch ${wrong} still-falsch ${bad.filter(b => b.includes('STILL')).length} fragt ${ask} (richtiges Feld dabei: ${hit}) verpasst ${miss} mehrfach ${extra} | Fehler mm median ${errs[errs.length >> 1].toFixed(2)} p90 ${errs[errs.length * 0.9 | 0].toFixed(2)} max ${errs[errs.length - 1].toFixed(1)} | ${Math.round(ms)}ms | ${bad.slice(0, 5).join('; ')}`;
}
const CASES = { links35: { pos: [-600, 0, -850] }, rechts40: { pos: [700, -100, -800] }, unten: { pos: [-350, 450, -850] }, quer: { w: 1920, h: 1080, pos: [-500, 100, -650] }, steil: { pos: [-850, 0, -600] } };
const all = (opt = {}, n = 16, seed = 11) => Object.fromEntries(Object.entries(CASES).map(([k, c]) => [k, trial(Sim.camera(c), opt, n, seed)]));
