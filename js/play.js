'use strict';
// Werfen: Bild beobachten, neue Darts erkennen, Aufnahme zählen, korrigieren und speichern.
const TICK = 120, QUIET = 5;      // Bild muss 5 x 120 ms ruhig sein
const PL = { on: false, manual: false, game: null };

const field = d => d.f ? d.f : d.bounce ? { label: 'Abpr.', value: 0 } : Board.score(d.x, d.y);
const total = t => t ? t.darts.reduce((s, d) => s + field(d).value, 0) : 0;

/* ---------- Spiel ---------- */
const lastOf = a => a[a.length - 1];
function recount() { PL.view = PL.game ? Modes.replay(PL.game, field) : null; }
// Ist die laufende (letzte) Aufnahme fertig geworfen?
function turnFull() { return !!PL.turn && (PL.turn.darts.length >= 3 || (!!PL.game && lastOf(PL.view.info).over)); }
// Die letzte Aufnahme ist abgeschlossen. Ihre Darts sieht und ändert man erst nach «Korrigieren» (corr), sonst gehört die Anzeige schon dem Nächsten.
const fixing = () => !!PL.turn && PL.turn.closed && (PL.corr || !PL.game || PL.view.done);
// Korrigieren beenden: von Hand, beim nächsten Dart oder von selbst kurz nach der letzten Änderung
function endCorr() {
  clearTimeout(PL.corrT);
  if (PL.padOnce) PL.pad = PL.padOnce = false;
  PL.corr = PL.back = PL.addOld = PL.asking = PL.fixed = false; PL.sel = null;
}
function corrFor(ms) {
  clearTimeout(PL.corrT); if (!PL.corr || PL.back) return;
  PL.corrT = setTimeout(() => { if (!PL.on || !PL.corr || PL.back) return; if (PL.drag) return corrFor(ms); endCorr(); renderPlay(); }, ms);
}
// Felder, die für diesen Dart in Frage kommen: was die App unsicher fand, sonst die Nachbarfelder. null = nichts bekannt
function guesses(d) {
  const p = !d || d.bounce ? null : d.x != null ? d : d.auto; if (!p) return null;
  if (d.alt) return d.alt;
  let o = []; for (const r of [9, 18, 28]) if (o.length < 2) o = Detect.options({ x: p.x, y: p.y }, r, r);
  return o.slice(0, 4);
}
// Dart antippen: zuerst die Vorschläge, ohne Vorschläge gleich die Tastatur
function choose(i) {
  PL.sel = i; PL.fixed = false; PL.asking = !!guesses(PL.turn.darts[i]); if (!PL.asking) typeInstead();
  corrFor(15000);
}
function typeInstead() { PL.asking = false; if (!PL.pad) PL.pad = PL.padOnce = true; corrFor(15000); }
const mine = () => !!PL.turn && (!PL.turn.closed || fixing());
const gameOver = () => !!PL.game && PL.view.done;
const resultDue = () => gameOver() && !PL.fix && !PL.drag && !(PL.turn && PL.turn.darts.some(d => d.ask));
function saveGame() {
  const g = PL.game; if (!g || !g.turns.length || g.mode === 'bull') return;
  if (PL.view.done) localStorage.removeItem('darts.game');
  else try { localStorage.setItem('darts.game', JSON.stringify(g)); } catch { /* voll */ }
  const { title, big, rows } = PL.view.result, short = PL.view.done || g.mode === 'c121' ? PL.view.result.short : '';
  Store.put('games', { id: g.id, at: g.at, end: new Date().toISOString(), mode: g.mode, opts: g.opts, players: g.players, turns: g.turns.map(t => t.id), done: PL.view.done, short, result: { title, big, rows } }).catch(() => {});
  if (short) Home.last[g.mode] = short;
}
// Kamera bereit (cam) oder von Hand eintippen
const searching = () => PL.on && !PL.pad && (PL.manual || PL.gone);   // Live-Bild zeigen, bis die Scheibe gefunden ist
function switchCam(cam) {
  PL.manual = !cam;
  if (cam && PL.empty && PL.visible && PL.turn && !PL.turn.closed) PL.resync = true;   // Es stecken noch Darts: Bild der leeren Scheibe behalten
  else if (cam) Object.assign(PL, { empty: null, ref: null, visible: 0 });
  if (!PL.visible) PL.masks = [];
  Object.assign(PL, { blocked: 0, quiet: 0, since: 0, last: null, still: null, noise: [], gone: false, miss: 0, stir: 0, fail: 0 });
  const full = !!PL.turn && !PL.turn.closed && turnFull();
  PL.wait = cam && !!PL.empty && full;
  PL.state = cam && !PL.empty ? 'start' : full ? 'pull' : 'ready';
}

function startPlay(game) {
  Object.assign(PL, { on: true, game: game || null, paused: false, fix: false, pick: false, pad: false, padOnce: false, asking: false, fixed: false, corr: false, back: false, mult: '', anyway: false, addOld: false, session: new Date().toISOString(), state: 'start', empty: null, ref: null, turn: null, sel: null, drag: null, last: null,
    quiet: 0, since: 0, visible: 0, wait: false, resync: false, masks: [], old: null, soft: 0, bare: 0, peekAt: 0, calm: null, calmAt: 0, calmOk: 0, drift: null, rough: false, fixH: null, pushed: 0, blocked: 0, frames: [], flash: '', points: 0, turns: 0, error: '' });
  if (game) PL.turn = lastOf(game.turns) || null;
  recount(); switchCam(S.source === 'camera' && !!activeCalib());
  S.front = false; S.tap = null; keepAwake(); live.next = 0;
  if (S.source !== 'camera') startCamera(false);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render();
}
function stopPlay() {
  if (PL.turn && !PL.turn.closed) closeTurn();
  if (PL.game) { saveGame(); localStorage.removeItem('darts.game'); }
  $('pad').hidden = true;
  Object.assign(PL, { on: false, pad: false, game: null, view: null, turn: null, empty: null, ref: null, frames: [] });
  S.view = 'home';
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
  drawMedia(tinyCtx, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, 0, 0, 96, 96);
  const p = tinyCtx.getImageData(0, 0, 96, 96).data, g = new Uint8Array(96 * 96);
  for (let i = 0; i < g.length; i++) g[i] = (p[i * 4] + 2 * p[i * 4 + 1] + p[i * 4 + 2]) >> 2;
  const diff = o => { let n = 0; if (o) for (let i = 0; i < g.length; i++) if (Math.abs(g[i] - o[i]) > 16) n++; return n / g.length; };
  const m = diff(PL.last), slow = PL.quiet ? diff(PL.still) : 0;   // slow: langsames Schwanken seit Beginn der Ruhe
  PL.last = g; if (!PL.quiet) PL.still = g;
  return [m, slow];
}

