'use strict';
// Werfen: Bild beobachten, neue Darts erkennen, Aufnahme zählen, korrigieren und speichern.
const TICK = 120, QUIET = 5;      // Bild muss 5 x 120 ms ruhig sein
const PL = { on: false };

const field = d => d.bounce ? { label: 'Abpr.', value: 0 } : Board.score(d.x, d.y);
const total = t => t ? t.darts.reduce((s, d) => s + field(d).value, 0) : 0;

function startPlay() {
  Object.assign(PL, { on: true, session: new Date().toISOString(), state: 'start', empty: null, ref: null, turn: null, sel: null, drag: null, last: null,
    quiet: 0, since: 0, visible: 0, wait: false, resync: false, spread: 0, blocked: 0, frames: [], flash: '', points: 0, turns: 0, error: '' });
  S.front = false; S.tap = null;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render();
}
function stopPlay() {
  if (PL.turn && !PL.turn.closed) closeTurn();
  Object.assign(PL, { on: false, empty: null, ref: null, frames: [] });
  render();
}

/* ---------- Beobachten ---------- */
const tiny = document.createElement('canvas'); tiny.width = tiny.height = 96;
const tinyCtx = tiny.getContext('2d', { willReadFrequently: true });
function motion() {
  const [w, h] = size(), H = boardToImage(activeCalib());
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (let d = 0; d < 360; d += 30) { const [x, y] = Board.apply(H, ...Board.polar(230, d)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1);
  tinyCtx.drawImage(video, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, 0, 0, 96, 96);
  const p = tinyCtx.getImageData(0, 0, 96, 96).data, g = new Uint8Array(96 * 96);
  for (let i = 0; i < g.length; i++) g[i] = (p[i * 4] + 2 * p[i * 4 + 1] + p[i * 4 + 2]) >> 2;
  let n = 0;
  if (PL.last) for (let i = 0; i < g.length; i++) if (Math.abs(g[i] - PL.last[i]) > 16) n++;
  PL.last = g;
  return n / g.length;
}

setInterval(() => {
  if (!PL.on || document.hidden || S.source !== 'camera' || video.readyState < 2 || !activeCalib()) return;
  const now = Date.now();
  if (motion() > 0.002) {
    PL.quiet = 0;
    if (PL.state === 'ready') setState('motion');
    return;
  }
  PL.quiet++;
  if (PL.quiet === QUIET || (PL.quiet > QUIET && now - PL.since > 3000)) { PL.since = now; analyse(); }
}, TICK);

function setState(s) { if (PL.state !== s) { PL.state = s; renderPlay(); } }

function analyse() {
  const img = grabFrame(), [w, h] = [img.w, img.h];
  if (!PL.visible) { // Keine Darts in der Scheibe: Raster still nachziehen
    const r = Align.refine(img, pixelH(activeCalib(), w, h));
    if (r.ok) adopt(r.H, img);
    else if (!PL.empty) { const f = Align.find(img); if (f.ok) adopt(f.H, img); }
  }
  const H = pixelH(activeCalib(), w, h), cur = Detect.flatten(img, H);
  PL.foot = Detect.cameraFoot(H, w, h);
  if (!PL.empty) {
    PL.empty = PL.ref = cur; PL.visible = 0; PL.wait = false; PL.blocked = 0;
    PL.frames = [frame('leer')];
    return setState('ready');
  }

  // Stecken noch Darts? Sonst ist die Aufnahme fertig.
  if (PL.visible) {
    const left = Detect.changed(PL.empty, cur);
    if (left < 0.25 * PL.spread && !Detect.find(PL.empty, cur, PL.foot).darts.length) {
      closeTurn();
      PL.empty = PL.ref = cur; PL.visible = 0; PL.wait = false; PL.spread = 0; PL.blocked = 0;
      return setState('ready');
    }
  }
  if (PL.resync) { // Dart von Hand eingetragen: aktuelles Bild als neuen Stand nehmen
    PL.resync = false; PL.ref = cur; PL.spread = Detect.changed(PL.empty, cur);
    PL.visible = PL.spread > 0.0008 ? Math.max(1, PL.visible) : 0;
  }
  const open = PL.turn && !PL.turn.closed;
  if (PL.wait || (open && PL.turn.darts.length >= 3)) {
    if (!PL.visible) { if (open) closeTurn(); PL.wait = false; PL.empty = PL.ref = cur; return setState('ready'); }
    return setState('pull');
  }

  const r = Detect.find(PL.ref, cur, PL.foot, PL.empty);
  if (r.area > 0.12) { // Hand, Körper oder verschobenes Handy
    if (!PL.blocked) PL.blocked = Date.now();
    else if (followMove(img)) return;
    return PL.state === 'blocked' ? renderPlay() : setState('blocked');
  }
  PL.blocked = 0;
  let news = r.darts;
  if (PL.visible && news.length) { // Wurde ein Dart herausgezogen statt geworfen? Dann sieht es dort wieder aus wie leer.
    const d = Detect.difference(PL.empty, cur), at = (x, y) => d[Math.min(Detect.N - 1, Math.max(0, Math.floor((y + Detect.HALF) / Detect.MM))) * Detect.N + Math.min(Detect.N - 1, Math.max(0, Math.floor((x + Detect.HALF) / Detect.MM)))];
    news = news.filter(b => { let s = 0; for (let t = 4; t < 104; t += 4) s += Math.min(60, at(b.x + b.ux * t, b.y + b.uy * t)); return s / 25 > 12; });
    if (!news.length) return setState('pull');
  }
  if (!news.length) {
    if (!PL.visible && r.area < 0.0006) PL.empty = PL.ref = cur; // langsamen Lichtwechsel mitnehmen
    return setState(PL.visible && PL.state === 'pull' ? 'pull' : 'ready');
  }
  if (!open) newTurn();
  news.sort((a, b) => b.sure - a.sure).slice(0, 3 - PL.turn.darts.length).forEach(b => {
    const low = b.sure < 0.65 || news.length > 1, ask = Detect.doubt(b, news.length > 1);
    PL.turn.darts.push({ x: b.x, y: b.y, auto: { x: b.x, y: b.y, sure: b.sure }, ask, low });
    PL.visible++;
  });
  PL.sel = null; PL.ref = cur; PL.spread = Detect.changed(PL.empty, cur);
  PL.frames.push(frame('dart' + PL.turn.darts.length));
  saveImage(PL.turn.id);
  if (PL.turn.darts.length >= 3) PL.wait = true;
  saveTurn();
  PL.state = PL.wait ? 'pull' : 'ready';
  PL.flash = field(PL.turn.darts[PL.turn.darts.length - 1]).label;   // kurz gross zeigen, was erkannt wurde
  clearTimeout(PL.flashT); PL.flashT = setTimeout(() => { PL.flash = ''; renderPlay(); }, 1200);
  renderPlay();
}

// Wurde das Handy verschoben? Dann neu ausrichten und weitermachen, wenn die Scheibe danach wieder gleich aussieht.
function followMove(img) {
  let r = Align.refine(img, pixelH(activeCalib(), img.w, img.h));
  if (!r.ok) r = Align.find(img);
  if (!r.ok) return false;
  const cur = Detect.flatten(img, r.H);
  if (Detect.changed(PL.ref, cur) > 0.06) return false;
  saveCalib(ptsFromH(r.H, img.w, img.h));
  PL.ref = cur; PL.blocked = 0;
  if (!PL.visible) PL.empty = cur; else PL.spread = Detect.changed(PL.empty, cur);
  setState(PL.wait ? 'pull' : 'ready');
  return true;
}

/* ---------- Aufnahme ---------- */
function newTurn() {
  PL.turn = { id: Date.now(), at: new Date().toISOString(), session: PL.session, darts: [], closed: false };
  PL.frames = PL.frames.filter(f => f.name === 'leer').slice(-1);
}
function closeTurn() {
  const t = PL.turn; if (!t || t.closed) return;
  t.closed = true; PL.turns++; saveTurn();
}
function saveTurn() {
  const t = PL.turn; if (!t) return;
  const c = S.calib;
  const rec = {
    id: t.id, at: t.at, session: t.session, mode: 'frei', closed: t.closed, total: total(t), size: size(),
    calib: { pts: c.pts, extra: c.extra || [] },   // Lage der Scheibe im Bild (0..1), damit lassen sich mm in Bildpunkte umrechnen
    darts: t.darts.map(d => ({ x: d.bounce ? null : d.x, y: d.bounce ? null : d.y, field: field(d).label, value: field(d).value,
      source: d.bounce ? 'abpraller' : !d.auto ? 'hand' : d.edited ? 'korrigiert' : 'erkannt', auto: d.auto || null, open: !!d.ask })),
  };
  Store.put('turns', rec).then(() => { PL.error = ''; }).catch(() => { PL.error = 'Speichern ging nicht. Ist der Speicher voll?'; renderPlay(); });
}

const snap = document.createElement('canvas');
function shot(max, q) {
  const [w, h] = size(), k = Math.min(1, max / Math.max(w, h));
  snap.width = Math.round(w * k); snap.height = Math.round(h * k);
  snap.getContext('2d').drawImage(video, 0, 0, snap.width, snap.height);
  return new Promise(ok => snap.toBlob(ok, 'image/jpeg', q));
}
function frame(name) { const f = { name, blob: null }; shot(1920, 0.88).then(b => { f.blob = b; }); return f; }
function saveImage(id) { shot(1280, 0.8).then(blob => blob && Store.put('images', { id, blob })).catch(() => {}); }

// Bilder der letzten Aufnahme weitergeben, um die Erkennung zu verbessern
async function shareFrames() {
  const files = PL.frames.filter(f => f.blob).map(f => new File([f.blob], `darts-${f.name}.jpg`, { type: 'image/jpeg' }));
  const info = { version: VERSION, size: size(), calib: S.calib, darts: PL.turn ? PL.turn.darts : [] };
  files.push(new File([JSON.stringify(info)], 'darts-info.txt', { type: 'text/plain' }));
  if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); } catch { /* abgebrochen */ } return; }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }
}

