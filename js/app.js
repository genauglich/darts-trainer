'use strict';
const VERSION = '0.15.0';
const KEY = 'darts.calib';          // gespeicherte Kalibrierung
const KEY_CAM = 'darts.camera';     // Kamera wurde schon einmal erlaubt
const KEY_LENS = 'darts.lens';      // gewählte Kamera und Zoom: { id, label, zoom }
const VIEW_MM = 205;                // Frontalansicht zeigt ±205 mm

const $ = id => document.getElementById(id);
const stage = $('stage'), video = $('video'), photo = $('photo'), overlay = $('overlay'), frontal = $('frontal');
const ctx = overlay.getContext('2d');

const S = {
  source: null,       // null | 'camera' | 'photo'
  stream: null,
  calib: load(),      // { pts: [[x,y] x4], extra: [[x,y]|null x5] (0..1 im Bild), portrait, at }
  photoCalib: null,   // Kalibrierung fürs Testfoto, wird nicht gespeichert
  editing: false,
  pts: [],
  extra: [],          // gezogene Zusatzpunkte, Reihenfolge wie Board.EXTRA
  drag: null,         // { i, id, x, y }, i ab 4 = Zusatzpunkt
  auto: null,         // Ergebnis von «Automatisch ausrichten»: { ok, err }
  lens: (() => { try { return JSON.parse(localStorage.getItem(KEY_LENS)) || {}; } catch { return {}; } })(),
  cams: [],           // wählbare Kameras
  hw: null,           // Zoom-Bereich der Kamera, falls sie selbst zoomen kann
  dig: 1,             // sonst: Bildmitte vergrössern
  hint: '',           // wohin das Handy muss, damit die Scheibe gut im Bild ist
  grid: true,
  front: false,
  view: 'home',       // home | setup | live
  tap: null,          // angetippte Stelle (mm) zur Kontrolle
};

function load() {
  try { const c = JSON.parse(localStorage.getItem(KEY)); return c && c.pts && c.pts.length === 4 ? c : null; } catch { return null; }
}

/* ---------- Bildquelle ---------- */
const media = () => S.source === 'photo' ? photo : video;
const size = () => S.source === 'photo' ? [photo.naturalWidth, photo.naturalHeight] : [Math.round(video.videoWidth / S.dig), Math.round(video.videoHeight / S.dig)];
// Ausschnitt des (gezoomten) Bildes zeichnen, x/y/w/h in Bildpunkten wie size()
function drawMedia(c, x, y, w, h, dx, dy, dw, dh) {
  const [W, H] = size(), ox = S.source === 'camera' ? (video.videoWidth - W) / 2 : 0, oy = S.source === 'camera' ? (video.videoHeight - H) / 2 : 0;
  c.drawImage(media(), x + ox, y + oy, w, h, dx, dy, dw, dh);
}

// Rechteck, in dem das Bild auf der Bühne liegt (object-fit: contain)
function rect() {
  const [w, h] = size(), W = stage.clientWidth, H = stage.clientHeight;
  if (!w || !h) return null;
  const s = Math.min(W / w, H / h);
  return { x: (W - w * s) / 2, y: (H - h * s) / 2, w: w * s, h: h * s };
}

async function startCamera(auto) {
  if (S.starting) return;                              // sonst beendet die zweite Anfrage auf dem iPhone die erste
  S.starting = true;
  $('camError').hidden = true;
  $('btnCamera').disabled = true;
  try {
    if (!navigator.mediaDevices) throw new Error('nocam');
    stopCamera();
    const big = (S.lens.zoom || 1) > 1.3 ? { width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 1920 }, height: { ideal: 1080 } };
    const ask = v => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...v, ...big } });
    S.stream = await (S.lens.id ? ask({ deviceId: { exact: S.lens.id } }).catch(e => { if (e.name === 'NotAllowedError') throw e; return ask({ facingMode: { ideal: 'environment' } }); }) : ask({ facingMode: { ideal: 'environment' } }));
    const mine = S.stream;
    mine.getVideoTracks()[0].addEventListener('ended', () => { // iPhone hat die Kamera beendet: gleich wieder starten
      if (S.source !== 'camera' || S.stream !== mine) return;
      S.source = null; endEdit(); render();
      setTimeout(() => { if (!document.hidden && !S.source) startCamera(true); }, 1000);
    });
    video.srcObject = S.stream;
    S.source = 'camera';
    localStorage.setItem(KEY_CAM, '1');
    await listCams(); await applyZoom();
    render();
    await video.play().catch(() => {});
    keepAwake();
  } catch (e) {
    if (!auto) {
      $('camError').hidden = false;
      $('camError').textContent =
        e.name === 'NotAllowedError' ? 'Die Kamera ist nicht freigegeben. Tippe nochmals und wähle «Erlauben». Kommt keine Frage: Einstellungen → Apps → Safari → Kamera → «Fragen» oder «Erlauben».'
        : e.name === 'NotReadableError' ? 'Die Kamera wird gerade von einer anderen App benutzt. Schliess sie und versuch es nochmals.'
        : 'Keine Kamera gefunden.';
    }
  }
  $('btnCamera').disabled = false; S.starting = false;
  render();
}