setInterval(() => {
  if (!PL.on || PL.manual || PL.paused || PL.drag || document.hidden || S.source !== 'camera' || video.readyState < 2 || !activeCalib()) return;
  const now = Date.now(), [m, slow] = motion(), empty = PL.state === 'start';
  // Rauscht das Bild (warmes Handy, wenig Licht), gilt das ruhigste der letzten 3 Sekunden als Mass
  PL.noise.push(m); if (PL.noise.length > 25) PL.noise.shift();
  const limit = Math.max(0.002, PL.noise.length > 20 ? Math.min(0.012, 1.6 * Math.min(...PL.noise)) : 0);
  if (PL.visible && PL.empty && PL.masks.length && !PL.gone && !PL.resync && (PL.state === 'pull' || m > limit) && now - PL.peekAt > 240) {
    peek(); PL.peekAt = Date.now(); if (PL.soft) return;
  }
  if (m > limit || slow > 3 * limit) {
    PL.quiet = 0;
    if (PL.gone) return;
    if (PL.state === 'ready' && now - PL.calmOk > 1000) setState('motion');
    // Lange unruhig: steht das Handy noch richtig? (beim Darts ziehen steht man davor, dort nicht)
    PL.stir = PL.stir || now;
    if (PL.state !== 'pull' && (empty || PL.soft || now - PL.calmOk < 1000 || now - PL.stir > 1000) && now - PL.calmAt > 250) {
      const ok = calm(); PL.calmAt = Date.now();
      if (ok) { PL.calmOk = PL.calmAt; PL.fail = 0; PL.stir = now; PL.still = PL.last; return analyse(true); }
    }
    if (PL.soft && now - PL.softAt < 8000) PL.soft = now;   // solange jemand an der Scheibe hantiert, zählt noch nichts als Wurf
    if (PL.state !== 'pull' && now - PL.stir > (empty ? 1500 : 4000)) {
      const img = grabFrame(1280); PL.stir = now - (empty ? 500 : 2500);
      if (Align.refine(img, pixelH(activeCalib(), img.w, img.h)).ok) PL.fail = 0; else if (++PL.fail > 1 || empty) lose();
    }
    return;
  }
  if (++PL.quiet >= QUIET) { PL.stir = PL.fail = 0; PL.calm = null; }   // ein kurzer ruhiger Moment zählt noch nicht
  if (PL.gone) { if (PL.found && PL.quiet > QUIET) refound(); return; }
  if (PL.quiet === QUIET || (PL.quiet > QUIET && now - PL.since > (PL.soft ? 400 : PL.state === 'pull' ? 1200 : 3000))) { PL.since = now; PL.still = PL.last; analyse(); }
}, TICK);

// Scheibe verloren: Live-Bild mit Ausrichtungshilfe zeigen, bis sie wieder da ist
function lose() { Object.assign(PL, { gone: true, goneAt: Date.now(), found: false, quiet: 0, sel: null }); live.next = 0; live.miss = 0; S.hint = ''; render(); }
function refound() {
  Object.assign(PL, { gone: false, miss: 0, blocked: 0, quiet: 0, since: 0, last: null, still: null, fixH: null });
  if (PL.visible && PL.empty) { PL.resync = true; PL.state = PL.wait ? 'pull' : 'ready'; }   // Darts stecken noch, die leere Scheibe ist gemerkt
  else { PL.old = PL.empty || PL.old; PL.empty = null; PL.state = 'start'; }
  render();
}

function setState(s) { if (PL.state !== s) { PL.state = s; renderPlay(); } }

// Die Scheibe ist leer: dieses Bild gilt ab jetzt als Vergleich. Das vorherige bleibt als old,
// damit ein übersehener Dart beim Ziehen nicht als neuer Wurf zählt.
function boardEmpty(cur, pulled) {
  if (!pulled) PL.old = PL.empty || PL.old; PL.empty = PL.ref = cur;
  Object.assign(PL, { visible: 0, wait: false, blocked: 0, masks: [], soft: 0, bare: 0 });
}

// Das ganze Bild ist unruhig (Licht flackert, jemand bewegt sich daneben), aber die Scheibe selbst?
// Sie gilt als ruhig, wenn zwei frontale Ansichten hintereinander praktisch gleich sind.
function calm() {
  const img = grabFrame(), c = activeCalib(), H = pixelH(c, img.w, img.h), r = Align.refine(img, H), was = PL.calm;
  if (!r.ok) { PL.calm = null; return false; }
  PL.calm = Detect.flatten(img, c.manual ? H : r.H);
  if (!was) return false;
  PL.drift = Detect.difference(was, PL.calm);
  return (PL.level = Detect.changed(was, PL.calm, PL.drift)) < 0.0015;
}

// Beim Ziehen steht man vor der Scheibe, das Bild wird lange nicht ruhig. Darum schon in der Bewegung nachsehen,
// ob alle Darts weg sind: zweimal hintereinander = Aufnahme fertig. Das neue Bild der leeren Scheibe kommt danach in Ruhe (soft).
function peek() {
  const img = grabFrame(), c = activeCalib(), H = pixelH(c, img.w, img.h), r = Align.refine(img, H);
  const cur = Detect.flatten(img, !r.ok ? H : !c.manual ? r.H : PL.fixH ? Board.mul(r.H, PL.fixH) : H), d = Detect.difference(PL.empty, cur);
  if (Detect.changed(PL.empty, cur, d) > 0.15 || !PL.masks.every(m => Detect.left(d, m) < 0.3)) { PL.bare = 0; return; }
  if (++PL.bare < 2) return;
  closeTurn();
  Object.assign(PL, { ref: PL.empty, old: PL.empty, visible: 0, wait: false, blocked: 0, masks: [], bare: 0, soft: Date.now(), softAt: Date.now(), quiet: 0 });
  setState('ready');
}

