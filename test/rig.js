// Simulierte Kamera im echten Takt der App. R.cam / R.darts / R.opt ändern, die App sieht es sofort.
const R = { cam: { pos: [-500, 60, -800] }, darts: [], opt: { noise: 4 }, blank: false, w: 720, h: 1280 };
R.wait = ms => new Promise(r => setTimeout(r, ms));
R.till = async (f, t = 9000) => { const a = Date.now(); while (!f() && Date.now() - a < t) await R.wait(40); return f() ? Date.now() - a : 'NIE'; };
R.D = (x, y, tilt = 5, yaw = 3) => ({ x, y, tilt, yaw });
R.at = (l, dx = 0, dy = 0) => { const [x, y] = Stats.center(l); return R.D(x + dx, y + dy); };
R.start = async () => {
  R.cv = R.cv || document.createElement('canvas');
  const shot = () => { if (R.blank) { const g = R.cv.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, R.cv.width, R.cv.height); } else Sim.render(R.cv, Sim.camera({ w: R.w, h: R.h, ...R.cam }), R.darts, R.opt); if (R.hand) R.hand(R.cv.getContext('2d'), R.w, R.h, Date.now()); };
  shot(); navigator.mediaDevices.getUserMedia = async () => R.cv.captureStream(15);
  if (!R.on) { R.on = true; (async () => { while (R.on) { shot(); await R.wait(60); } })(); }
  stopCamera(); S.source = null; S.calib = null; localStorage.removeItem('darts.calib'); await startCamera(false);
  return R.till(() => activeCalib());
};
R.throw = async (...ds) => { const o = []; for (const d of ds) { const n = PL.turn && !PL.turn.closed ? PL.turn.darts.length : 0; R.darts = [...R.darts, d]; o.push(await R.till(() => PL.turn && !PL.turn.closed && PL.turn.darts.length === n + 1)); } return o; };
R.pull = async () => { R.darts = []; return R.till(() => PL.state === 'ready' && (!PL.turn || PL.turn.closed)); };
R.labels = () => PL.turn ? PL.turn.darts.map(d => field(d).label).join(' ') : '-';