/* ---------- Kamerawahl und Zoom ---------- */
const saveLens = () => localStorage.setItem(KEY_LENS, JSON.stringify(S.lens));
async function listCams() {
  try {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId), back = all.filter(d => !/front|vorder|vorn|facetime|selfie/i.test(d.label));
    S.cams = (back.length ? back : all).map((d, i) => ({ id: d.deviceId, label: d.label || `Kamera ${i + 1}` }));
  } catch { S.cams = []; }
  const t = S.stream && S.stream.getVideoTracks()[0], now = t && t.getSettings ? t.getSettings().deviceId : '';
  // Kennungen können sich ändern: dann über den Namen wiederfinden
  const same = S.lens.label && !S.cams.some(c => c.id === S.lens.id) && S.cams.find(c => c.label === S.lens.label);
  if (same && same.id !== now) { S.lens.id = same.id; saveLens(); }
  $('lens').replaceChildren(...S.cams.map(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = c.label; o.selected = c.id === now; return o; }));
}
async function pickLens(id) {
  const c = S.cams.find(x => x.id === id); if (!c) return;
  S.lens = { id, label: c.label, zoom: 1 }; saveLens();
  S.calib = null; localStorage.removeItem(KEY); live.next = 0; live.miss = 0;
  await startCamera(false);
}
const zoomMax = () => S.hw ? Math.min(10, S.hw.max / S.hw.min) : 5;
// Kann die Kamera selbst zoomen, macht sie es (schärfer). Sonst wird die Bildmitte vergrössert.
async function applyZoom() {
  const t = S.stream && S.stream.getVideoTracks()[0]; if (!t) return;
  let z = Math.max(1, S.lens.zoom || 1); S.hw = null;
  try { const c = t.getCapabilities && t.getCapabilities().zoom; if (c && c.max > c.min * 1.5) S.hw = { min: Math.max(1, c.min), max: c.max }; } catch { /* kennt der Browser nicht */ }
  z = Math.min(z, zoomMax());
  if (S.hw) { try { await t.applyConstraints({ advanced: [{ zoom: S.hw.min * z }] }); S.dig = 1; } catch { S.hw = null; S.dig = z; } } else S.dig = z;
  if (!S.hw && z > 1.3 && video.videoWidth && Math.max(video.videoWidth, video.videoHeight) < 2500) { try { await t.applyConstraints({ width: { ideal: 3840 }, height: { ideal: 2160 } }); } catch { /* bleibt bei Full HD */ } }
  video.style.transform = S.dig > 1 ? `scale(${S.dig})` : '';
  S.lens.zoom = z; $('zoom').max = zoomMax(); $('zoom').value = z; $('zoomText').textContent = z.toFixed(1).replace('.', ',') + '×';
}
async function setZoom(z) {
  const old = S.lens.zoom || 1; S.lens.zoom = Math.min(zoomMax(), Math.max(1, z));
  await applyZoom(); saveLens();
  const k = S.lens.zoom / old; if (S.calib && k !== 1) { // Raster wandert mit dem Zoom mit, die Feinausrichtung kommt von selbst
    const f = p => p && [(p[0] - 0.5) * k + 0.5, (p[1] - 0.5) * k + 0.5];
    S.calib = { ...S.calib, pts: S.calib.pts.map(f), extra: (S.calib.extra || []).map(f) }; localStorage.setItem(KEY, JSON.stringify(S.calib));
  }
  live.next = Date.now() + 300; render();
}
// So weit zoomen, dass die Scheibe das Bild gut füllt
function fitZoom() {
  const c = activeCalib(); if (!c) return setZoom(1);
  const b = extent(boardToImage(c), 225), far = Math.max(0.5 - b[0], b[2] - 0.5, 0.5 - b[1], b[3] - 0.5);
  setZoom((S.lens.zoom || 1) * 0.47 / far);
}
// Rechteck um den Kreis mit Radius r: [links, oben, rechts, unten]
function extent(H, r) {
  const p = Array.from({ length: 24 }, (_, k) => Board.apply(H, ...Board.polar(r, k * 15))), xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// Was muss man am Handy ändern? H = gefundene Lage in Bildpunkten, sonst wird anhand der Farben geschätzt
function placing(img, H) {
  const g = H || Align.guesses(img)[0]; if (!g) return 'Keine Scheibe im Bild. Handy auf die Scheibe richten';
  const [x0, y0, x1, y1] = extent(g, 185), side = [];
  if (x0 < 0 && x1 > img.w || y0 < 0 && y1 > img.h) return (S.lens.zoom || 1) > 1 ? 'Zu nah: weniger Zoom' : 'Zu nah: Handy weiter weg';
  if (y0 < 0) side.push('oben'); if (y1 > img.h) side.push('unten'); if (x0 < 0) side.push('links'); if (x1 > img.w) side.push('rechts');
  if (!H && !side.length) { // angeschnittene Scheibe: die Farben liegen am Bildrand
    const x = (x0 + x1) / 2 / img.w, y = (y0 + y1) / 2 / img.h;
    if (y < 0.28) side.push('oben'); if (y > 0.72) side.push('unten'); if (x < 0.3) side.push('links'); if (x > 0.7) side.push('rechts');
  }
  if (side.length) return `Handy nach ${side.join(' und ')} drehen`;
  if (Math.min(x1 - x0, y1 - y0) < 0.42 * Math.min(img.w, img.h)) return 'Scheibe ist klein: «Zoom anpassen» tippen';
  return H ? '' : 'Nicht klar zu sehen. Verdeckt, unscharf oder zu dunkel?';
}
$('lens').onchange = e => pickLens(e.target.value);
$('zoom').oninput = e => { $('zoomText').textContent = (+e.target.value).toFixed(1).replace('.', ',') + '×'; if (!S.hw) video.style.transform = `scale(${e.target.value})`; };
$('zoom').onchange = e => setZoom(+e.target.value);
$('btnFit').onclick = fitZoom;

function stopCamera() {
  if (S.stream) S.stream.getTracks().forEach(t => t.stop());
  S.stream = null;
}

// Bildschirm bleibt an, solange die Kamera läuft
async function keepAwake() {
  try { if (navigator.wakeLock && (S.source === 'camera' || PL.on)) await navigator.wakeLock.request('screen'); } catch { /* nicht schlimm */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden || S.source === 'photo' || !localStorage.getItem(KEY_CAM)) return;
  const t = S.stream && S.stream.getVideoTracks()[0];
  if (!t || t.readyState === 'ended') startCamera(true);
  else { video.play().catch(() => {}); keepAwake(); }
});

