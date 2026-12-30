// Ablauf ganzer Aufnahmen mit simulierter Kamera: werfen, wackeln, ziehen, Licht wandert.
// In der App-Seite (localhost) laden: board/sim müssen da sein, dann flow({...}) in der Konsole.
async function flow({ turns = 6, seed = 5, jitter = 1, pull = 3, light = 0, cam = { pos: [-500, 60, -800] }, game = null } = {}) {
  Sim.seed(seed);
  const cv = document.createElement('canvas'), g = k => (Sim.rnd() - 0.5) * 2 * k, base = cam.pos, wait = ms => new Promise(r => setTimeout(r, ms));
  let off = [0, 0], darts = [], L = 0;
  const shoot = () => { const j = [off[0] + g(jitter), off[1] + g(jitter)]; return Sim.render(cv, Sim.camera({ ...cam, pos: [base[0] + j[0], base[1] + j[1], base[2]], look: j.concat(0) }), darts, { gain: 1 + L * 0.4, light: 0.02 + Math.max(0, L) * 0.2 }); };
  shoot(); const stream = cv.captureStream(5); navigator.mediaDevices.getUserMedia = async () => stream;
  let img; window.grabFrame = () => img;
  img = shoot(); stopCamera(); S.source = null; await startCamera(false); for (let i = 0; i < 40 && !size()[0]; i++) { shoot(); await wait(100); }
  localStorage.removeItem('darts.calib'); { const r = Align.find(img); saveCalib(ptsFromH(r.H, img.w, img.h)); }
  startPlay(game); PL.paused = true;
  const see = n => { for (let i = 0; i < n; i++) { img = shoot(); analyse(); } };
  see(2);
  const res = { stuck: 0, n: 0, ok: 0, count: 0, phantom: 0, log: [] };
  for (let t = 0; t < turns; t++) {
    if (PL.state !== 'ready') { res.log.push(`${t}: Start ${PL.state}`); }
    const before = PL.turn, a = Board.polar(103, [0, 198, 108][t % 3]); darts = [];
    for (let i = 0; i < 3; i++) {
      darts.push({ x: a[0] + g(35), y: a[1] + g(35), tilt: Sim.rnd() * 20 - 5, yaw: g(7), color: '#2b62c4' });
      see(2); await wait(0);
    }
    const T = PL.turn; res.n += 3;
    if (T && T !== before) { res.count += T.darts.length; T.darts.forEach((d, i) => { if (darts[i] && Board.score(d.x, d.y).label === Board.score(darts[i].x, darts[i].y).label) res.ok++; }); }
    darts = []; off = [off[0] + g(pull), off[1] + g(pull)]; L += light;
    see(3);
    if (PL.state !== 'ready' || !T || !T.closed) { res.stuck++; res.log.push(`${t}: hängt (${PL.state})`); $('btnNext').onclick(); see(3); if (PL.state !== 'ready') { res.log.push(`${t}: auch nach Weiter (${PL.state})`); break; } }
    if (PL.turn !== T) { res.phantom++; res.log.push(`${t}: falscher Dart`); }
  }
  PL.paused = false; stopPlay();
  return JSON.stringify(res);
}