/* ---------- Korrigieren ---------- */
function changedByHand() { saveTurn(); renderPlay(); }
function addDart(d) {
  if (!PL.turn || (PL.turn.closed && PL.turn.darts.length >= 3)) newTurn();
  if (PL.turn.darts.length >= 3) return -1;
  const i = PL.turn.darts.push(d) - 1;
  if (!PL.turn.closed) {
    if (!d.bounce) PL.resync = true;
    if (PL.turn.darts.length >= 3) PL.wait = true;
    PL.since = 0;
  }
  return i;
}
function playDown(x, y, id) {
  const f = frontRect(), t = PL.turn, m = [(x - f.cx) / f.s, (y - f.cy) / f.s];
  let i = -1, best = 26;
  if (t) t.darts.forEach((d, k) => { if (d.bounce) return; const e = Math.hypot(d.x * f.s + f.cx - x, d.y * f.s + f.cy - y); if (e < best) { best = e; i = k; } });
  if (i < 0) {
    if (PL.state === 'start' || (t && t.darts.length >= 3)) { PL.sel = null; return renderPlay(); }
    i = addDart({ x: m[0], y: m[1], auto: null });
  }
  PL.sel = i; PL.drag = { id, x, y };
  changedByHand();
}
function playMove(x, y) {
  const d = PL.turn.darts[PL.sel], s = frontRect().s * 2;   // halbe Fingergeschwindigkeit, damit man genau trifft
  if (!d || (x === PL.drag.x && y === PL.drag.y)) return;
  d.x += (x - PL.drag.x) / s; d.y += (y - PL.drag.y) / s;
  if (d.auto) d.edited = true;
  d.ask = null; PL.drag.x = x; PL.drag.y = y;
  renderPlay();
}
function playUp() { PL.drag = null; changedByHand(); }