$('btnCamera').onclick = () => startCamera(false);
$('btnPhoto').onclick = () => {
  if (PL.on) return shareFrames();
  if (S.source === 'photo') { S.source = null; S.photoCalib = null; endEdit(); render(); if (localStorage.getItem(KEY_CAM)) startCamera(true); }
  else $('filePhoto').click();
};
$('filePhoto').onchange = e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const url = URL.createObjectURL(f);
  photo.onload = () => { URL.revokeObjectURL(url); stopCamera(); S.source = 'photo'; S.photoCalib = null; endEdit(); render(); };
  photo.src = url;
};

// Aktuelles Bild in voller Auflösung (höchstens 1920 Punkte)
const grabCv = document.createElement('canvas'), grabCx = grabCv.getContext('2d', { willReadFrequently: true });
function grabFrame(max = 1920) {
  const [w, h] = size(), k = Math.min(1, max / Math.max(w, h)), W = Math.round(w * k), Hh = Math.round(h * k);
  if (grabCv.width !== W || grabCv.height !== Hh) { grabCv.width = W; grabCv.height = Hh; }
  drawMedia(grabCx, 0, 0, w, h, 0, 0, W, Hh);
  return { data: grabCx.getImageData(0, 0, W, Hh).data, w: W, h: Hh };
}

