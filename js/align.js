// Automatisch ausrichten: sucht die farbigen Ringe und die Feldgrenzen und rechnet daraus das Raster.
// Bild = { data (RGBA), w, h }, H = Homographie Scheibe (mm) → Bild (Pixel).
const Align = (() => {
  const { polar, R } = Board;

  // Startlagen ohne Vorwissen: Schwerpunkt und Form der rot/grünen Flächen, von mehreren Stellen aus gesucht.
  // Annahme: die 20 ist oben.
  function guesses(img) {
    const { data, w, h } = img, L = Math.max(w, h), step = Math.max(1, Math.round(L / 400)), pts = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const o = (y * w + x) * 4, r = data[o], g = data[o + 1], m = Math.max(r, g, data[o + 2]);
      if (m > 40 && Math.abs(r - g) > 0.33 * m) pts.push(x, y);
    }
    const RMS = 141; // mittlerer Abstand der farbigen Flächen vom Bull (mm)
    const cut = (195 / RMS) ** 2 * 2, found = [];
    for (const rad of [0.1, 0.18, 0.3]) for (let gy = 0.15; gy < 0.9; gy += 0.14) for (let gx = 0.15; gx < 0.9; gx += 0.14) {
      const v = (rad * L * RMS / 170) ** 2 / 2;
      let c = { x: gx * w, y: gy * h, xx: v, xy: 0, yy: v, det: v * v }, n = 0;
      for (let round = 0; round < 12; round++) {
        let sx = 0, sy = 0, xx = 0, xy = 0, yy = 0; n = 0;
        for (let i = 0; i < pts.length; i += 2) {
          const x = pts[i], y = pts[i + 1], dx = x - c.x, dy = y - c.y;
          if ((dx * dx * c.yy - 2 * dx * dy * c.xy + dy * dy * c.xx) / c.det > cut) continue;
          n++; sx += x; sy += y; xx += x * x; xy += x * y; yy += y * y;
        }
        if (n < 80) break;
        const x = sx / n, y = sy / n, a = xx / n - x * x, b = xy / n - x * y, d = yy / n - y * y, old = c;
        c = { x, y, xx: a, xy: b, yy: d, det: a * d - b * b };
        if (!(c.det > 1)) { n = 0; break; }
        if (Math.abs(old.x - x) + Math.abs(old.y - y) + Math.abs(old.det / c.det - 1) < 0.02) break;
      }
      if (n < 80) continue;
      const size = Math.sqrt(c.det), same = found.find(f => Math.hypot(f.x - c.x, f.y - c.y) < 0.12 * Math.sqrt(size) && Math.abs(f.size / size - 1) < 0.12);
      if (same) { same.votes++; continue; }
      // Farbanteil der Ellipse: bei einer Scheibe rund 20 % der Fläche
      found.push({ ...c, size, votes: 1, fill: n * step * step / (size * Math.PI * 2 / RMS / RMS * 170 * 170) });
    }
    return found.filter(f => f.fill > 0.04 && f.fill < 0.45).sort((a, b) => b.votes - a.votes).slice(0, 8).map(c => {
      const s = Math.sqrt(c.det), t = Math.sqrt(c.xx + c.yy + 2 * s), k = Math.SQRT2 / RMS / t; // Wurzel der Kovarianz = Form ohne Drehung
      return [(c.xx + s) * k, c.xy * k, c.x, c.xy * k, (c.yy + s) * k, c.y, 0, 0, 1];
    });
  }

  // Farbwerte an einer Stelle der Scheibe: [rot minus grün, Helligkeit]
  function sampler(img, H) {
    const { data, w, h } = img;
    return (X, Y) => {
      const q = H[6] * X + H[7] * Y + H[8], x = (H[0] * X + H[1] * Y + H[2]) / q - 0.5, y = (H[3] * X + H[4] * Y + H[5]) / q - 0.5;
      const i = Math.floor(x), j = Math.floor(y);
      if (!(q > 0) || i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return null;
      const fx = x - i, fy = y - j, o = (j * w + i) * 4, p = o + w * 4;
      const v = c => (data[o + c] * (1 - fx) + data[o + 4 + c] * fx) * (1 - fy) + (data[p + c] * (1 - fx) + data[p + 4 + c] * fx) * fy;
      const r = v(0), g = v(1);
      return [r - g, (r + g + v(2)) / 3];
    };
  }

  const STEP = 0.5;
  // Beste Verschiebung d (mm): val(k) = Messwert bei k*STEP, kern = [von, bis, Gewicht] in mm
  function best(val, W, reach, kern) {
    const n = Math.round((W + reach) / STEP), P = new Float64Array(2 * n + 2);
    for (let k = -n; k <= n; k++) { const v = val(k * STEP); if (v == null) return null; P[k + n + 1] = P[k + n] + v; }
    const sc = d => { let s = 0; for (const [a, b, g] of kern) { const i = d + Math.round(a / STEP) + n, j = d + Math.round(b / STEP) + n + 1; s += g * (P[j] - P[i]) / (j - i); } return s; };
    const m = Math.round(W / STEP); let bd = 0, bs = -Infinity;
    for (let d = -m; d <= m; d++) { const s = sc(d); if (s > bs) { bs = s; bd = d; } }
    if (Math.abs(bd) === m) return { d: bd * STEP, c: bs, edge: true };
    const l = sc(bd - 1), r = sc(bd + 1), q = l - 2 * bs + r;
    return { d: (bd + (q < 0 ? (l - r) / (2 * q) : 0)) * STEP, c: bs };
  }

  function measure(img, H, win) {
    const at = sampler(img, H), out = [];
    // Ringe: farbiges Band von 8 mm Breite, quer dazu gesucht
    for (const mid of [103, 166]) for (let deg = 0; deg < 360; deg += 3) {
      if (Math.abs((deg + 9) % 18 - 0) < 3 || (deg + 9) % 18 > 15) continue;
      const s = Math.sin(deg * Math.PI / 180), c = -Math.cos(deg * Math.PI / 180);
      const m = best(t => { const v = at((mid + t) * s, (mid + t) * c); return v && Math.abs(v[0]); }, win, 10, [[-3.5, 3.5, 1], [-10, -5, -0.5], [5, 10, -0.5]]);
      out.push({ kind: mid, m, x: mid * s, y: mid * c, nx: s, ny: c });
    }
    // Feldgrenzen: Wechsel rot/grün auf den Ringen, schwarz/hell dazwischen
    for (const r of [60, 80, 103, 120, 135, 150, 166]) for (let k = 0; k < 20; k++) {
      const col = r === 103 || r === 166, deg = 9 + 18 * k, gap = r * Math.PI / 10, W = Math.min(win, gap * 0.45), L = Math.min(8, gap * 0.35);
      const sign = (k % 2 ? -1 : 1) * (col ? -1 : 1);
      const m = best(t => { const v = at(...polar(r, deg + t / r * 180 / Math.PI)); return v && sign * v[col ? 0 : 1]; }, W, L, [[1, L, 1], [-L, -1, -1]]);
      const a = deg * Math.PI / 180;
      out.push({ kind: col ? 'f' : 'g', m, x: r * Math.sin(a), y: -r * Math.cos(a), nx: Math.cos(a), ny: Math.sin(a) });
    }
    // Nur deutliche Kanten zählen, gemessen an den kräftigen der gleichen Art
    for (const kind of [103, 166, 'f', 'g']) {
      const g = out.filter(o => o.kind === kind), cs = g.map(o => o.m ? o.m.c : 0).sort((a, b) => b - a), ref = Math.max(16, cs[Math.floor(cs.length * 0.3)] * 0.4);
      g.forEach(o => { o.ok = !!o.m && !o.m.edge && o.m.c > ref; });
    }
    return out;
  }

  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

  // kleine Korrektur G (nahe Identität), die alle Messungen möglichst gut erklärt
  function correct(ms) {
    const S = R.doubleOut;
    let p = null;
    const rows = ms.map(o => {
      const x = (o.x + o.nx * o.m.d) / S, y = (o.y + o.ny * o.m.d) / S, { nx, ny } = o, e = nx * x + ny * y;
      return { a: [nx * x, nx * y, nx, ny * x, ny * y, ny, -e * x, -e * y], b: -o.m.d / S };
    });
    const res = r => p ? r.a.reduce((s, v, i) => s + v * p[i], -r.b) * S : r.b * S;
    for (let round = 0; round < 6; round++) {
      const sc = round ? Math.max(0.3, 2 * median(rows.map(r => Math.abs(res(r))))) : 1e9;
      const N = Array.from({ length: 8 }, () => Array(8).fill(0)), t = Array(8).fill(0);
      for (const r of rows) {
        const w = 1 / (1 + (res(r) / sc) ** 2) ** 2;
        for (let i = 0; i < 8; i++) { t[i] += w * r.a[i] * r.b; for (let j = 0; j < 8; j++) N[i][j] += w * r.a[i] * r.a[j]; }
      }
      for (let i = 0; i < 8; i++) N[i][i] += 1e-6;
      p = Board.solve(N, t); if (!p) return null;
    }
    return [1 + p[0], p[1], p[2] * S, p[3], 1 + p[4], p[5] * S, p[6] / S, p[7] / S, 1];
  }

  // Verfeinert eine grobe Lage. Liefert { H, err (mm), cover (0..1), ok }
  function refine(img, H) {
    for (const win of [22, 22, 20, 16, 12, 9, 7, 5, 4, 4]) {
      const ms = measure(img, H, win).filter(o => o.ok);
      if (ms.length < 40) return { ok: false, cover: 0, err: 99, H };
      const G = correct(ms); if (!G) return { ok: false, cover: 0, err: 99, H };
      H = Board.mul(H, Board.invert(G));
      if (!H.every(Number.isFinite)) return { ok: false, cover: 0, err: 99, H };
    }
    const all = measure(img, H, 5), good = all.filter(o => o.ok && Math.abs(o.m.d) < 2);
    const cover = Math.min(...[[103, 166], ['f', 'g']].map(ks => good.filter(o => ks.includes(o.kind)).length / all.filter(o => ks.includes(o.kind)).length));
    const err = good.length ? Math.sqrt(good.reduce((s, o) => s + o.m.d ** 2, 0) / good.length) : 99;
    return { H, cover, err, ok: cover > 0.55 && err < 1.1 };
  }

  // Probiert bekannte Lagen, danach die Suche im ganzen Bild
  function find(img, starts = []) {
    let top = null;
    const turn = d => { const a = d * Math.PI / 180, c = Math.cos(a), t = Math.sin(a); return H => Board.mul(H, [c, -t, 0, t, c, 0, 0, 0, 1]); };
    let gs; const auto = () => gs || (gs = guesses(img));
    for (const list of [() => starts, auto, () => auto().slice(0, 4).map(turn(10)), () => auto().slice(0, 4).map(turn(-10))]) for (const H of list()) {
      const r = refine(img, H);
      if (!top || r.cover > top.cover) top = r;
      if (r.ok) return r;
    }
    return top || { ok: false, cover: 0, err: 99 };
  }

  return { find, refine, guesses };
})();
