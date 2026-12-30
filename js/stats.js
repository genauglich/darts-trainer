'use strict';
// Trefferkarte und Streuung eines Spiels. mm, Bull = 0/0, y nach unten.
const Stats = (() => {
  const GUESS = ['x01', 'c121', 'co'];                 // hier kennt die App das Ziel nicht sicher, sie nimmt den üblichen Weg an
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  function center(label) {
    const f = Modes.parse(label), R = Board.R;
    if (f.num === 25) return [0, 0];
    const r = f.mult === 3 ? (R.tripleIn + R.tripleOut) / 2 : f.mult === 2 ? (R.doubleIn + R.doubleOut) / 2 : (R.tripleOut + R.doubleIn) / 2;
    return Board.polar(r, Board.ORDER.indexOf(f.num) * 18);
  }

  // Worauf wurde gezielt? Beim Punktesammeln gilt das Standard-Ziel, ausser die Darts liegen klar um ein anderes Triple.
  // Beim Checkout gilt der empfohlene (oder angetippte) Weg.
  const TRIPLES = ['T20', 'T19', 'T18', 'T17', 'T16', 'T15'];
  function aimsOf(mode, darts, info) {
    const aims = darts.map((_, k) => info.aims[k] || null);
    if (!GUESS.includes(mode)) return aims;
    const pos = d => [d.x, d.y], free = darts.map((d, k) => !d.bounce && d.x != null && !!aims[k] && (info.free ? !!info.free[k] : aims[k] === 'T20')), on = darts.filter((_, k) => free[k]);
    if (on.length) {
      const far = l => on.reduce((s, d) => s + dist(pos(d), center(l)), 0) / on.length, std = aims[free.indexOf(true)];
      const top = TRIPLES.map(l => [far(l), l]).sort((a, b) => a[0] - b[0])[0];
      if (top[1] !== std && top[0] < 0.5 * far(std) && top[0] < (on.length > 1 ? 45 : 20)) aims.forEach((_, k) => { if (free[k]) aims[k] = top[1]; });
    }
    return aims.map((a, k) => { const d = darts[k]; return a && d.x != null && !d.bounce && dist(pos(d), center(a)) > 80 ? null : a; });   // offensichtlich auf etwas anderes gezielt
  }

  // Alle Darts einer Person: { x, y, aim, dx, dy, hit }, aim = null wenn unklar. blind = ohne Position (eingetippt, Abpraller)
  function collect(game, info, player) {
    const out = []; let blind = 0;
    game.turns.forEach((t, i) => {
      if (!info[i] || info[i].p !== player) return;
      const aims = aimsOf(game.mode, t.darts, info[i]);
      t.darts.forEach((d, k) => {
        if (d.bounce || d.x == null) { blind++; return; }
        const aim = aims[k];
        const c = aim && center(aim), s = Board.score(d.x, d.y), a = aim && Modes.parse(aim);
        out.push({ x: d.x, y: d.y, aim, dx: c ? d.x - c[0] : null, dy: c ? d.y - c[1] : null, hit: !!a && s.num === a.num && (a.mult === 1 || s.mult === a.mult) });
      });
    });
    return { darts: out, blind };
  }

  // Mittlere Abweichung vom Ziel, Streuung um den eigenen Mittelpunkt, Ellipse mit rund zwei Dritteln der Darts
  function measure(darts) {
    const a = darts.filter(d => d.aim), n = a.length;
    if (n < 3) return null;
    const mean = f => a.reduce((s, d) => s + f(d), 0) / n, mx = mean(d => d.dx), my = mean(d => d.dy);
    const xx = mean(d => (d.dx - mx) ** 2), yy = mean(d => (d.dy - my) ** 2), xy = mean(d => (d.dx - mx) * (d.dy - my));
    const h = (xx + yy) / 2, q = Math.hypot((xx - yy) / 2, xy), k = 1.48 * Math.sqrt(n / (n - 1));
    return { n, mx, my, off: mean(d => Math.hypot(d.dx, d.dy)), spread: mean(d => Math.hypot(d.dx - mx, d.dy - my)), hits: a.filter(d => d.hit).length,
      ell: { a: k * Math.sqrt(h + q), b: k * Math.sqrt(Math.max(0, h - q)), rot: Math.atan2(2 * xy, xx - yy) / 2 } };
  }

  function drift(m) {
    const x = Math.round(Math.abs(m.mx)), y = Math.round(Math.abs(m.my)), p = [];
    if (x >= 2) p.push(`${x} mm ${m.mx < 0 ? 'links' : 'rechts'}`);
    if (y >= 2) p.push(`${y} mm ${m.my < 0 ? 'hoch' : 'tief'}`);
    return p.join(', ') || 'genau in der Mitte';
  }

  const dot = (g, x, y, r, c) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = r / 3.5; g.strokeStyle = '#0d1220'; g.stroke(); };
  function spreadMark(g, x, y, s, m) {                 // Ellipse und Mittelpunkt der Treffer
    for (const [w, c] of [[9, '#0d1220'], [5, '#fff']]) {
      g.lineWidth = w; g.strokeStyle = c;
      if (m.n >= 5) { g.beginPath(); g.ellipse(x, y, m.ell.a * s, m.ell.b * s, m.ell.rot, 0, 7); g.stroke(); }
      g.beginPath(); g.moveTo(x - 13, y); g.lineTo(x + 13, y); g.moveTo(x, y - 13); g.lineTo(x, y + 13); g.stroke();
    }
  }
  const color = d => d.hit ? '#2fd07a' : '#ffd23f';

  function drawMap(cv, darts, aim) {
    const g = cv.getContext('2d'), N = cv.width, c = aim ? center(aim) : [0, 0];
    // Einzelnes Ziel: heranzoomen, aber so, dass (fast) alle Darts im Bild bleiben
    const far = darts.map(d => Math.max(Math.abs(d.x - c[0]), Math.abs(d.y - c[1]))).sort((a, b) => a - b)[Math.floor(darts.length * 0.95)] || 0;
    const s = N / 412 * (aim ? Math.min(3, Math.max(1.5, 180 / (far + 12))) : 1), f = { cx: N / 2 - c[0] * s, cy: N / 2 - c[1] * s, s };
    g.clearRect(0, 0, N, N); drawFace(g, f);
    if (aim) drawAim(aim, f, g);
    darts.forEach(d => { const k = Math.min(1, 200 / Math.max(1, Math.hypot(d.x, d.y))); dot(g, f.cx + d.x * k * f.s, f.cy + d.y * k * f.s, N / 75, color(d)); });
    const m = aim && measure(darts);
    if (m) spreadMark(g, f.cx + (c[0] + m.mx) * f.s, f.cy + (c[1] + m.my) * f.s, f.s, m);
  }

  // Alle Ziele übereinandergelegt: wie liegen die Darts zum jeweiligen Ziel?
  function drawAround(cv, darts) {
    const g = cv.getContext('2d'), N = cv.width, a = darts.filter(d => d.aim), m = measure(darts);
    const far = a.map(d => Math.hypot(d.dx, d.dy)).sort((x, y) => x - y)[Math.floor(a.length * 0.9)] || 0, step = far > 60 ? 40 : 20, max = step * 4, s = N / 2 / (max * 1.06), c = N / 2;
    g.clearRect(0, 0, N, N); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${N / 26}px -apple-system, sans-serif`;
    for (let k = 4; k; k--) { g.beginPath(); g.arc(c, c, k * step * s, 0, 7); g.fillStyle = k % 2 ? '#1d2740' : '#161d30'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#2e3854'; g.stroke(); }
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(c, c, 4 * s, 0, 7); g.fill();
    a.forEach(d => { const k = Math.min(1, max / Math.max(1, Math.hypot(d.dx, d.dy))); dot(g, c + d.dx * k * s, c + d.dy * k * s, N / 75, color(d)); });
    if (m) spreadMark(g, c + m.mx * s, c + m.my * s, s, m);
    g.fillStyle = '#a3abbd'; for (let k = 1; k <= 4; k++) g.fillText(k * step + (k === 4 ? ' mm' : ''), c, c + (k * step - step * 0.2) * s);
  }

  return { center, aimsOf, collect, measure, drift, drawMap, drawAround, GUESS };
})();