// Bild ruhig stellen: Lage der Scheibe in jedem Bild neu messen, auch wenn Darts stecken.
// Liefert die frontale Ansicht, in der die Scheibe immer am gleichen Ort liegt.
function steady(img) {
  const c = activeCalib(), H = pixelH(c, img.w, img.h), r = Align.refine(img, H);
  if (!r.ok) return { ok: false, H, cur: Detect.flatten(img, H) };
  // Von Hand gesetzte Raster behalten ihre kleine Abweichung (fixH) und wandern mit
  if (c.manual && !PL.fixH) PL.fixH = shift(H, r.H) < 4 ? Board.mul(Board.invert(r.H), H) : null;
  const keep = c.manual && PL.fixH, G = keep ? Board.mul(r.H, PL.fixH) : r.H, d = shift(H, G);
  if (d < 0.6) return { ok: true, cover: r.cover, H, cur: Detect.flatten(img, H) };
  const now = Detect.flatten(img, G);
  if (PL.ref) { // nur übernehmen, wenn das Bild damit besser zum letzten passt
    const was = Detect.flatten(img, H);
    if (Detect.changed(PL.ref, was) < Detect.changed(PL.ref, now)) return { ok: true, cover: r.cover, H, cur: was };
  }
  saveCalib(ptsFromH(G, img.w, img.h), [], !!keep); PL.last = PL.still = null;
  return { ok: true, cover: r.cover, H: G, cur: now };
}

// rough: rund um die Scheibe bewegt sich etwas. Dann zählt nur, was auf der Scheibe steckt und sich nicht bewegt.
function analyse(rough) {
  if (gameOver() && PL.turn.closed) return;
  const img = grabFrame(), [w, h] = [img.w, img.h];
  let at = steady(img);
  if (!at.ok && !PL.empty) {
    const f = Align.find(img);
    if (f.ok) { adopt(f.H, img); at = steady(img); }
    else if (!activeCalib().manual && !PL.anyway) return lose();   // noch nicht auf dem Stativ
  }
  const { H, cur } = at;
  PL.foot = Detect.cameraFoot(H, w, h);
  if (!PL.empty) {
    boardEmpty(cur); PL.rough = !!rough;
    PL.frames = [frame('leer')];
    return setState('ready');
  }

  // Lage nicht mehr messbar und das Bild ganz anders: Handy verschoben oder Scheibe verdeckt
  if (at.ok || Detect.changed(PL.ref, cur) < 0.12) PL.miss = 0;
  else if (!PL.miss) PL.miss = Date.now();
  else if (Date.now() - PL.miss > 2000) { if (followMove(img)) { PL.miss = 0; return; } return lose(); }

  // Stecken noch Darts? Geprüft wird nur dort, wo sie steckten. Sonst ist die Aufnahme fertig.
  if (PL.visible && PL.masks.length) {
    const d = Detect.difference(PL.empty, cur);
    if (Detect.changed(PL.empty, cur, d) < 0.25 && PL.masks.every(m => Detect.left(d, m) < 0.4)) {
      closeTurn(); boardEmpty(cur);
      return setState('ready');
    }
  }
  if (PL.resync) { // Dart von Hand eingetragen: aktuelles Bild als neuen Stand nehmen
    PL.resync = false; PL.ref = cur;
    const m = Detect.maskAll(Detect.difference(PL.empty, cur)), some = m.o.length * Detect.MM ** 2 > 300;
    PL.masks = some ? [m] : []; PL.visible = some ? Math.max(1, PL.visible) : 0;
  }
  const open = PL.turn && !PL.turn.closed;
  if (PL.wait || (open && turnFull())) {
    if (!PL.visible) { if (open) closeTurn(); boardEmpty(cur); return setState('ready'); }
    return setState('pull');
  }

  const r = Detect.find(PL.ref, cur, PL.foot, PL.empty);
  if (rough) PL.rough = true;
  if (PL.rough) {
    r.darts = r.darts.filter(b => Math.hypot(b.x, b.y) < 185 && !(rough && PL.drift && Detect.left(PL.drift, b.mask) > 0.3));
    if (!rough && !PL.visible && !r.darts.length && r.area < 0.02) { boardEmpty(cur, true); PL.rough = false; return setState('ready'); }   // jetzt ist alles ruhig: sauberes Bild merken
  }
  if (PL.soft && r.area <= 0.12) { // Darts eben gezogen: erst die freie Scheibe sehen, eine Hand davor ist kein Wurf
    if ((!r.darts.length && r.area < 0.02) || (!r.darts.length && Date.now() - PL.soft > 2500)) { boardEmpty(cur, true); return setState('ready'); }
    if (Date.now() - PL.soft < 2500) return;
    PL.soft = 0;
  }
  if (r.area > 0.12) { // Hand, Körper oder verschobenes Handy
    if (!PL.blocked) PL.blocked = Date.now();
    else if (followMove(img)) return;
    // Scheibe frei und klar zu sehen, nur anders als vorher (z.B. Licht an): neu anfangen
    else if (!PL.visible && at.ok && at.cover > 0.75 && Date.now() - PL.blocked > 2000) { boardEmpty(cur); return setState('ready'); }
    return PL.state === 'blocked' ? renderPlay() : setState('blocked');
  }
  PL.blocked = 0;
  let news = r.darts;
  const before = PL.visible ? PL.empty : PL.old;
  if (before && news.length) { // Wurde ein Dart herausgezogen statt geworfen? Dann sieht es dort wieder aus wie leer.
    const d = Detect.difference(before, cur);
    news = news.filter(b => Detect.left(d, b.mask) > 0.4);
    if (!news.length) { if (PL.visible) return setState('pull'); boardEmpty(cur, true); return setState('ready'); }
  }
  if (!news.length) {
    if (!PL.visible && r.area < 0.0006) PL.empty = PL.ref = cur; // langsamen Lichtwechsel mitnehmen
    return setState(PL.visible && PL.state === 'pull' ? 'pull' : 'ready');
  }
  if (!open) newTurn();
  news.sort((a, b) => b.sure - a.sure).slice(0, 3 - PL.turn.darts.length).forEach(b => {
    PL.visible++; PL.masks.push(b.mask);
    if (turnFull()) return;
    const low = b.sure < 0.65 || news.length > 1, ask = PL.game && PL.game.mode === 'bull' ? null : Detect.doubt(b, news.length > 1);
    PL.turn.darts.push({ x: b.x, y: b.y, auto: { x: b.x, y: b.y, sure: b.sure }, ask, alt: ask, low });
    recount();
  });
  PL.sel = null; PL.ref = cur;
  PL.frames.push(frame('dart' + PL.turn.darts.length));
  saveImage(PL.turn.id); PL.turn.cam = { pts: S.calib.pts, extra: S.calib.extra || [] };   // Lage passend zum Foto
  if (turnFull()) PL.wait = true;
  saveTurn();
  Sound.dart(!!lastOf(PL.turn.darts).ask); clearTimeout(PL.callT); PL.callT = setTimeout(() => { callTurn(); if (PL.game && PL.game.opts.per === 1 && PL.game.mode === 'rand' && !turnFull()) callAim(); }, 350);
  PL.state = PL.wait ? 'pull' : 'ready';
  PL.flash = PL.game && PL.game.mode === 'bull' ? lastOf(PL.view.info).note : field(PL.turn.darts[PL.turn.darts.length - 1]).label;   // kurz gross zeigen, was erkannt wurde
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
  PL.ref = cur; PL.blocked = 0; PL.fixH = null;
  if (!PL.visible) PL.empty = cur;
  setState(PL.wait ? 'pull' : 'ready');
  return true;
}