/* ---------- Kalibrierung ---------- */
const portrait = () => { const [w, h] = size(); return h > w; };
function activeCalib() {
  if (S.source === 'photo') return S.photoCalib;
  return S.calib && size()[0] && S.calib.portrait === portrait() ? S.calib : null;
}

// Homographie: Scheibe (mm) → Bild (0..1)
function boardToImage({ pts, extra = [] }) {
  if (!Board.validQuad(pts)) return null;
  const src = Board.calPoints(), dst = [...pts];
  extra.forEach((p, k) => { if (p) { src.push(Board.EXTRA[k]); dst.push(p); } });
  return Board.homography(src, dst);
}
const imageToBoard = c => Board.invert(boardToImage(c));

// Wie weit liegen die gesetzten Punkte im Schnitt neben dem Raster (mm)?
function deviation(c) {
  const inv = imageToBoard(c), ref = [...Board.calPoints(), ...Board.EXTRA];
  const d = [...c.pts, ...c.extra].map((p, i) => p && Math.hypot(...Board.apply(inv, ...p).map((v, a) => v - ref[i][a]))).filter(v => v != null);
  return d.reduce((a, b) => a + b, 0) / d.length;
}

// Umrechnung zwischen Bildpunkten und 0..1
const pixelH = (c, w, h) => boardToImage(c).map((v, i) => i < 3 ? v * w : i < 6 ? v * h : v);
const ptsFromH = (H, w, h) => Board.calPoints().map(p => { const [x, y] = Board.apply(H, ...p); return [x / w, y / h]; });
function saveCalib(pts, extra = [], manual = false) {
  const c = { pts, extra, manual, portrait: portrait(), at: new Date().toISOString() };
  if (S.source === 'photo') S.photoCalib = c;
  else { S.calib = c; localStorage.setItem(KEY, JSON.stringify(c)); }
}

// Wie weit liegen zwei Lagen auf der Scheibe höchstens auseinander (mm)?
function shift(A, B) {
  const inv = Board.invert(A);
  return Math.max(...[...Board.calPoints(), [0, 0]].map(p => { const [x, y] = Board.apply(inv, ...Board.apply(B, ...p)); return Math.hypot(x - p[0], y - p[1]); }));
}
// Gefundene Lage übernehmen. Von Hand gesetzte Raster bleiben, solange sich das Handy nicht bewegt hat.
function adopt(H, img) {
  const c = activeCalib(), d = c ? shift(pixelH(c, img.w, img.h), H) : 999;
  if (d < (c && c.manual ? 4 : 0.6)) return false;
  saveCalib(ptsFromH(H, img.w, img.h));
  return true;
}

// Laufend: Scheibe im Live-Bild suchen und das Raster nachziehen, ohne dass man etwas tippt
const live = { next: 0, miss: 0 };
setInterval(() => {
  if (S.source !== 'camera' || S.editing || (PL.on && !PL.manual && !PL.gone) || document.hidden || video.readyState < 2 || !size()[0] || Date.now() < live.next) return;
  const img = grabFrame(1280), c = activeCalib();
  let r = c ? Align.refine(img, pixelH(c, img.w, img.h)) : { ok: false };
  if (!r.ok) r = Align.find(img);
  const before = live.miss, moved = r.ok && adopt(r.H, img);
  live.miss = r.ok ? 0 : live.miss + 1; PL.found = r.ok;
  const hint = S.hint; S.hint = placing(img, r.ok ? r.H : null);
  live.next = Date.now() + (moved ? 500 : r.ok ? 2500 : PL.on ? 500 : Math.min(4000, 1000 + live.miss * 400));
  if (moved || before !== live.miss || hint !== S.hint) render();
}, 250);

// Beim Kalibrieren von Hand: Mit 4 gesetzten Punkten nur verfeinern, sonst die Scheibe im Bild suchen.
function autoAlign(search) {
  if (!S.editing || !size()[0]) return;
  const img = grabFrame(), start = boardToImage(S) && pixelH(S, img.w, img.h);
  const r = search ? Align.find(img, start ? [start] : []) : start ? Align.refine(img, start) : { ok: false };
  S.auto = { ok: r.ok, err: r.err };
  if (r.ok) { S.pts = ptsFromH(r.H, img.w, img.h); S.extra = []; }
  render();
}

function endEdit() { S.auto = null; S.editing = false; S.pts = []; S.extra = []; S.drag = null; S.tap = null; }

