'use strict';
// Töne und Ansagen. Das iPhone erlaubt beides erst nach einem Tipp: jede Berührung schaltet es still frei.
const Sound = (() => {
  const KEY = 'darts.sound';
  const opt = { tone: true, call: true, rest: true, vol: 0.8, lang: 'de', ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)); } catch { /* voll */ } };
  const log = [];                                      // letzte Ansagen, nur für Tests
  let ac, talked = false;

  function unlock() {
    if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch { /* älteres iOS */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !ac) ac = new AC();
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    if (!talked && window.speechSynthesis) { talked = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  }
  for (const e of ['pointerup', 'touchend', 'click']) document.addEventListener(e, unlock, { capture: true, passive: true });

  function beep(freq, at, len, vol, type = 'sine', to = freq) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * opt.vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
  }
  function play(what) {
    log.push(what); if (log.length > 40) log.shift();
    if (!ac) return; if (ac.state !== 'running') ac.resume().catch(() => {});
    if (what === 'klack') { beep(1900, 0, 0.05, 0.5, 'square', 700); beep(320, 0, 0.09, 0.9, 'triangle', 130); }
    if (what === 'frage') { beep(520, 0, 0.14, 0.7, 'triangle'); beep(780, 0.16, 0.2, 0.7, 'triangle'); }
    if (what === 'gross') [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.09, i === 3 ? 0.5 : 0.12, 0.5, 'triangle'));
  }

  /* ---------- Zahlen in Worten ---------- */
  const DE = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const DE10 = ['', '', 'zwanzig', 'dreissig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function word(n, lang = opt.lang) {
    if (n >= 100) { const h = Math.floor(n / 100), r = n % 100; return lang === 'de' ? (h > 1 ? DE[h] : '') + 'hundert' + (r ? word(r, lang) : '') : `${EN[h]} hundred${r ? ' and ' + word(r, lang) : ''}`; }
    if (n < 20) return (lang === 'de' ? DE : EN)[n];
    const z = Math.floor(n / 10), e = n % 10;
    return lang === 'de' ? (e ? (e === 1 ? 'ein' : DE[e]) + 'und' : '') + DE10[z] : EN10[z] + (e ? '-' + EN[e] : '');
  }

  const voice = () => { const c = opt.lang === 'de' ? 'de' : 'en-GB', vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith(c)); return vs.find(v => /premium|enhanced|erweitert/i.test(v.name + v.voiceURI)) || vs.find(v => v.default) || vs[0] || null; };
  function say(text, { big = 0 } = {}) {
    log.push(text); if (log.length > 40) log.shift();
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text), v = voice();
    if (v) u.voice = v; u.lang = v ? v.lang : opt.lang === 'de' ? 'de-DE' : 'en-GB';
    u.volume = opt.vol; u.rate = big > 1 ? 0.75 : big ? 0.88 : 1; u.pitch = big > 1 ? 1.35 : big ? 1.15 : 1;
    speechSynthesis.resume(); speechSynthesis.speak(u);
  }
  const quiet = () => { if (window.speechSynthesis && speechSynthesis.speaking) speechSynthesis.cancel(); };

  /* ---------- Was gesagt wird ---------- */
  const dart = unsure => { if (opt.tone) play(unsure ? 'frage' : 'klack'); };
  const cap = s => s[0].toUpperCase() + s.slice(1);
  function points(n) {
    if (!opt.call) return;
    quiet();
    if (n === 180) { play('gross'); setTimeout(() => say(opt.lang === 'de' ? 'Huuundertachtzig!' : 'One huuundred and eighty!', { big: 2 }), 350); return; }
    say(n ? cap(word(n)) + (n >= 100 ? '!' : '.') : opt.lang === 'de' ? 'Keine Punkte.' : 'No score.', { big: n >= 100 ? 1 : 0 });
  }
  // Fertiger Satz: [Deutsch, Englisch]
  function text(pair, big, after) { if (opt.call) { if (!after) quiet(); say(pair[opt.lang === 'de' ? 0 : 1], { big }); } }
  function need(rest, name) {
    if (!opt.call || !opt.rest) return;
    const w = word(rest); say(opt.lang === 'de' ? `${name ? name + ', du' : 'Du'} brauchst ${w}.` : `${name ? name + ', you' : 'You'} require ${w}.`);
  }
  function test() { unlock(); if (opt.tone) play('klack'); setTimeout(() => { points(100); need(40); }, 400); }

  return { opt, save, log, word, play, dart, points, text, need, test, unlock };
})();
