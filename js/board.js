// Scheiben-Geometrie und Homographie.
// Koordinaten in mm: Bull = (0,0), x nach rechts, y nach unten. Winkel im Uhrzeigersinn ab oben.
const Board = (() => {
  const R = { bull: 6.35, outerBull: 15.9, tripleIn: 99, tripleOut: 107, doubleIn: 162, doubleOut: 170 };
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  // Kalibrierpunkte: Feldgrenzen am äusseren Rand des Doppelrings
  const CAL = [
    { label: '20 | 1', deg: 9 },
    { label: '6 | 10', deg: 99 },
    { label: '3 | 19', deg: 189 },
    { label: '11 | 14', deg: 279 },
  ];

  const polar = (r, deg) => { const a = deg * Math.PI / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };
  // Zusätzliche Punkte zum Feinjustieren: dazwischen auf dem Doppelring, plus Bull-Mitte
  const EXTRA = [45, 135, 225, 315].map(d => polar(R.doubleOut, d)).concat([[0, 0]]);
  const calPoints = () => CAL.map(c => polar(R.doubleOut, c.deg));

  // Gauss-Jordan mit Pivotsuche
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  // Homographie (3x3, zeilenweise), die src (mm) bestmöglich auf dst (Bild) abbildet.
  // 4 Punkte: exakt. Mehr Punkte: kleinste Quadrate, Messfehler gleichen sich aus.
  function homography(src, dst) {
    const s = R.doubleOut; // mm auf ungefähr -1..1 bringen, damit die Rechnung stabil bleibt
    let h = null;
    for (let round = 0; round < 5; round++) {
      const N = Array.from({ length: 8 }, () => Array(8).fill(0)), t = Array(8).fill(0);
      src.forEach(([X, Y], i) => {
        const x = X / s, y = Y / s, [u, v] = dst[i];
        const w = h ? 1 / (h[6] * x + h[7] * y + 1) : 1; // gewichtet, damit der Abstand im Bild zählt
        for (const [row, b] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) {
          for (let a = 0; a < 8; a++) {
            t[a] += w * w * row[a] * b;
            for (let c = 0; c < 8; c++) N[a][c] += w * w * row[a] * row[c];
          }
        }
      });
      h = solve(N, t);
      if (!h) return null;
      if (src.length === 4) break;
    }
    return [h[0] / s, h[1] / s, h[2], h[3] / s, h[4] / s, h[5], h[6] / s, h[7] / s, 1];
  }

  function invert([a, b, c, d, e, f, g, h, i]) {
    const m = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
    return m.map(v => v / m[8]);
  }

  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }

  // Verkettung: erst B, dann A
  function mul(A, B) {
    const m = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => { const r = i - i % 3, c = i % 3; return A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]; });
    return m.map(v => v / m[8]);
  }

  // Liegen die 4 Punkte im Uhrzeigersinn und bilden ein sauberes Viereck?
  function validQuad(p) {
    return p.length === 4 && p.every((a, i) => {
      const b = p[(i + 1) % 4], c = p[(i + 2) % 4];
      return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0;
    });
  }

  // Feld und Punktzahl zu einer Position in mm
  function score(x, y) {
    const r = Math.hypot(x, y);
    if (r <= R.bull) return { label: 'Bull', num: 25, mult: 2, value: 50 };
    if (r <= R.outerBull) return { label: '25', num: 25, mult: 1, value: 25 };
    if (r > R.doubleOut) return { label: '0', num: 0, mult: 0, value: 0 };
    const deg = (Math.atan2(x, -y) * 180 / Math.PI + 369) % 360;
    const num = ORDER[Math.floor(deg / 18)];
    const mult = r >= R.doubleIn ? 2 : r >= R.tripleIn && r <= R.tripleOut ? 3 : 1;
    return { label: ['', '', 'D', 'T'][mult] + num, num, mult, value: num * mult };
  }

  // Zeichnet das Scheibenraster; map(x, y) rechnet mm in Bildschirm-Pixel um
  function drawGrid(ctx, map, { color = '#ffd23f', fill = 'rgba(255,210,63,0.18)', width = 1.5, font = 15 } = {}) {
    const ring = (r) => {
      for (let k = 0; k < 120; k++) ctx[k ? 'lineTo' : 'moveTo'](...map(...polar(r, k * 3)));
      ctx.closePath();
    };
    ctx.fillStyle = fill;
    for (const [a, b] of [[R.tripleIn, R.tripleOut], [R.doubleIn, R.doubleOut]]) {
      ctx.beginPath(); ring(b); ring(a); ctx.fill('evenodd');
    }
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath();
    Object.values(R).forEach(ring);
    for (let deg = 9; deg < 360; deg += 18) {
      ctx.moveTo(...map(...polar(R.outerBull, deg)));
      ctx.lineTo(...map(...polar(R.doubleOut, deg)));
    }
    ctx.stroke();
    if (!font) return;
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${font}px "Avenir Next Condensed", "Arial Narrow", sans-serif`;
    ORDER.forEach((n, k) => ctx.fillText(n, ...map(...polar(190, k * 18))));
  }

  return { R, ORDER, CAL, EXTRA, polar, calPoints, homography, invert, mul, solve, apply, validQuad, score, drawGrid };
})();