function initPlay() {
  $('btnPlay').onclick = startPlay;
  $('btnEnd').onclick = stopPlay;
  $('btnBounce').onclick = () => {
    if (PL.sel != null) { PL.turn.darts.splice(PL.sel, 1); PL.sel = null; if (!PL.turn.closed) { PL.wait = false; if (PL.state === 'pull') PL.state = 'ready'; } }
    else if (addDart({ bounce: true, auto: null }) < 0) return;
    changedByHand();
  };
  $('btnNext').onclick = () => {
    if (PL.sel != null) { PL.sel = null; return renderPlay(); }
    closeTurn();
    if (PL.visible) { PL.wait = true; PL.state = 'pull'; }
    renderPlay();
  };
  $('btnEmpty').onclick = () => { closeTurn(); PL.empty = null; PL.blocked = 0; PL.since = 0; setState('start'); };
  document.querySelectorAll('.chip').forEach((c, i) => { c.onclick = () => { if (PL.turn && PL.turn.darts[i]) { PL.sel = PL.sel === i ? null : i; renderPlay(); } }; });
}

/* ---------- Anzeige ---------- */
function renderPlay() {
  if (!PL.on) return;
  const t = PL.turn, darts = t ? t.darts : [], ask = darts.findIndex(d => d.ask);
  $('sum').textContent = total(t);
  $('playInfo').classList.toggle('old', !!t && t.closed);
  document.querySelectorAll('.chip').forEach((c, i) => {
    const d = darts[i];
    c.textContent = d ? field(d).label : '–';
    c.className = 'chip' + (d ? ' set' : '') + (d && d.ask ? ' ask' : '') + (d && PL.sel === i ? ' sel' : '');
    c.setAttribute('aria-label', d ? `Dart ${i + 1}: ${field(d).label}${d.ask ? ', unsicher' : ''}` : `Dart ${i + 1}: noch nicht geworfen`);
  });
  const n = t && !t.closed ? darts.length : 0;
  const [sig, main, sub] = {
    start: ['wait', 'Moment', 'Scheibe leer lassen'], motion: ['wait', 'Warten', 'Es bewegt sich noch etwas'],
    ready: ['ready', 'Wirf!', n ? `Dart ${n + 1} von 3` : 'Neue Aufnahme'],
    blocked: ['blocked', 'Stopp', 'Scheibe verdeckt oder Handy verschoben'], pull: ['pull', 'Darts ziehen', `${total(t)} Punkte`],
  }[PL.state];
  const big = PL.flash || main;
  $('go').className = `go s-${sig}` + (big.length > 7 ? ' long' : '');
  $('goMain').textContent = big; $('goSub').textContent = PL.error || (PL.flash && sig === 'ready' ? `erkannt. ${sub}: wirf!` : sub);
  $('frame').className = 'frame s-' + sig;
  $('playStat').className = 'pstat s-' + (PL.error ? 'blocked' : sig);
  const l = playLayout(); Object.assign($('dock').style, l.dock);

  const box = $('ask');
  box.hidden = ask < 0 || !!PL.drag;
  $('go').hidden = !box.hidden;                    // Rückfrage braucht den Platz, das Signal steht dann oben und im Rahmen
  $('playStat').textContent = box.hidden ? '' : main;
  if (ask >= 0) {
    const d = darts[ask];
    $('askText').textContent = d.low ? `Dart ${ask + 1} sehe ich nicht gut. Was stimmt? Oder auf der Scheibe verschieben.` : `Dart ${ask + 1} ist knapp. Was stimmt? Sonst auf der Scheibe verschieben.`;
    $('askOpts').replaceChildren(...d.ask.map((o, k) => {
      const b = document.createElement('button'); b.className = 'btn' + (k ? '' : ' primary'); b.textContent = o.label === '0' ? 'Daneben' : o.label;
      b.onclick = () => { if (k) { d.x = o.x; d.y = o.y; d.edited = true; } d.ask = null; changedByHand(); };
      return b;
    }));
  }
  $('btnEmpty').hidden = !(PL.state === 'blocked' && Date.now() - PL.blocked > 2500);
  $('btnBounce').textContent = PL.sel != null ? 'Löschen' : 'Abpraller';
  $('btnBounce').disabled = PL.sel == null && (PL.state === 'start' || (!!t && !t.closed && darts.length >= 3));
  $('btnNext').textContent = PL.sel != null ? 'Fertig' : 'Weiter';
  $('btnNext').disabled = PL.sel == null && (!t || t.closed);
  const s = PL.sel != null && PL.drag ? darts[PL.sel] : null;
  $('field').hidden = !s; if (s) $('field').textContent = field(s).label;
  draw();
}