$('btnCalib').onclick = () => {
  const c = activeCalib();
  endEdit(); S.editing = true;
  if (!c || !c.manual) setTimeout(() => autoAlign(true), 60);
  if (c) { S.pts = c.pts.map(p => [...p]); S.extra = (c.extra || []).map(p => p && [...p]); } // bestehende Punkte nachbessern
  S.front = false; render();
};
$('btnCancel').onclick = () => { endEdit(); render(); };
$('btnUndo').onclick = () => { S.auto = null; if (S.pts.length === 4) { S.pts = []; S.extra = []; } else S.pts.pop(); S.drag = null; render(); };
$('btnSave').onclick = () => {
  if (!boardToImage(S)) return;
  saveCalib(S.pts.map(p => [...p]), Board.EXTRA.map((_, k) => S.extra[k] || null), !(S.auto && S.auto.ok));
  S.grid = true;
  endEdit(); render();
};
$('btnGrid').onclick = () => { S.grid = !S.grid; render(); };
$('btnFront').onclick = () => { S.front = !S.front; S.tap = null; render(); };

// Alle greifbaren Punkte: die 4 gesetzten, danach die Zusatzpunkte (gezogen oder von der App vorgeschlagen)
function handles() {
  const H = S.pts.length === 4 && boardToImage(S);
  return H ? [...S.pts, ...Board.EXTRA.map((m, k) => S.extra[k] || Board.apply(H, ...m))] : S.pts;
}

const DRAG_GAIN = 0.4;  // Punkt bewegt sich langsamer als der Finger, damit man genau trifft
const pos = e => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };

overlay.addEventListener('pointerdown', e => {
  const r = rect(); if (!r || S.drag || PL.drag) return;
  if (PL.on) { try { overlay.setPointerCapture(e.pointerId); } catch { /* egal */ } return playDown(...pos(e), e.pointerId); }
  const [x, y] = pos(e), n = [(x - r.x) / r.w, (y - r.y) / r.h];
  if (!S.editing) return tapField(x, y, n);
  // bestehenden Punkt in der Nähe greifen, sonst neuen setzen
  let i = -1, best = 32;
  handles().forEach((p, k) => { const d = Math.hypot(r.x + p[0] * r.w - x, r.y + p[1] * r.h - y); if (d < best) { best = d; i = k; } });
  if (i < 0) {
    if (S.pts.length === 4 || n[0] < 0 || n[0] > 1 || n[1] < 0 || n[1] > 1) return;
    i = S.pts.push(n) - 1; S.fresh = S.pts.length === 4; S.auto = null;
  }
  S.drag = { i, id: e.pointerId, x, y };
  try { overlay.setPointerCapture(e.pointerId); } catch { /* egal */ }
  render();
});
overlay.addEventListener('pointermove', e => {
  if (PL.on) { if (PL.drag && e.pointerId === PL.drag.id) playMove(...pos(e)); return; }
  if (!S.drag || e.pointerId !== S.drag.id) return;
  const r = rect(); if (!r) return;
  const [x, y] = pos(e), k = S.drag.i - 4, cl = v => Math.min(1, Math.max(0, v));
  if (x === S.drag.x && y === S.drag.y) return;
  const p = k < 0 ? S.pts[S.drag.i] : S.extra[k] || (S.extra[k] = handles()[S.drag.i]); // erst beim Ziehen zählt der Zusatzpunkt
  if (!S.fresh) S.auto = null;
  p[0] = cl(p[0] + (x - S.drag.x) * DRAG_GAIN / r.w);
  p[1] = cl(p[1] + (y - S.drag.y) * DRAG_GAIN / r.h);
  S.drag.x = x; S.drag.y = y;
  draw();
});
for (const t of ['pointerup', 'pointercancel']) overlay.addEventListener(t, e => {
  if (PL.on) { if (PL.drag && e.pointerId === PL.drag.id) playUp(); return; }
  if (S.drag && e.pointerId === S.drag.id) { S.drag = null; if (S.fresh) { S.fresh = false; autoAlign(false); } render(); }
});

// Kontrolle: Feld antippen, die App sagt, was sie dort sieht
let tapTimer;
function tapField(x, y, n) {
  const c = activeCalib(); if (!c) return;
  let mm;
  if (S.front) { const f = frontRect(); mm = [(x - f.cx) / f.s, (y - f.cy) / f.s]; }
  else mm = Board.apply(imageToBoard(c), ...n);
  S.tap = mm;
  $('field').textContent = Board.score(...mm).label;
  $('field').hidden = false;
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { S.tap = null; $('field').hidden = true; draw(); }, 2500);
  draw();
}

