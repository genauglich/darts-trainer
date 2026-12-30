// Dart-Erkennung: neues Bild mit der Referenz vergleichen, neue Fläche finden, Spitze bestimmen.
// Gearbeitet wird im frontal umgerechneten Bild (N x N Punkte, MM pro Punkt, Bull in der Mitte).
const Detect = (() => {
  const N = 800, MM = 0.75, HALF = N * MM / 2;   // ±300 mm

  // Kamerabild { data, w, h } → frontales Bild (RGB), H = Scheibe (mm) → Bildpixel
  function flatten({ data, w, h }, H) {
    const out = new Uint8ClampedArray(N * N * 3);
    for (let j = 0, k = 0; j < N; j++) {
      const Y = (j + 0.5) * MM - HALF;
      for (let i = 0; i < N; i++, k += 3) {
        const X = (i + 0.5) * MM - HALF, q = H[6] * X + H[7] * Y + H[8];
        const x = (H[0] * X + H[1] * Y + H[2]) / q - 0.5, y = (H[3] * X + H[4] * Y + H[5]) / q - 0.5, a = Math.floor(x), b = Math.floor(y);
        if (!(q > 0) || a < 0 || b < 0 || a >= w - 1 || b >= h - 1) continue;
        const fx = x - a, fy = y - b, o = (b * w + a) * 4, p = o + w * 4;
        const A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, D = fx * fy;
        for (let c = 0; c < 3; c++) out[k + c] = data[o + c] * A + data[o + 4 + c] * B + data[p + c] * C + data[p + 4 + c] * D;
      }
    }
    return out;
  }

  // Brennweite in Bildpunkten, aus der Perspektive der Scheibe berechnet (Zoom und Tele ändern sie)
  function focal(H, w, h) {
    const L = Math.max(w, h), c = i => [H[i] - w / 2 * H[6 + i], H[3 + i] - h / 2 * H[6 + i], H[6 + i] * L], a = c(0), b = c(1);
    const p = a[0] * b[0] + a[1] * b[1], q = a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2, u = -(p * a[2] * b[2] * 4 + q * (a[2] ** 2 - b[2] ** 2)) / (4 * p * p + q * q);
    const flat = Math.sqrt((4 * p * p + q * q)) / (a[0] ** 2 + a[1] ** 2 + b[0] ** 2 + b[1] ** 2);   // fast frontal: nicht bestimmbar
    const f = u > 0 && flat > 0.06 ? 1 / Math.sqrt(u) : 0.8;
    return Math.min(12, Math.max(0.45, f)) * L;
  }

  // Fusspunkt der Kamera auf der Scheibenebene (mm). Darts zeigen im frontalen Bild von ihm weg.
  function cameraFoot(H, w, h) {
    const f = focal(H, w, h), cx = w / 2, cy = h / 2;
    const col = i => [(H[i] - cx * H[6 + i]) / f, (H[3 + i] - cy * H[6 + i]) / f, H[6 + i]];
    const a = col(0), b = col(1), t = col(2), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const l = 2 / (Math.hypot(...a) + Math.hypot(...b));
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return [-dot(a, t) * l * l, -dot(b, t) * l * l, Math.abs(dot(n, t)) * l ** 3]; // x, y und Abstand zur Scheibe
  }

  // Helligkeitsänderung der Kamera ausgleichen (Median des Verhältnisses pro Farbe)
  function gains(ref, cur) {
    return [0, 1, 2].map(c => {
      const q = [];
      for (let i = c; i < ref.length; i += 3 * 97) if (ref[i] > 25 && ref[i] < 235 && cur[i] > 5 && cur[i] < 250) q.push(cur[i] / ref[i]);
      return q.length > 200 ? q.sort((x, y) => x - y)[q.length >> 1] : 1;
    });
  }

  // Unterschied pro Punkt. Verschiebungen um einen Punkt (Wackeln beim Einschlag) zählen nicht.
  function difference(ref, cur) {
    const g = gains(ref, cur), d = new Float32Array(N * N), S = [0, 3, -3, 3 * N, -3 * N];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const o = (j * N + i) * 3, r = cur[o] / g[0], e = cur[o + 1] / g[1], u = cur[o + 2] / g[2]; let m = 1e9;
      for (const s of S) {
        const a = ref[o + s], b = ref[o + s + 1], c = ref[o + s + 2];
        // Schatten machen alle Farben gleichmässig dunkler: bis 25 % wird nicht mitgezählt
        const k = Math.min(1, Math.max(0.75, (r * a + e * b + u * c) / (a * a + b * b + c * c + 1)));
        const v = Math.max(Math.abs(r - k * a), Math.abs(e - k * b), Math.abs(u - k * c));
        if (v < m) m = v;
      }
      d[j * N + i] = m;
    }
    // leicht glätten gegen Bildrauschen
    const e = new Float32Array(N * N);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const o = j * N + i;
      e[o] = (4 * d[o] + 2 * (d[o - 1] + d[o + 1] + d[o - N] + d[o + N]) + d[o - N - 1] + d[o - N + 1] + d[o + N - 1] + d[o + N + 1]) / 16;
    }
    return e;
  }

  // Anteil der veränderten Fläche innerhalb von 200 mm
  function changed(ref, cur, d = difference(ref, cur)) {
    let n = 0, all = 0;
    for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
      if (Math.hypot(i - N / 2, j - N / 2) * MM > 200) continue;
      all++; if (d[j * N + i] > 30) n++;
    }
    return n / all;
  }

  // Zusammenhängende Flächen: schwache Punkte zählen nur, wenn sie an kräftigen hängen
  function blobs(d, low, high) {
    const lab = new Int32Array(N * N), out = [], st = [];
    for (let s = 0; s < d.length; s++) {
      if (d[s] < high || lab[s]) continue;
      const id = out.length + 1, px = []; lab[s] = id; st.push(s);
      while (st.length) {
        const o = st.pop(); px.push(o); const x = o % N, y = (o / N) | 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= N || v >= N) continue;
          const q = v * N + u; if (!lab[q] && d[q] >= low) { lab[q] = id; st.push(q); }
        }
      }
      out.push(px);
    }
    return out;
  }

  const mm = o => [(o % N + 0.5) * MM - HALF, (((o / N) | 0) + 0.5) * MM - HALF];

  function axis(P) {
    const n = P.length; let mx = 0, my = 0, a = 0, b = 0, c = 0;
    for (const [x, y] of P) { mx += x / n; my += y / n; }
    for (const [x, y] of P) { a += (x - mx) ** 2; b += (x - mx) * (y - my); c += (y - my) ** 2; }
    const t = 0.5 * Math.atan2(2 * b, a - c), l = Math.sqrt((a - c) ** 2 + 4 * b * b);
    return { mx, my, ux: Math.cos(t), uy: Math.sin(t), long: Math.sqrt((a + c + l) / 2 / n), short: Math.sqrt(Math.max(0, (a + c - l) / 2 / n)) };
  }

  // Aus einer Fläche die Spitze bestimmen
  function tip(P, foot, d, prior) {
    let { mx, my, ux, uy } = axis(P);
    // Ende bei der Kamera = Spitze. Zweites Merkmal: das Flight-Ende ist breiter.
    const away = [mx - foot[0], my - foot[1]], al = Math.hypot(...away) || 1, cos = (ux * away[0] + uy * away[1]) / al;
    const T = P.map(([x, y]) => (x - mx) * ux + (y - my) * uy).sort((x, y) => x - y), lo = T[(T.length * 0.01) | 0], hi = T[(T.length * 0.99) | 0], len = hi - lo;
    const spread = (a, b) => { let n = 0, s = 0; for (const [x, y] of P) { const t = (x - mx) * ux + (y - my) * uy; if (t >= a && t <= b) { n++; s += Math.abs((y - my) * ux - (x - mx) * uy); } } return n / Math.max(1, b - a) + 0 * s; };
    const wl = spread(lo, lo + len * 0.35), wh = spread(hi - len * 0.35, hi), byWidth = Math.log(wh / wl);
    const vote = cos * 1.2 + Math.max(-1, Math.min(1, byWidth)) * 0.8;
    if (vote < 0) { ux = -ux; uy = -uy; }
    // Mittellinie: Schwerpunkt jeder Scheibe quer zur Achse, schmale Scheiben zählen mehr
    for (let round = 0; round < 3; round++) {
      const bin = new Map();
      for (const [x, y] of P) {
        const t = (x - mx) * ux + (y - my) * uy, s = (y - my) * ux - (x - mx) * uy, k = Math.round(t / 1.5), q = bin.get(k) || [0, 0, 1e9, -1e9];
        q[0]++; q[1] += s; q[2] = Math.min(q[2], s); q[3] = Math.max(q[3], s); bin.set(k, q);
      }
      const ks = [...bin.keys()].sort((a, b) => a - b), k0 = ks[0], kn = ks[ks.length - 1];
      let sw = 0, st = 0, ss = 0, stt = 0, sts = 0;
      for (const k of ks) {
        const [n, s, a, b] = bin.get(k), wd = Math.max(3, b - a);
        if (k > k0 + (kn - k0) * 0.65) continue;            // Flight weglassen
        const w = Math.min(n, 12) / wd ** 2, t = k * 1.5, v = s / n; sw += w; st += w * t; ss += w * v; stt += w * t * t; sts += w * t * v;
      }
      const den = sw * stt - st * st; if (Math.abs(den) < 1e-9) break;
      const m = (sw * sts - st * ss) / den, q = (ss - m * st) / sw, a = Math.atan(m), c = Math.cos(a), z = Math.sin(a);
      mx += -uy * q; my += ux * q;
      [ux, uy] = [ux * c - uy * z, uy * c + ux * z];
    }
    // Die Metallspitze ist dünn und blass. Darum vom Barrel aus der Linie entlang nach vorn suchen,
    // wo sich das Bild auf der Linie stärker verändert hat als daneben, auch leicht gedreht oder verschoben.
    const px = (x, y) => { const i = Math.floor((x + HALF) / MM), j = Math.floor((y + HALF) / MM); return i >= 0 && j >= 0 && i < N && j < N ? d[j * N + i] : 0; };
    const ts = P.map(([x, y]) => [(x - mx) * ux + (y - my) * uy, Math.abs((y - my) * ux - (x - mx) * uy)]).filter(q => q[1] < 5).map(q => q[0]).sort((a, b) => a - b);
    if (ts.length < 5) return null;
    const front = ts[Math.min(4, ts.length - 1)], from = front + Math.min(45, 0.35 * len);
    const hidden = (x, y) => { const i = Math.floor((x + HALF) / MM), j = Math.floor((y + HALF) / MM); return prior && i >= 0 && j >= 0 && i < N && j < N && prior[j * N + i] > 16; };
    let win = { v: -1 };
    for (let a = -4; a <= 4; a++) for (let q = -3; q <= 3; q++) {
      const w = a * 0.0175, vx = ux * Math.cos(w) - uy * Math.sin(w), vy = uy * Math.cos(w) + ux * Math.sin(w);
      const bx = mx + ux * from - uy * q * 0.6, by = my + uy * from + ux * q * 0.6;
      let sum = 0, top = 0, end = 0;
      for (let t = 0; t < from - front + 65; t += 0.5) {
        const x = bx - vx * t, y = by - vy * t;
        const side = (px(x - vy * 4, y + vx * 4) + px(x + vy * 4, y - vx * 4)) / 2;
        const v = Math.min(30, px(x, y)) - 0.6 * Math.min(30, side) - 7;
        sum += v < 0 && hidden(x, y) ? 0 : v;               // von einem früheren Dart verdeckt: kein Hinweis auf das Ende
        if (sum > top) { top = sum; end = t; }
      }
      if (top > win.v) win = { v: top, x: bx - vx * end, y: by - vy * end, vx, vy };
    }
    if (win.v <= 0) return null;
    const { x, y } = win; ux = win.vx; uy = win.vy;
    let sure = 1;
    // Ein ganzer Dart (rund 140 mm lang) wäre aus dieser Richtung so lang im Bild:
    const full = Math.hypot(x - foot[0], y - foot[1]) * 130 / Math.max(200, foot[2] - 130), back = ts[Math.floor(ts.length * 0.98)], seen = from - front + back - from + Math.hypot(x - (mx + ux * front), y - (my + uy * front));
    if (len < 30 || seen < 0.7 * full) sure -= 0.4;
    if (cos * (vote < 0 ? -1 : 1) < 0.3) sure -= 0.3;                       // Richtung passt nicht zur Kamera
    if (Math.sign(byWidth) !== Math.sign(vote) && Math.abs(byWidth) > 0.3) sure -= 0.3;
    return { x, y, ux, uy, len, sure, full, whole: seen >= 0.7 * full };
  }

  const amount = (d, o) => { let s = 0; for (const k of o) s += Math.min(60, d[k]); return s; };
  // Wie viel von einem Dart ist noch zu sehen (0 = Stelle sieht aus wie leer, 1 = steckt noch)? d = Unterschied zur leeren Scheibe
  const left = (d, mask) => amount(d, mask.o) / Math.max(1, mask.s);
  // Alles, was anders ist als bei der leeren Scheibe, als eine Fläche
  function maskAll(d) { const o = Int32Array.from(blobs(d, 16, 34).filter(b => b.length * MM * MM > 60).flat()); return { o, s: amount(d, o) }; }

  // Alle neuen Darts zwischen ref und cur
  // empty = leere Scheibe, um zu wissen, wo frühere Darts stecken
  function find(ref, cur, foot, empty) {
    const d = difference(ref, cur), area = changed(ref, cur, d);
    if (area > 0.25) return { area, darts: [] };
    const prior = empty && empty !== ref ? difference(empty, ref) : null;
    const all = blobs(d, 16, 34).map(px => { const P = px.map(mm); return { P, a: P.length * MM * MM, ax: axis(P) }; }).filter(b => b.a > 12).sort((p, q) => q.a - p.a);
    // Ein Dart zerfällt oft in Stücke (Barrel, Schaft, Flight), weil der Untergrund ähnlich aussieht.
    // Stücke gehören zusammen, wenn sie in Blickrichtung hintereinander liegen.
    const info = all.map(b => {
      const { mx, my, ux, uy, long, short } = b.ax, v = [mx - foot[0], my - foot[1]], l = Math.hypot(...v) || 1, away = [v[0] / l, v[1] / l];
      const slim = long > 7 && long > 2.6 * short, sg = ux * away[0] + uy * away[1] < 0 ? -1 : 1;
      return { away, slim, dir: slim ? [ux * sg, uy * sg] : away };
    });
    const reach = (b, u) => { let lo = 1e9, hi = -1e9; for (const [x, y] of b.P) { const t = (x - b.ax.mx) * u[0] + (y - b.ax.my) * u[1]; if (t < lo) lo = t; if (t > hi) hi = t; } return [lo, hi]; };
    const root = all.map((_, i) => i), top = i => root[i] === i ? i : (root[i] = top(root[i]));
    all.forEach((a, i) => all.forEach((b, k) => {
      if (i === k) return;                                   // a vorne (näher bei der Spitze), b dahinter
      const dx = b.ax.mx - a.ax.mx, dy = b.ax.my - a.ax.my, l = Math.hypot(dx, dy), u = [dx / l, dy / l];
      if (u[0] * info[i].away[0] + u[1] * info[i].away[1] < 0.8) return;
      if (l - reach(a, u)[1] + reach(b, u)[0] > 80) return;
      for (const [q, sgn] of [[i, 1], [k, -1]]) {
        if (!info[q].slim) continue;
        const [ex, ey] = info[q].dir, t = (dx * ex + dy * ey), s = Math.abs(dy * ex - dx * ey);
        if (t < 0 || s > 6 + 0.13 * t) return;
      }
      root[top(k)] = top(i);
    }));
    const groups = new Map();
    all.forEach((b, i) => { const r = top(i), g = groups.get(r) || { P: [], a: 0 }; g.P = g.P.concat(b.P); g.a += b.a; groups.set(r, g); });
    const main = [...groups.values()].filter(g => g.a > 110).sort((p, q) => q.a - p.a).filter((g, i, l) => g.a > 0.3 * l[0].a);
    main.forEach(g => { g.ax = axis(g.P); });
    const darts = main.map(m => {
      const t = tip(m.P, foot, d, prior); if (!t || t.len < 14) return null;
      if (m.ax.short > 24 || m.ax.short / m.ax.long > 0.75) t.sure -= 0.4;  // eher zwei Darts oder etwas anderes
      const o = Int32Array.from(m.P, ([x, y]) => Math.floor((y + HALF) / MM) * N + Math.floor((x + HALF) / MM));
      return { ...t, area: m.a, mask: { o, s: amount(d, o) } };   // mask: wo dieser Dart im Bild liegt
    }).filter(Boolean);
    // Reste hinter einem anderen Fund (z.B. ein einzelnes Flight) gehören zu diesem Dart
    const rest = darts.filter(b => !b.whole && darts.some(a => {
      if (a === b) return false;
      const dx = b.x - a.x, dy = b.y - a.y, t = dx * a.ux + dy * a.uy;
      return t > 10 && t < 1.2 * a.full && Math.abs(dy * a.ux - dx * a.uy) < 12 + 0.2 * t;
    }));
    return { area, darts: darts.filter(b => !rest.includes(b)) };
  }

  // Welche Felder kommen in Frage? Quer zum Dart ist die Spitze auf side mm genau, längs nur auf along mm.
  function options(b, side, along) {
    const seen = new Map(), ux = b.ux || 0, uy = b.uy || 1;
    for (const r of [0, 0.25, 0.5, 0.75, 1]) for (let k = 0; k < 16; k++) {
      const s = r * side * Math.sin(k * Math.PI / 8), t = r * along * Math.cos(k * Math.PI / 8), x = b.x + ux * t - uy * s, y = b.y + uy * t + ux * s, f = Board.score(x, y);
      if (!seen.has(f.label)) seen.set(f.label, { ...f, x, y });
    }
    return [...seen.values()];
  }

  // Muss die App nachfragen? Liefert die Auswahl oder null
  function doubt(b, several) {
    if (b.sure < 0.65 || several) return options(b, 5, 9).slice(0, 4);
    return options(b, 1.5, 2.5).length > 1 ? options(b, 2.5, 7).slice(0, 4) : null;
  }

  return { N, MM, HALF, focal, flatten, cameraFoot, difference, changed, left, maskAll, find, options, doubt };
})();
