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
    if (mode === 'halve') return aims.map((a, k) => { // Zahl: gemessen wird zum Triple. Beliebiges Doppel/Triple: zum nächsten
      const d = darts[k]; if (!a || d.bounce || d.x == null) return a;
      if (a[0] === '*') return Board.ORDER.map(n => a[1] + n).sort((p, q) => dist([d.x, d.y], center(p)) - dist([d.x, d.y], center(q)))[0];
      return +a ? 'T' + a : a;
    });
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
        const c = aim && center(aim), s = Board.score(d.x, d.y), a = aim && Modes.parse(aim), goal = info[i].aims[k] || null;
        out.push({ x: d.x, y: d.y, k, goal, aim, dx: c ? d.x - c[0] : null, dy: c ? d.y - c[1] : null, hit: !!a && (game.mode === 'halve' ? Modes.hits(goal, s) : s.num === a.num && (a.mult === 1 || s.mult === a.mult)) });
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

  // Treffer und Abweichung pro Feldtyp oder Ziel: [Name, Treffer, Darts, mm]
  function groups(mode, darts) {
    const by = new Map(), name = d => mode === 'halve' ? Modes.label(d.goal) : Modes.typeOf(d.aim);
    darts.filter(d => d.aim).forEach(d => { const g = by.get(name(d)) || [0, 0, 0]; g[0] += d.hit; g[1]++; g[2] += Math.hypot(d.dx, d.dy); by.set(name(d), g); });
    return [...by].map(([k, [h, n, s]]) => [k, h, n, s / n]);
  }

  function drift(m) {
    const x = Math.round(Math.abs(m.mx)), y = Math.round(Math.abs(m.my)), p = [];
    if (x >= 2) p.push(`${x} mm ${m.mx < 0 ? 'links' : 'rechts'}`);
    if (y >= 2) p.push(`${y} mm ${m.my < 0 ? 'hoch' : 'tief'}`);
    return p.join(', ') || 'genau in der Mitte';
  }

  // 1-2 Hinweise in Worten: [Beobachtung, Tipp]. Nur was sich klar vom Zufall abhebt.
  const MIN = 9;
  function tips(darts) {
    const a = darts.filter(d => d.aim), n = a.length, m = measure(a), out = [];
    if (n < MIN) return [];
    const mean = (l, f) => l.reduce((s, d) => s + f(d), 0) / l.length, sd = (l, f) => { const c = mean(l, f); return Math.sqrt(l.reduce((s, d) => s + (f(d) - c) ** 2, 0) / Math.max(1, l.length - 1)); };
    const X = d => d.dx, Y = d => d.dy, own = d => Math.hypot(d.dx - m.mx, d.dy - m.my), sx = sd(a, X), sy = sd(a, Y), mm = v => `${Math.round(Math.abs(v))} mm`;
    const how = v => Math.abs(v) < 15 ? 'knapp' : 'deutlich';
    const add = (score, text, tip) => out.push({ score, text, tip });
    // Unterschied zweier Gruppen in Standardfehlern
    const gap = (p, q, f) => (mean(q, f) - mean(p, f)) / Math.max(0.5, Math.hypot(sd(p, f) / Math.sqrt(p.length), sd(q, f) / Math.sqrt(q.length)));

    const zx = Math.abs(m.mx) / Math.max(0.5, sx / Math.sqrt(n)), zy = Math.abs(m.my) / Math.max(0.5, sy / Math.sqrt(n));
    if (Math.abs(m.mx) > 5 && zx > 2.6) {
      const r = m.mx > 0; add(zx, `Du triffst meist ${how(m.mx)} ${r ? 'rechts' : 'links'} vom Ziel (im Schnitt ${mm(m.mx)}).`, `Achte darauf, dass Ellbogen und Hand gerade aufs Ziel zeigen. Bleibt es so, steh ein paar Zentimeter weiter ${r ? 'links' : 'rechts'}.`);
    }
    if (Math.abs(m.my) > 5 && zy > 2.6) {
      const low = m.my > 0, t20 = a.filter(d => d.aim === 'T20').length > n / 2;
      add(zy, low ? `Du landest oft ${how(m.my)} unter ${t20 ? 'dem Triple' : 'dem Ziel'} (im Schnitt ${mm(m.my)} zu tief).` : `Du landest oft ${how(m.my)} über ${t20 ? 'dem Triple' : 'dem Ziel'} (im Schnitt ${mm(m.my)} zu hoch).`,
        low ? 'Halte den Ellbogen oben und streck den Arm nach dem Loslassen ganz durch, bis die Finger aufs Ziel zeigen.' : 'Lass den Dart einen Hauch später los und wirf nicht fester als nötig.');
    }
    if (n >= 18) {
      const k = Math.floor(n / 3), p = a.slice(0, k), q = a.slice(-k), z = gap(p, q, own), v1 = Math.round(mean(p, own)), v2 = Math.round(mean(q, own));
      if (z > 2.4 && v2 > v1 * 1.25) add(z + 1, `Deine Streuung wird gegen Ende grösser (${v1} → ${v2} mm).`, 'Nimm dir vor jeder Aufnahme einen ruhigen Atemzug und spiel lieber zwei kurze Spiele als ein langes.');
      if (z < -2.4 && v1 > v2 * 1.25) add(-z, `Du wirst im Lauf des Spiels genauer (${v1} → ${v2} mm).`, 'Wirf dich vor dem ersten Spiel fünf Minuten ein, dann startest du schon so gut.');
    }
    const g = [0, 1, 2].map(k => a.filter(d => d.k === k));
    if (g[0].length > 7 && g[2].length > 7) {
      const D = d => Math.hypot(d.dx, d.dy), z = gap(g[0], g[2], D), v1 = Math.round(mean(g[0], D)), v3 = Math.round(mean(g[2], D));
      if (z > 2.4 && v3 > v1 * 1.25) add(z, `Dein dritter Dart liegt weiter daneben als der erste (${v3} statt ${v1} mm).`, 'Setz vor dem dritten Dart kurz ab und visier neu an, statt schnell nachzuwerfen.');
      if (z < -2.4 && v1 > v3 * 1.25) add(-z, `Dein erster Dart liegt weiter daneben als der dritte (${v1} statt ${v3} mm).`, 'Visier den ersten Dart bewusst länger an. Er gibt den beiden anderen die Richtung.');
    }
    if (n >= 15) {
      if (sy > 1.6 * sx) add(1.5 + sy / sx, `Du streust viel mehr in der Höhe (${mm(sy)}) als seitlich (${mm(sx)}).`, 'Das Tempo wechselt von Wurf zu Wurf. Wirf jeden Dart gleich zügig und lass immer am selben Punkt los.');
      if (sx > 1.6 * sy) add(1.5 + sx / sy, `Du streust viel mehr seitlich (${mm(sx)}) als in der Höhe (${mm(sy)}).`, 'Halt den Oberkörper ruhig und führ den Arm wie ein Pendel gerade nach vorn.');
    }
    if (!out.length) add(0, `Deine Darts liegen gleichmässig ums Ziel, kein einseitiger Fehler (Streuung ${mm(m.spread)}).`, 'Jetzt lohnt sich reines Wiederholen: ein Scoring-Drill auf ein Feld macht die Gruppe enger.');
    return out.sort((p, q) => q.score - p.score).slice(0, 2);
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

  // Das Ziel ist immer die Mitte. Ein einzelnes Ziel: echte Scheibe dahinter. Mehrere: alle Ziele übereinandergelegt.
  function drawAround(cv, darts) {
    const g = cv.getContext('2d'), N = cv.width, a = darts.filter(d => d.aim), m = measure(darts);
    const far = a.map(d => Math.hypot(d.dx, d.dy)).sort((x, y) => x - y)[Math.floor(a.length * 0.9)] || 0, step = far > 65 ? 40 : far > 33 ? 20 : 10, max = step * 4, s = N / 2 / (max * 1.06), c = N / 2;
    g.clearRect(0, 0, N, N); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${N / 26}px -apple-system, sans-serif`;
    const one = a.length && a.every(d => d.aim === a[0].aim) ? a[0].aim : '';
    if (one) {
      const [x, y] = center(one), f = { cx: c - x * s, cy: c - y * s, s };
      drawFace(g, f); g.fillStyle = 'rgba(7,10,18,.45)'; g.fillRect(0, 0, N, N); drawAim(one, f, g);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${N / 26}px -apple-system, sans-serif`;
    }
    for (let k = 4; k; k--) { g.beginPath(); g.arc(c, c, k * step * s, 0, 7); g.fillStyle = k % 2 ? '#1d2740' : '#161d30'; if (!one) g.fill(); g.lineWidth = 2; g.strokeStyle = one ? 'rgba(241,243,248,.45)' : '#2e3854'; g.stroke(); }
    a.forEach(d => { const k = Math.min(1, max / Math.max(1, Math.hypot(d.dx, d.dy))); dot(g, c + d.dx * k * s, c + d.dy * k * s, N / 75, color(d)); });
    if (m) spreadMark(g, c + m.mx * s, c + m.my * s, s, m);
    for (const [w, l] of [[13, '#0d1220'], [6, '#ffd23f']]) { // Ziel: gelbes Fadenkreuz genau in der Mitte, zuoberst
      g.lineWidth = w; g.strokeStyle = l; g.beginPath(); g.arc(c, c, 24, 0, 7);
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(c + x * 14, c + y * 14); g.lineTo(c + x * 38, c + y * 38); } g.stroke();
    }
    g.fillStyle = one ? '#f1f3f8' : '#a3abbd'; for (let k = 1; k <= 4; k++) g.fillText(k * step + (k === 4 ? ' mm' : ''), c, c + (k * step - step * 0.2) * s);
  }

  return { center, aimsOf, collect, measure, tips, MIN, groups, drift, drawMap, drawAround, GUESS };
})();