/* ---------- Zeichnen ---------- */
function fit(cv) {
  const d = Math.min(3, window.devicePixelRatio || 1), w = Math.round(stage.clientWidth * d), h = Math.round(stage.clientHeight * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, stage.clientWidth, stage.clientHeight);
  return c;
}
function frontRect() {
  const W = stage.clientWidth, H = stage.clientHeight;
  if (PL.on) { const l = playLayout(); return { cx: l.cx, cy: l.cy, s: l.size / (2 * VIEW_MM) }; }
  return { cx: W / 2, cy: H / 2, s: Math.min(W, H) / (2 * VIEW_MM) };
}

function draw() {
  fit(overlay);
  if (PL.on && !searching()) return drawPlay();
  const r = rect(); if (!r || (PL.on && S.source !== 'camera')) return;
  const toScreen = H => (x, y) => { const p = Board.apply(H, x, y); return [r.x + p[0] * r.w, r.y + p[1] * r.h]; };
  const c = activeCalib();
  let map = null;

  if (S.editing) {
    const H = boardToImage(S), hs = handles();
    if (H) {
      Board.drawGrid(ctx, toScreen(H), { width: 1.2, font: 0 });
      draw20(toScreen(H));
    }
    hs.forEach((p, i) => drawPoint(r.x + p[0] * r.w, r.y + p[1] * r.h, hs.length <= 4 ? i + 1 : '', i > 3 && !S.extra[i - 4]));
    if (S.drag) drawLoupe(r, hs[S.drag.i], H && toScreen(H));
    return;
  }
  if (c && S.front) { const f = frontRect(); map = (x, y) => [f.cx + x * f.s, f.cy + y * f.s]; }
  else if (c) map = toScreen(boardToImage(c));

  if (map) {
    if (S.grid && !S.front) draw20(map);
    if (S.grid) Board.drawGrid(ctx, map, { font: 0 }); // die Zahlen sind auf der echten Scheibe
    if (S.tap) drawPoint(...map(...S.tap));
  } else if (S.grid) { // noch nicht kalibriert: Umriss als Ausrichtungshilfe
    const s = Math.min(r.w, r.h) * 0.43 / Board.R.doubleOut;
    ctx.globalAlpha = 0.6;
    Board.drawGrid(ctx, (x, y) => [r.x + r.w / 2 + x * s, r.y + r.h / 2 + y * s], { fill: 'rgba(255,210,63,0.12)', width: 1 });
    ctx.globalAlpha = 1;
  }
}

// Zeigt, wo die App die 20 vermutet
function draw20(map) {
  const [x, y] = map(...Board.polar(222, 0));
  ctx.font = '700 26px "Avenir Next Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 5; ctx.strokeStyle = '#0d1220'; ctx.strokeText('20', x, y); ctx.fillStyle = '#ffd23f'; ctx.fillText('20', x, y);
}

function drawPoint(x, y, label, idle) {
  const col = idle ? '#ffd23f' : '#fff';
  ctx.lineWidth = 4; ctx.strokeStyle = '#0d1220';
  ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill();
  if (label) {
    ctx.font = '700 18px "Avenir Next Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = '#0d1220'; ctx.strokeText(label, x + 19, y - 15); ctx.fillText(label, x + 19, y - 15);
  }
}

function drawLoupe(r, p, map) {
  const [w, h] = size(), rad = 68, zoom = 4;
  const px = r.x + p[0] * r.w, py = r.y + p[1] * r.h;
  // Lupe in die Ecke gegenüber, damit der Finger sie nie verdeckt
  const cx = px < stage.clientWidth / 2 ? stage.clientWidth - rad - 12 : rad + 12;
  const cy = py < stage.clientHeight / 2 ? stage.clientHeight - rad - 12 : rad + 12;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fillStyle = '#070a12'; ctx.fill(); ctx.clip();
  ctx.translate(cx, cy); ctx.scale(zoom, zoom); ctx.translate(-px, -py);
  try { drawMedia(ctx, 0, 0, w, h, r.x, r.y, r.w, r.h); } catch { /* Bild noch nicht bereit */ }
  if (map) Board.drawGrid(ctx, map, { width: 0.35, font: 0, fill: 'transparent' });
  ctx.restore();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { ctx.moveTo(cx + a * 5, cy + b * 5); ctx.lineTo(cx + a * 24, cy + b * 24); }
  ctx.stroke();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.stroke();
}