/* ---------- Aufnahme ---------- */
function newTurn() {
  PL.turn = { id: Date.now(), at: new Date().toISOString(), session: PL.session, darts: [], closed: false };
  endCorr(); PL.fix = false;
  if (PL.game) { PL.game.turns.push(PL.turn); recount(); }
  PL.frames = PL.frames.filter(f => f.name === 'leer').slice(-1);
}
function closeTurn() {
  const t = PL.turn; if (!t || t.closed) return;
  t.darts.forEach(d => { if (d.ask) { d.ask = null; d.passed = true; } });   // Darts gezogen, ohne zu korrigieren = stimmt so
  t.closed = true; PL.turns++; PL.flash = ''; recount();
  // Darts gezogen, während man noch am Ändern ist: fertig ändern lassen, statt beim Nächsten zu landen
  if (PL.sel != null && PL.game && !PL.manual && !PL.view.done) { PL.corr = true; corrFor(6000); } else PL.sel = null;
  saveTurn(); callTurn(true);
  // 501: Rest ansagen, sobald ein Checkout möglich ist
  if (PL.game && PL.game.mode === 'x01' && !PL.view.done && PL.view.show.text) {
    const { big, name } = PL.view.show;
    if (big !== 2) Sound.need(big, name); else if (name || !t.mad) Sound.mad(name);
  }
  callAim();
}
// Zufallsfelder, Halve-It: nächstes Ziel ansagen
function callAim() { const M = PL.game && Modes.LIST[PL.game.mode]; if (M && M.call && !PL.view.done) Sound.text(M.call(PL.view.st), 0, true); }
// Punkte ansagen, sobald die Aufnahme fertig ist. Nach einer Korrektur nochmals, falls sich etwas ändert.
function callTurn(force) {
  callPoints(force);
  // 501: gerade auf 2 heruntergekommen
  const t = PL.turn; if (!t || PL.drag || !PL.game || PL.game.mode !== 'x01') return;
  const i = lastOf(PL.view.info), on = !i.out && i.from !== 2 && i.from - i.pts === 2;
  if (on && !t.mad) Sound.mad();
  t.mad = on;
}
function callPoints(force) {
  const t = PL.turn; if (!t || PL.drag || !force && !(t.closed || turnFull())) return;
  const extra = PL.game ? lastOf(PL.view.info).say : null, sig = JSON.stringify(extra || total(t));
  if (t.said === sig) return;
  t.said = sig;
  if (extra) Sound.text(extra); else Sound.points(total(t));
}
function saveTurn() {
  const t = PL.turn; if (!t) return;
  const c = t.cam || (PL.manual ? null : S.calib), g = PL.game, info = g ? lastOf(PL.view.info) : null, aims = info ? Stats.aimsOf(g.mode, t.darts, info) : [];
  saveGame();
  const rec = {
    id: t.id, at: t.at, session: t.session, mode: g ? g.mode : 'frei', game: g ? g.id : null, player: g ? g.players[info.p].id : 'me', closed: t.closed, total: total(t), size: size(),
    calib: c && { pts: c.pts, extra: c.extra || [] },   // Lage der Scheibe im Bild (0..1), damit lassen sich mm in Bildpunkte umrechnen
    darts: t.darts.map((d, i) => ({ aim: aims[i] || null, ...(g && g.mode === 'halve' ? { goal: info.aims[i] || null } : {}), x: d.bounce || d.x == null ? null : d.x, y: d.bounce || d.y == null ? null : d.y, field: field(d).label, value: field(d).value,
      source: d.bounce ? 'abpraller' : !d.auto ? 'hand' : d.edited ? 'korrigiert' : 'erkannt', auto: d.auto || null, open: !!(d.ask || d.passed) })),
  };
  Store.put('turns', rec).then(() => { PL.error = ''; }).catch(() => { PL.error = 'Speichern ging nicht. Ist der Speicher voll?'; renderPlay(); });
}