// Platz aufteilen: Scheibe plus Feld fürs Signal, darunter (hoch) oder daneben (quer)
function playLayout() {
  const W = stage.clientWidth, H = stage.clientHeight, m = 6;
  if (W > H * 1.15) {
    const size = Math.min(H, W - 200) - 2 * m, w = W - size - 2 * m;
    return { size, cx: W - m - size / 2, cy: H / 2, dock: { left: '0', top: '0', width: w + 'px', height: H + 'px' } };
  }
  const size = Math.min(W, H - 150) - 2 * m, h = H - size - 2 * m;
  return { size, cx: W / 2, cy: m + size / 2, dock: { left: '0', top: H - h + 'px', width: W + 'px', height: h + 'px' } };
}

// Farbige Scheibe mit den Darts der Aufnahme
function drawPlay() {
  const f = frontRect(), W = stage.clientWidth, H = stage.clientHeight, at = (x, y) => [f.cx + x * f.s, f.cy + y * f.s], R = Board.R;
  ctx.fillStyle = '#070a12'; ctx.fillRect(0, 0, W, H);
  const disc = (r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(f.cx, f.cy, r * f.s, 0, 7); ctx.fill(); };
  disc(203, '#161d30');
  Board.ORDER.forEach((n, i) => {
    const a = (i * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10;
    for (const [r, c] of [[R.doubleOut, i % 2 ? '#1d7a4c' : '#b02a33'], [R.doubleIn, i % 2 ? '#d9cfb4' : '#20242f'], [R.tripleOut, i % 2 ? '#1d7a4c' : '#b02a33'], [R.tripleIn, i % 2 ? '#d9cfb4' : '#20242f']]) {
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(f.cx, f.cy); ctx.arc(f.cx, f.cy, r * f.s, a, b); ctx.fill();
    }
  });
  disc(R.outerBull, '#1d7a4c'); disc(R.bull, '#b02a33');
  ctx.fillStyle = '#f1f3f8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${Math.max(13, 20 * f.s)}px "Avenir Next Condensed", "Arial Narrow", sans-serif`;
  Board.ORDER.forEach((n, k) => ctx.fillText(n, ...at(...Board.polar(187, k * 18))));
  (PL.turn ? PL.turn.darts : []).forEach((d, i) => {
    if (d.bounce) return;
    const k = Math.min(1, 200 / Math.max(1, Math.hypot(d.x, d.y))), [x, y] = at(d.x * k, d.y * k), r = 11;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = d.ask ? '#0d1220' : '#ffd23f'; ctx.fill();
    ctx.lineWidth = PL.sel === i ? 5 : 2.5; ctx.strokeStyle = PL.sel === i ? '#fff' : d.ask ? '#ffd23f' : '#0d1220'; ctx.stroke();
    ctx.fillStyle = d.ask ? '#ffd23f' : '#141006'; ctx.font = '700 15px "Avenir Next Condensed", sans-serif'; ctx.fillText(d.ask ? '?' : i + 1, x, y + 1);
  });
}