// Frontalansicht: Kamerabild auf eine gerade Scheibe umrechnen
const grab = document.createElement('canvas'), grabCtx = grab.getContext('2d', { willReadFrequently: true });
const flat = document.createElement('canvas'); flat.width = flat.height = 480;
const flatCtx = flat.getContext('2d'), flatImg = flatCtx.createImageData(480, 480);
function drawFrontal() {
  const c = activeCalib(), [w, h] = size(); if (!c || !w) return;
  const k = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(w * k), Hh = Math.round(h * k);
  if (grab.width !== W || grab.height !== Hh) { grab.width = W; grab.height = Hh; }
  drawMedia(grabCtx, 0, 0, w, h, 0, 0, W, Hh);
  const src = new Uint32Array(grabCtx.getImageData(0, 0, W, Hh).data.buffer), out = new Uint32Array(flatImg.data.buffer);
  const H = boardToImage(c), step = 2 * VIEW_MM / 480;
  for (let j = 0, o = 0; j < 480; j++) {
    const y = (j + 0.5) * step - VIEW_MM;
    for (let i = 0; i < 480; i++, o++) {
      const x = (i + 0.5) * step - VIEW_MM, q = H[6] * x + H[7] * y + 1;
      const u = (H[0] * x + H[1] * y + H[2]) / q * W | 0, v = (H[3] * x + H[4] * y + H[5]) / q * Hh | 0;
      out[o] = q > 0 && u >= 0 && v >= 0 && u < W && v < Hh ? src[v * W + u] : 0xff120a07;
    }
  }
  flatCtx.putImageData(flatImg, 0, 0);
  const f = frontRect(), d = VIEW_MM * f.s, fc = fit(frontal);
  fc.fillStyle = '#070a12'; fc.fillRect(0, 0, stage.clientWidth, stage.clientHeight);
  fc.drawImage(flat, f.cx - d, f.cy - d, 2 * d, 2 * d);
}
setInterval(() => { if (S.front && !document.hidden && activeCalib()) drawFrontal(); }, 150);

function drawMini(active) {
  const c = $('mini').getContext('2d'), s = 84 / 185;
  c.setTransform(1, 0, 0, 1, 84, 84); c.clearRect(-84, -84, 168, 168);
  Board.drawGrid(c, (x, y) => [x * s, y * s], { color: '#7d88a8', fill: 'rgba(125,136,168,.35)', width: 1, font: 0 });
  Board.calPoints().forEach(([x, y], i) => {
    if (i > active) return;
    c.beginPath(); c.arc(x * s, y * s, i === active ? 11 : 6, 0, 7); c.fillStyle = i === active ? '#ffd23f' : '#f1f3f8'; c.fill();
  });
}