const snap = document.createElement('canvas');
function shot(max, q) {
  const [w, h] = size(), k = Math.min(1, max / Math.max(w, h));
  snap.width = Math.round(w * k); snap.height = Math.round(h * k);
  drawMedia(snap.getContext('2d'), 0, 0, w, h, 0, 0, snap.width, snap.height);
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
function changedByHand(quiet) {
  recount();
  const t = PL.turn;
  if (t && !t.closed) {
    PL.wait = turnFull();
    if (PL.wait) { if (PL.state === 'ready') PL.state = 'pull'; } else if (PL.state === 'pull') PL.state = 'ready';
    // Von Hand: letzter Wurf des Spiels schliesst die Aufnahme gleich ab
    if (PL.manual && PL.wait && !PL.drag && PL.game && Modes.replay({ ...PL.game, turns: [...PL.game.turns.slice(0, -1), { ...t, closed: true }] }, field).done) nextTurn();
  }
  if (PL.corr && gameOver()) endCorr();
  if (PL.corr && !quiet) { PL.fixed = PL.sel == null || !PL.asking; corrFor(turnFull() ? 2500 : 8000); }
  saveTurn(); if (!quiet) callTurn(); renderPlay();
}
function nextTurn() { closeTurn(); if (PL.manual) { PL.wait = false; PL.state = 'ready'; } }
// Dart eintragen. Bei einer geschlossenen Aufnahme beginnt eine neue, ausser man ergänzt sie bewusst (old).
function addDart(d, old) {
  const t = PL.turn;
  if (t && !t.closed && turnFull()) { if (!PL.manual) return -1; nextTurn(); }
  if (!PL.turn || (PL.turn.closed && (turnFull() || !(old || PL.addOld || PL.corr)))) { if (gameOver()) return -1; newTurn(); }
  PL.addOld = false;
  const i = PL.turn.darts.push(d) - 1;
  if (!PL.turn.closed) { if (!d.bounce && !PL.manual) PL.resync = true; PL.since = 0; }
  return i;
}
// Feld eintippen: ersetzt den gewählten Dart oder kommt dazu
function typeField(label) {
  const f = Modes.parse(label), d = PL.sel != null && PL.turn ? PL.turn.darts[PL.sel] : null;
  if (!d && PL.corr && turnFull()) return;               // zuerst einen Dart antippen
  if (d) { Object.assign(d, { f, x: null, y: null, bounce: false, ask: null }); if (d.auto) d.edited = true; PL.sel = null; PL.asking = false; }
  else if (addDart({ f, x: null, y: null, auto: null }) < 0) return;
  if (PL.padOnce) PL.pad = PL.padOnce = false;
  recount(); if (PL.back && turnFull()) endCorr();   // zurückgenommen und neu eingetippt: weiter im Spiel
  PL.mult = ''; changedByHand();
}
// Letzten Dart zurücknehmen, auch über die Aufnahme hinaus
function undo() {
  const t = PL.turn; PL.mult = '';
  if (PL.sel != null) { PL.sel = null; PL.asking = false; if (PL.padOnce) PL.pad = PL.padOnce = false; return renderPlay(); }
  if (!t) return;
  // Mit Kamera ist die Scheibe schon leer: Aufnahme bleibt abgeschlossen, fehlende Darts trägt man nach
  const cam = !PL.manual && t.closed && !!PL.game, early = PL.manual && t.closed && t.darts.length && !turnFull();
  PL.corr = PL.back = cam; PL.fixed = false; clearTimeout(PL.corrT);
  if (t.darts.length) { if (!early) t.darts.pop(); if (!cam) t.closed = false; t.said = ''; t.mad = false; }
  if (!t.darts.length) {
    PL.corr = PL.back = false;
    if (PL.game) PL.game.turns.pop();
    Store.remove('turns', t.id).catch(() => {}); Store.remove('images', t.id).catch(() => {});
    PL.turn = PL.game ? lastOf(PL.game.turns) || null : null;
    if (PL.game && !PL.turn) localStorage.removeItem('darts.game');
  }
  PL.sel = null; PL.wait = false; if (PL.state === 'pull') PL.state = 'ready';
  changedByHand(true);
}
function playDown(x, y, id) {
  if (searching()) return;
  const f = frontRect(), t = PL.turn, m = [(x - f.cx) / f.s, (y - f.cy) / f.s];
  let i = -1, best = 26;
  if (mine()) t.darts.forEach((d, k) => { if (d.bounce || d.x == null) return; const e = Math.hypot(d.x * f.s + f.cx - x, d.y * f.s + f.cy - y); if (e < best) { best = e; i = k; } });
  if (i < 0) {
    if (PL.state === 'start' || (t && turnFull() && !PL.manual)) { PL.sel = null; return renderPlay(); }
    i = addDart({ x: m[0], y: m[1], auto: null }, fixing() && !PL.manual);
    if (i < 0) return;
  }
  PL.asking = false; PL.sel = i; PL.drag = { id, x, y, tap: best < 26 };
  changedByHand();
}
function playMove(x, y) {
  const d = PL.turn.darts[PL.sel], s = frontRect().s * 2;   // halbe Fingergeschwindigkeit, damit man genau trifft
  if (!d || (x === PL.drag.x && y === PL.drag.y)) return;
  d.x += (x - PL.drag.x) / s; d.y += (y - PL.drag.y) / s;
  if (d.auto) d.edited = true;
  d.ask = d.alt = null; d.passed = false; recount(); PL.drag.x = x; PL.drag.y = y; PL.drag.tap = false;
  renderPlay();
}
function playUp() {
  const tap = PL.drag && PL.drag.tap; PL.drag = null;
  if (tap && PL.sel != null) { choose(PL.sel); return renderPlay(); }   // nur angetippt: Vorschläge zeigen
  changedByHand();
}

// 501: Ziel für den nächsten Dart ändern
const canPick = () => !!PL.game && PL.game.mode === 'x01' && !gameOver() && !turnOpenFull();
function openPick() { PL.pick = true; renderPlay(); }
function setPick(label) {
  const g = PL.game, l = g.turns.length, open = l && !g.turns[l - 1].closed;
  g.picks = { ...g.picks, [`${open ? l - 1 : l}:${open ? PL.turn.darts.length : 0}`]: label };
  PL.pick = false; recount(); saveGame(); renderPlay();
}

function initPlay() {
  $('btnPlay').onclick = () => { S.view = 'home'; S.front = false; S.tap = null; render(); };
  $('btnEnd').onclick = () => { if (PL.game && (PL.game.turns.length || PL.game.mode === 'bull') && !gameOver()) { PL.paused = true; renderPlay(); } else stopPlay(); };
  $('btnOther').onclick = () => { typeInstead(); renderPlay(); };
  $('btnPad').onclick = () => { if (PL.sel != null && PL.asking) typeInstead(); else { PL.pad = !PL.pad; PL.padOnce = false; corrFor(15000); } renderPlay(); };
  $('btnBounce').onclick = () => {
    if (PL.sel != null) { PL.turn.darts.splice(PL.sel, 1); PL.sel = null; }
    else if (addDart({ bounce: true, auto: null }) < 0) return;
    changedByHand();
  };
  $('lastTurn').onclick = () => { if (!PL.game || !PL.turn || !PL.turn.closed || gameOver()) return; PL.corr = !PL.corr; PL.back = false; PL.sel = null; PL.pick = false; if (PL.corr) { PL.fixed = false; corrFor(15000); } else endCorr(); renderPlay(); };
  $('btnNext').onclick = () => {
    if (PL.corr) { endCorr(); return renderPlay(); }
    if (PL.sel != null) { PL.sel = null; PL.asking = false; if (PL.padOnce) PL.pad = PL.padOnce = false; return renderPlay(); }
    if (gameOver()) { PL.fix = false; return renderPlay(); }
    if (Date.now() - PL.pushed < 900) return;      // doppelt getippt
    PL.pushed = Date.now();
    const idle = !PL.turn || PL.turn.closed;
    if (PL.manual) { if (idle) newTurn(); nextTurn(); return renderPlay(); }
    if (!idle) closeTurn();
    else if (PL.game && PL.state === 'ready' && !PL.visible) { newTurn(); closeTurn(); }   // ganze Aufnahme daneben
    // Sofort weiter: Scheibe neu ansehen, egal was die Erkennung gerade meint
    PL.old = PL.empty || PL.old;
    Object.assign(PL, { empty: null, visible: 0, wait: false, resync: false, blocked: 0, masks: [], soft: 0, bare: 0, quiet: 0, since: 0, state: 'start' });
    renderPlay();
  };
  $('go').onclick = () => { if (PL.state === 'ready' && canPick()) return openPick(); if (!PL.manual && (PL.state === 'pull' || PL.state === 'blocked')) $('btnNext').onclick(); };
  $('btnEmpty').onclick = () => {
    if (S.source !== 'camera') return startCamera(false);
    Object.assign(PL, { anyway: true, gone: false, since: 0, quiet: 0 }); render();
  };
  document.querySelectorAll('.chip').forEach((c, i) => { c.onclick = () => {
    const t = PL.turn; if (!mine()) return;
    if (t && t.darts[i]) { if (PL.sel === i) { PL.sel = null; PL.asking = false; if (PL.padOnce) PL.pad = PL.padOnce = false; corrFor(15000); } else choose(i); }
    else if (t && t.closed && !turnFull()) { PL.sel = null; PL.padOnce = PL.padOnce || !PL.pad; PL.addOld = PL.pad = true; corrFor(15000); }   // fehlenden Dart nachtragen
    renderPlay();
  }; });
  const key = (text, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = text; b.onclick = fn; $('pad').append(b); return b; };
  for (const [m, t] of [['D', 'Doppel'], ['T', 'Triple']]) key(t, 'wide mult', () => { PL.mult = PL.mult === m ? '' : m; corrFor(15000); renderPlay(); }).dataset.m = m;
  key('⌫ Zurück', 'wide back', undo).setAttribute('aria-label', 'Letzten Dart zurücknehmen');
  for (let n = 1; n <= 20; n++) key(n, 'num', () => typeField((PL.mult || '') + n));
  key('25', 'b25', () => typeField('25')); key('Bull', 'bull', () => typeField('Bull')); key('Daneben', 'miss', () => typeField('0'));
}

/* ---------- Anzeige ---------- */
function renderPlay() {
  if (!PL.on) return;
  if (Home.update()) { $('dock').hidden = $('frame').hidden = $('playInfo').hidden = $('ctlPlay').hidden = true; return; }
  $('dock').hidden = $('frame').hidden = $('playInfo').hidden = $('ctlPlay').hidden = false;
  const v = PL.view, show = v && v.show;
  const t = PL.turn, open = mine(), fix = fixing(), darts = open ? t.darts : [], ask = PL.sel != null && PL.asking && guesses(darts[PL.sel]) ? PL.sel : -1,   // Auswahl erst, wenn man den Dart antippt
    typing = PL.pad && ask < 0;
  const check = !!t && !t.closed && turnFull() && darts.some(d => d.ask);   // Aufnahme fertig, aber etwas ist unsicher
  if (PL.pick && (!canPick() || PL.state === 'pull')) PL.pick = false;
  $('playInfo').className = 'play' + (v ? ' game' : '') + (!v || show.turn === null ? ' solo' : '');
  document.querySelector('.chips').hidden = !!v && PL.game.mode === 'bull';
  $('sumCap').textContent = !v ? (t && t.closed ? 'Letzte Aufnahme' : 'Aufnahme') : (show.name ? show.name + ' · ' : '') + show.cap;
  $('sum').textContent = show ? show.big : total(t);
  $('turnCap').textContent = t && t.closed ? 'Zuletzt' : 'Aufnahme'; 
  // Während der Aufnahme die laufenden Punkte, sonst die letzte Aufnahme der Person, die jetzt dran ist
  const own = v && (!t || t.closed) ? v.info.map(i => i.p).lastIndexOf(gameOver() ? lastOf(v.info).p : v.st.p) : -1, was = own < 0 ? null : v.info[own];
  $('turnSum').textContent = !v ? (t ? total(t) : '–') : t && !t.closed ? (show.turn != null ? show.turn : total(t)) : !was ? '–' : show.turn != null ? was.got : was.pts != null ? was.pts : total(PL.game.turns[own]);
  $('avg').hidden = !show || !show.avg; $('avg').textContent = show && show.avg ? `Schnitt ${show.avg}` : '';
  renderLast(v, t, show);
  renderScore(show);
  $('playInfo').classList.toggle('old', !!t && t.closed); $('playInfo').classList.toggle('fixing', !!PL.corr);
  document.querySelectorAll('.chip').forEach((c, i) => {
    const d = darts[i];
    c.textContent = d ? field(d).label : '–';
    c.className = 'chip' + (d ? ' set' : '') + (d && d.ask ? ' ask' : '') + (d && PL.sel === i ? ' sel' : '') + (!d && i === (t && !t.closed ? darts.length : 0) && PL.state !== 'pull' && !fix ? ' next' : '');
    c.setAttribute('aria-label', d ? `Dart ${i + 1}: ${field(d).label}${d.ask ? ', unsicher' : ''}` : `Dart ${i + 1}: noch nicht geworfen`);
  });
  const n = t && !t.closed ? darts.length : 0, note = v && t && v.info.length ? lastOf(v.info).note : '', over = !!t && !t.closed && turnFull();
  // gross: das nächste Feld, klein: wie es danach weitergeht
  const aim = show ? show.title || show.aim : '', who = show ? show.name || '' : '', later = show && show.text && !show.title ? show.text.split(' ').slice(1).join(', ') : '';
  const goal = show && show.goal && !aim ? `Ziel ${show.goal}` : '';
  const off = S.source !== 'camera', find = searching();
  const [sig, main, sub] = find ? ['wait', off ? (S.starting ? 'Kamera startet' : 'Kamera ist aus') : PL.gone && PL.found ? 'Gefunden' : PL.empty || PL.old ? 'Scheibe verloren' : 'Suche Scheibe', off ? (S.starting ? 'Falls das Handy fragt: «Erlauben»' : 'Starten und «Erlauben» wählen') : S.hint || (PL.found ? 'Handy ruhig stehen lassen' : 'Handy so stellen, dass sie ganz im Bild ist')] : PL.corr || gameOver() && t.closed ? ['wait', (PL.corr && lastName(v) ? lastName(v) + ' ' : '') + 'korrigieren', PL.fixed ? `${total(t)} Punkte. Es geht gleich weiter` : `${total(t)} Punkte. Dart oben antippen`] : {
    start: ['wait', aim || who || 'Moment', aim || who ? 'Gleich bereit, Scheibe kurz frei lassen' : 'Scheibe kurz frei lassen'], motion: ['wait', 'Warten', 'Es bewegt sich noch etwas'],
    ready: ['ready', aim || who || 'Wirf!', [show && show.sub, show && show.tie ? 'Gleichstand, nochmals' : '', later ? `dann ${later}` : goal, aim || who ? 'Wirf!' : '', PL.game && PL.game.mode === 'bull' ? '' : n || v ? `Dart ${n + 1} von 3` : 'Neue Aufnahme'].filter(Boolean).join(' · ')],
    blocked: ['blocked', 'Stopp', 'Scheibe verdeckt oder Handy verschoben. Frei? Hier tippen'], pull: check && !PL.manual ? ['pull', darts.map(d => field(d).label === '0' ? '–' : field(d).label).join(' · '), `${total(t)} Punkte. Stimmt? Darts ziehen. Sonst Dart oben antippen`] : PL.manual ? ['pull', note || `${total(t)} Punkte`, '«Weiter» oder nächsten Dart eintippen'] : ['pull', PL.game && PL.game.mode === 'bull' ? 'Dart ziehen' : 'Darts ziehen', `${note || `${total(t)} Punkte`} · Tippen = weiter`],
  }[PL.state];
  $('goWho').textContent = !find && (PL.state === 'ready' || PL.state === 'start') && aim && !PL.flash && !gameOver() ? who : '';
  const big = !find && !check && PL.flash || main;
  $('go').className = `go s-${sig}` + (big.length > 14 ? ' xlong' : big.length > 7 ? ' long' : '');
  $('goMain').textContent = big; $('goSub').textContent = PL.error || (!find && PL.flash && sig === 'ready' ? `${lastOf(darts) && lastOf(darts).ask ? 'vermutlich' : 'erkannt'}. Dart ${n + 1} von 3: wirf!` : sub);
  $('frame').className = 'frame s-' + sig;
  $('playStat').className = 'pstat s-' + (PL.error ? 'blocked' : sig);
  document.body.classList.toggle('typing', typing);
  const l = playLayout(); Object.assign($('dock').style, l.dock);
  const pad = $('pad'); pad.hidden = !typing;
  pad.classList.toggle('flat', stage.clientWidth > 430 && stage.clientWidth > stage.clientHeight * 1.15); $('dock').hidden = typing;
  pad.querySelectorAll('.mult').forEach(b => b.setAttribute('aria-pressed', PL.mult === b.dataset.m));
  pad.querySelectorAll('.num').forEach((b, i) => { b.textContent = (PL.mult || '') + (i + 1); });
  $('btnPad').textContent = typing ? 'Scheibe' : 'Eintippen';

  const box = $('ask');
  box.hidden = ask < 0 || !!PL.drag;
  const pick = PL.pick && box.hidden && !find; $('aimBox').hidden = !pick;
  if (pick) {
    const st = v.st, list = Modes.choices(st.rest, 3 - st.n, st.dbl, st.pl[st.p].aim);
    $('aimOpts').replaceChildren(...list.map(l => { const b = document.createElement('button'); b.className = 'btn' + (l === show.goal ? ' primary' : ''); b.textContent = l; b.onclick = () => setPick(l); return b; }));
  }
  $('aimEdit').hidden = !(sig === 'ready' && canPick() && !PL.flash);
  $('go').hidden = !box.hidden || pick;                    // Rückfrage braucht den Platz, das Signal steht dann oben und im Rahmen
  // Beim Eintippen füllt die Tastatur den Platz, das Signal steht dann als Zeile oben
  $('playStat').textContent = typing ? (PL.sel != null ? `Dart ${PL.sel + 1}: neues Feld tippen` : PL.corr ? (PL.fixed ? 'Korrigiert' : turnFull() ? 'Dart antippen' : 'Fehlenden Dart eintippen') : sig === 'ready' ? [aim && `Ziel ${aim}`, PL.game && PL.game.mode === 'bull' ? '' : `Dart ${n + 1} von 3`].filter(Boolean).join(' · ') : PL.state === 'pull' ? `${note || `${total(t)} Punkte`}${PL.manual ? '' : ' · Darts ziehen'}` : main) : box.hidden || PL.corr ? '' : main;
  if (ask >= 0) {
    const d = darts[ask];
    $('askText').textContent = `Dart ${ask + 1}: Was stimmt?`;
    $('askOpts').replaceChildren(...guesses(d).map((o, k) => {
      const b = document.createElement('button'); b.className = 'btn' + (o.label === field(d).label ? ' primary' : ''); b.textContent = o.label === '0' ? 'Daneben' : o.label;
      b.onclick = () => { if (o.label !== field(d).label) { d.x = o.x; d.y = o.y; d.f = null; d.edited = true; } d.ask = null; d.passed = false; PL.sel = null; PL.asking = false; changedByHand(); };
      return b;
    }));
  }
  const lost = !off && !PL.manual && PL.gone && PL.state === 'start' && Date.now() - PL.goneAt > 6000, start = off && find && !S.starting;
  $('btnEmpty').hidden = !lost && !start;
  $('btnEmpty').textContent = start ? 'Kamera starten' : 'Raster passt, trotzdem starten';
  $('btnBounce').textContent = PL.sel != null ? 'Löschen' : 'Abpraller';
  $('btnBounce').disabled = find || PL.sel == null && (PL.state === 'start' || PL.corr && turnFull() || (over && !PL.manual) || gameOver());
  const idle = !t || t.closed;
  $('btnNext').textContent = PL.sel != null || PL.corr || gameOver() ? 'Fertig' : idle && v && (PL.manual || PL.state === 'ready' && !PL.visible) ? (PL.game.mode === 'bull' ? 'Daneben' : 'Alle daneben') : 'Weiter';
  $('btnNext').disabled = find || PL.sel == null && !PL.corr && !gameOver() && (PL.state === 'start' || PL.manual && idle && !v);
  if (find && l.dock.left === '0' && l.dock.top !== '0') { // hoch: Hinweis schmal halten, damit man das Kamerabild sieht
    const h = $('btnEmpty').hidden ? 104 : 180; Object.assign($('dock').style, { top: stage.clientHeight - h + 'px', height: h + 'px' });
  }
  const s = PL.sel != null && PL.drag ? darts[PL.sel] : null;
  $('field').hidden = !s; if (s) $('field').textContent = field(s).label;
  draw();
}

// Zeile über den drei Darts: wem gehören sie? Nach der Aufnahme steht hier die letzte, zum Korrigieren
const lastName = v => v && PL.game.players.length > 1 && v.info.length ? PL.game.players[lastOf(v.info).p].name : '';
function renderLast(v, t, show) {
  const b = $('lastTurn'), old = !!v && !!t && t.closed && !v.done, name = lastName(v), i = old ? lastOf(v.info) : null;
  b.className = 'last' + (old ? ' old' : '') + (PL.corr ? ' on' : ''); b.disabled = !old;
  $('lastEdit').hidden = !old; $('lastEdit').textContent = PL.corr ? 'Fertig' : 'Korrigieren';
  $('lastText').textContent = PL.corr ? `Du korrigierst ${name || 'die letzte Aufnahme'}`
    : old ? `${name || 'Zuletzt'}: ` + (PL.game.mode === 'bull' ? i.note : `${i.note === 'Überworfen' ? 'überworfen' : total(t)} (${t.darts.map(d => field(d).label === '0' ? '–' : field(d).label).join(' · ') || 'nichts getroffen'})`)
    : t && t.closed ? 'Letzte Aufnahme' : show && show.name ? `${show.name} wirft` : 'Diese Aufnahme';
}

// Zeile unter der grossen Zahl: Spieler oder Zwischenstand
function renderScore(show) {
  const s = $('score'); s.hidden = !show; if (!show) return;
  s.className = 'score' + (show.tiles ? ' tiles' + (show.tiles.length > 2 ? ' many' : '') : '');
  if (!show.tiles && !show.stat) s.hidden = true;
  if (!show.tiles) { s.textContent = show.stat; return; }
  s.replaceChildren(...show.tiles.map(p => {
    const e = document.createElement('div'), n = document.createElement('span'), b = document.createElement('b');
    e.className = 'tile' + (p.on ? ' on' : ''); const nm = document.createElement('em'); nm.textContent = p.name; n.append(nm); if (show.need > 1) n.append(`\u00a0· ${p.legs}`); b.textContent = p.big; e.append(n, b); return e;
  }));
}

const turnOpenFull = () => !!PL.turn && !PL.turn.closed && turnFull();
// Ziel auf der Scheibe umranden
function drawAim(label, f, g = ctx) {
  const R = Board.R, c = Math.PI / 180, ring = label[0] === '*', a = ring ? null : Modes.parse(label);
  g.beginPath();
  if (ring) { const [r1, r2] = label === '*D' ? [R.doubleIn, R.doubleOut] : [R.tripleIn, R.tripleOut]; g.arc(f.cx, f.cy, r1 * f.s, 0, 7); g.moveTo(f.cx + r2 * f.s, f.cy); g.arc(f.cx, f.cy, r2 * f.s, 0, 7); } else
  if (a.num === 25) g.arc(f.cx, f.cy, (label === 'Bull' ? R.bull : R.outerBull) * f.s + 2, 0, 7);
  else {
    const m = Board.ORDER.indexOf(a.num) * 18 - 90, [r1, r2] = a.mult === 2 ? [R.doubleIn, R.doubleOut] : a.mult === 3 ? [R.tripleIn, R.tripleOut] : [R.outerBull, R.doubleOut];
    g.arc(f.cx, f.cy, r2 * f.s, (m - 9) * c, (m + 9) * c); g.arc(f.cx, f.cy, r1 * f.s, (m + 9) * c, (m - 9) * c, true); g.closePath();
  }
  g.lineWidth = 7; g.strokeStyle = '#0d1220'; g.stroke(); g.lineWidth = 4; g.strokeStyle = '#ffd23f'; g.stroke();
}

// Platz aufteilen: Scheibe plus Feld fürs Signal, darunter (hoch) oder daneben (quer)
function playLayout() {
  const W = stage.clientWidth, H = stage.clientHeight, m = 10;   // Rahmen aussen nicht überdecken
  const pad = W >= 700 && H > 500, low = pad ? 220 : 150;   // iPad: höheres Signalfeld
  if (W > H * 1.15 && !(pad && W - H < 260)) {
    const size = Math.min(H, W - (W < 560 ? 170 : 200)) - 2 * m, w = W - size - 2 * m;
    return { size, cx: W - m - size / 2, cy: H / 2, dock: { left: '0', top: '0', width: w + 'px', height: H + 'px' } };
  }
  const size = Math.min(W, H - low) - 2 * m, h = H - size - 2 * m;
  return { size, cx: W / 2, cy: m + size / 2, dock: { left: '0', top: H - h + 'px', width: W + 'px', height: h + 'px' } };
}

// Scheibe ohne Darts zeichnen, f = { cx, cy, s: Punkte pro mm }
function drawFace(g, f) {
  const R = Board.R, at = (x, y) => [f.cx + x * f.s, f.cy + y * f.s];
  const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(f.cx, f.cy, r * f.s, 0, 7); g.fill(); };
  disc(203, '#161d30');
  Board.ORDER.forEach((n, i) => {
    const a = (i * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10;
    for (const [r, c] of [[R.doubleOut, i % 2 ? '#1d7a4c' : '#b02a33'], [R.doubleIn, i % 2 ? '#d9cfb4' : '#20242f'], [R.tripleOut, i % 2 ? '#1d7a4c' : '#b02a33'], [R.tripleIn, i % 2 ? '#d9cfb4' : '#20242f']]) {
      g.fillStyle = c; g.beginPath(); g.moveTo(f.cx, f.cy); g.arc(f.cx, f.cy, r * f.s, a, b); g.fill();
    }
  });
  disc(R.outerBull, '#1d7a4c'); disc(R.bull, '#b02a33');
  g.fillStyle = '#f1f3f8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.max(13, 20 * f.s)}px "Avenir Next Condensed", "Arial Narrow", sans-serif`;
  Board.ORDER.forEach((n, k) => g.fillText(n, ...at(...Board.polar(187, k * 18))));
}

// Farbige Scheibe mit den Darts der Aufnahme
function drawPlay() {
  const f = frontRect(), W = stage.clientWidth, H = stage.clientHeight, at = (x, y) => [f.cx + x * f.s, f.cy + y * f.s];
  ctx.fillStyle = '#070a12'; ctx.fillRect(0, 0, W, H);
  drawFace(ctx, f);
  if (PL.view && PL.view.show.aim && !turnOpenFull() && !PL.corr) drawAim(PL.view.show.aim, f);
  (mine() ? PL.turn.darts : []).forEach((d, i) => {
    if (d.bounce || d.x == null) return;
    const k = Math.min(1, 200 / Math.max(1, Math.hypot(d.x, d.y))), [x, y] = at(d.x * k, d.y * k), r = 11;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = d.ask ? '#0d1220' : '#ffd23f'; ctx.fill();
    ctx.lineWidth = PL.sel === i ? 5 : 2.5; ctx.strokeStyle = PL.sel === i ? '#fff' : d.ask ? '#ffd23f' : '#0d1220'; ctx.stroke();
    ctx.fillStyle = d.ask ? '#ffd23f' : '#141006'; ctx.font = '700 15px "Avenir Next Condensed", sans-serif'; ctx.fillText(i + 1, x, y + 1);
  });
}
