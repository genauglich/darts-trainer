// Simulierte Kamera: zeichnet Scheibe und Darts räumlich richtig. Nur für Tests am Mac.
const Sim = (() => {
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // pos = Kamera in mm (x rechts, y unten, z<0 vor der Scheibe), look = Zielpunkt, roll in Grad
  function camera({ w = 1080, h = 1920, pos = [-500, 100, -900], look = [0, 0, 0], roll = 0, f = 0.8 } = {}) {
    const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => a.map(v => v / Math.hypot(...a));
    const z = norm(sub(look, pos)), c = Math.cos(roll * Math.PI / 180), s = Math.sin(roll * Math.PI / 180);
    let x = norm(cross([0, 1, 0], z)), y = cross(z, x); [x, y] = [x.map((v, i) => v * c + y[i] * s), y.map((v, i) => v * c - x[i] * s)];
    const F = f * Math.max(w, h);
    const P = p => { const d = sub(p, pos), q = dot(d, z); return [w / 2 + F * dot(d, x) / q, h / 2 + F * dot(d, y) / q, q]; };
    return { w, h, P, F, H: Board.homography([...Board.calPoints(), ...Board.EXTRA], [...Board.calPoints(), ...Board.EXTRA].map(([a, b]) => P([a, b, 0]))) };
  }
  // dart: { x, y, tilt (Grad nach oben), yaw, color }
  function render(cv, cam, darts = [], o = {}) {
    const { P, w, h } = cam; cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true }), at = (r, d) => P([...Board.polar(r, d), 0]);
    g.fillStyle = o.wall || '#8a7f72'; g.fillRect(0, 0, w, h);
    if (o.clutter) { g.fillStyle = '#b3202a'; g.fillRect(0, h * 0.86, w * 0.4, h * 0.1); g.fillStyle = '#a5672e'; g.fillRect(w * 0.8, 0, w * 0.2, h * 0.3); }
    const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(p => g.lineTo(p[0], p[1])); g.fill(); };
    const disc = (r, c) => poly(Array.from({ length: 120 }, (_, k) => at(r, k * 3)), c);
    disc(330, o.surround || '#1c1c20'); disc(225, '#141414');
    const pal = o.pal || { red: '#b8242e', green: '#12804a', cream: '#dccfae', black: '#1d1b1a' };
    const seg = (a, b, d, c) => { const p = []; for (let k = 0; k <= 9; k++) p.push(at(b, d - 9 + k * 2)); for (let k = 9; k >= 0; k--) p.push(at(a, d - 9 + k * 2)); poly(p, c); };
    for (let i = 0; i < 20; i++) { const d = i * 18, k = i % 2; seg(0, 170, d, k ? pal.cream : pal.black); seg(99, 107, d, k ? pal.green : pal.red); seg(162, 170, d, k ? pal.green : pal.red); }
    disc(15.9, pal.green); disc(6.35, pal.red);
    const S = cam.F / Math.hypot(...[P([0, 0, 0])[2]]);
    g.strokeStyle = '#a8a8a8'; g.lineWidth = Math.max(0.8, 1.2 * S); g.beginPath();
    for (const r of Object.values(Board.R)) for (let k = 0; k <= 120; k++) g[k ? 'lineTo' : 'moveTo'](...at(r, k * 3).slice(0, 2));
    for (let d = 9; d < 360; d += 18) { g.moveTo(...at(15.9, d).slice(0, 2)); g.lineTo(...at(170, d).slice(0, 2)); }
    g.stroke();
    g.fillStyle = '#ddd'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${30 * S}px sans-serif`;
    Board.ORDER.forEach((n, k) => g.fillText(n, ...at(197, k * 18).slice(0, 2)));
    const dir = t => { const a = (t.tilt || 0) * Math.PI / 180, b = (t.yaw || 0) * Math.PI / 180; return [Math.sin(b), -Math.sin(a), -Math.cos(a) * Math.cos(b)]; };
    const line = (a, b, wd, c) => { const p = P(a), q = P(b); g.strokeStyle = c; g.lineWidth = wd * cam.F / p[2]; g.lineCap = 'butt'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
    for (const t of darts) { // schwache Schatten vom LED-Ring
      const u = dir(t); g.globalAlpha = o.shadow ?? 0.1;
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; line([t.x, t.y, 0], [t.x + Math.cos(a) * 45, t.y + Math.sin(a) * 45, 0], 6, '#000'); }
      g.globalAlpha = 1;
    }
    for (const t of darts) {
      const u = dir(t), q = s => [t.x + u[0] * s, t.y + u[1] * s, u[2] * s];
      line(q(0), q(27), 2.3, '#9a9a9a'); line(q(27), q(77), 6.8, t.barrel || '#77787c'); line(q(77), q(115), 5, t.shaft || '#222');
      for (const e of [[0, 1, 0], [1, 0, 0]]) poly([[108, 0], [120, 18], [148, 18], [150, 0], [148, -18], [120, -18]].map(([s, v]) => { const b = q(s); return P([b[0] + e[0] * v, b[1] + e[1] * v, b[2]]); }), t.color || '#2b62c4');
    }
    if (o.hand) { g.fillStyle = '#c99a7c'; g.beginPath(); const p = at(o.hand, 100); g.ellipse(p[0], p[1], 260 * S, 90 * S, 0.5, 0, 7); g.fill(); }
    if (o.light) { const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, `rgba(255,240,210,${o.light})`); q.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
    if (o.noise !== 0) { const n = o.noise || 5, im = g.getImageData(0, 0, w, h), d = im.data, gain = o.gain || 1; for (let i = 0; i < d.length; i += 4) { const e = (Math.random() + Math.random() - 1) * 2 * n; d[i] = d[i] * gain + e; d[i + 1] = d[i + 1] * gain + e * 0.8; d[i + 2] = d[i + 2] * gain + e; } g.putImageData(im, 0, 0); }
    const im = g.getImageData(0, 0, w, h); return { data: im.data, w, h };
  }
  return { camera, render, rnd, seed: v => { seed = v; } };
})();