/* ---------- Oberfläche ---------- */
function render() {
  const on = !!S.source, c = activeCalib(), n = S.pts.length;
  if (S.front && !c) S.front = false;
  if (PL.on) { // Kamera weg oder wieder da: im Spiel auf Eintippen wechseln und zurück
    const cam = S.source === 'camera' && !!c;
    if (cam === PL.manual && (cam || !on || size()[0])) switchCam(cam);
  }
  video.hidden = S.source !== 'camera'; photo.hidden = S.source !== 'photo';
  frontal.hidden = !S.front;
  $('startBox').hidden = on || PL.on;
  $('top').hidden = S.editing || PL.on; $('foot').hidden = S.editing || (PL.on && (PL.manual || PL.pad));
  $('playInfo').hidden = $('ctlPlay').hidden = !PL.on;
  $('dock').hidden = $('frame').hidden = !PL.on;
  $('calibInfo').hidden = $('ctlCalib').hidden = !S.editing;
  const page = Home.update();
  $('ctlLive').hidden = !!page || S.editing || PL.on;
  $('btnCalib').hidden = $('btnGrid').hidden = $('btnFront').hidden = !on;
  $('btnPlay').classList.toggle('primary', !on || !!c); $('btnCalib').classList.toggle('primary', !c);
  $('btnPhoto').hidden = !!page || (PL.on && PL.manual);
  stage.classList.toggle('touch', S.editing || PL.on);
  $('camBar').hidden = S.source !== 'camera' || S.editing || !!page || (PL.on && !searching());
  $('lens').hidden = S.cams.length < 2;
  if (S.editing || !S.tap) $('field').hidden = true;

  const lost = c && !c.manual && live.miss > 2 && S.source === 'camera';
  $('status').className = 'pill' + (!on ? '' : lost ? ' on' : c ? ' ok' : on ? ' on' : '');
  $('statusText').textContent = !on ? 'Kamera aus' : lost ? 'Scheibe weg?' : c ? 'Ausgerichtet' : S.source === 'camera' ? 'Suche Scheibe' : on ? 'Testfoto' : 'Kamera aus';
  $('btnCalib').textContent = c ? 'Nachjustieren' : 'Kalibrieren';
  $('btnGrid').setAttribute('aria-pressed', S.grid);
  $('btnFront').setAttribute('aria-pressed', S.front);
  $('btnFront').disabled = !c;
  $('btnPhoto').textContent = PL.on ? 'Testbilder teilen' : S.source === 'photo' ? 'Testfoto schliessen' : 'Testfoto laden';

  let note = '';
  if (S.editing) {
    const ok = !!boardToImage(S), done = n === 4, auto = S.auto && S.auto.ok;
    $('calibStep').textContent = auto ? `Ausgerichtet auf ±${S.auto.err.toFixed(1).replace('.', ',')} mm` : done ? (ok && S.extra.some(Boolean) ? `Abweichung ca. ${deviation({ pts: S.pts, extra: Board.EXTRA.map((_, k) => S.extra[k] || null) }).toFixed(1).replace('.', ',')} mm` : 'Alle 4 Punkte gesetzt') : `Punkt ${n + 1} von 4`;
    $('calibWhat').textContent = done ? 'Passt das Raster?' : 'Grenze ' + Board.CAL[n].label;
    $('calibHint').textContent = auto ? 'Die gelbe 20 muss bei der echten 20 stehen. Dann speichern.' : done ? 'Wo es nicht genau stimmt, den nächsten Kreis zurechtziehen. Dann speichern.'
      : n ? 'Wieder am äusseren Rand des Doppelrings.' : 'Äusserer Rand des Doppelrings. Finger liegen lassen und schieben, die Lupe zeigt die Stelle.';
    $('btnSave').disabled = !ok; $('btnUndo').disabled = !n; $('btnUndo').textContent = done ? 'Von vorn' : 'Zurück';
    if (done && !ok) note = 'Die Punkte liegen nicht in der richtigen Reihenfolge. Tippe «Von vorn» und setze sie nochmals: 20|1, 6|10, 3|19, 11|14.';
    if (S.auto && !S.auto.ok && !S.drag && ok) note = 'Automatisch ausrichten ging hier nicht. Die Punkte gelten so, wie du sie gesetzt hast.';
    if (S.auto && !S.auto.ok && !n) note = 'Ich finde die Scheibe nicht von selbst. Tippe die 4 Punkte ungefähr an, den Rest richte ich aus.';
    drawMini(n);
  } else if (lost) {
    note = 'Ich sehe die Scheibe gerade nicht richtig. Sobald sie frei im Bild ist, richte ich das Raster neu aus.';
  } else if (S.source === 'camera' && c && S.hint && !S.front) {
    note = S.hint + '.';
  } else if (S.source === 'camera' && !c && size()[0]) {
    note = live.miss > 3 ? 'Ich finde die Scheibe nicht. Ist sie ganz im Bild und die 20 oben? Sonst «Kalibrieren» und 4 Punkte antippen.'
      : 'Ich suche die Scheibe. Richte das Handy so aus, dass sie ganz im Bild ist.';
  } else if (on && !c && size()[0]) {
    note = 'Scheibe ungefähr in den Umriss bringen, dann «Kalibrieren».';
  }
  $('note').hidden = !note || PL.on; $('note').textContent = note;
  if (PL.on) return renderPlay();
  draw();
  if (S.front) drawFrontal();
}

new ResizeObserver(() => { if (PL.on) return renderPlay(); draw(); if (S.front) drawFrontal(); }).observe(stage);
for (const t of ['loadedmetadata', 'resize']) video.addEventListener(t, render);
$('version').textContent = 'Version ' + VERSION;
window.addEventListener('load', () => { initPlay(); render(); if (localStorage.getItem(KEY_CAM)) startCamera(true); });

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
