/* Music made by the app itself: small synthesizers play chords, bass, drums and a tune in different styles.
   Nothing is downloaded and nothing is copied from a recording, so no licence applies. */
const NOTE = m => 440 * 2 ** ((m - 69) / 12);
const Q = {M: [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], P: [0, 7]};

/* Styles: bpm, key (midi root), chords as [semitones above key, quality], feel */
export const TRACKS = [
  {id: 'pop1', n: 'Sonniger Pop', g: 'Pop', bpm: 112, key: 60, prog: [[0,'M'],[7,'M'],[9,'m'],[5,'M']], feel: 'pop', seed: 11},
  {id: 'pop2', n: 'Pop am Abend', g: 'Pop', bpm: 100, key: 55, prog: [[0,'M'],[9,'m'],[5,'M'],[7,'M']], feel: 'pop', seed: 23},
  {id: 'pop3', n: 'Gute Laune Pop', g: 'Pop', bpm: 124, key: 62, prog: [[0,'M'],[5,'M'],[9,'m'],[7,'M']], feel: 'pop', seed: 37},
  {id: 'rock1', n: 'Rock klassisch', g: 'Rock und Oldies', bpm: 128, key: 52, prog: [[0,'P'],[5,'P'],[7,'P'],[5,'P']], feel: 'rock', seed: 5},
  {id: 'oldie1', n: 'Rock ’n’ Roll der 50er', g: 'Rock und Oldies', bpm: 150, key: 57, prog: [[0,'7'],[0,'7'],[5,'7'],[0,'7'],[7,'7'],[5,'7'],[0,'7'],[7,'7']], feel: 'shuffle', seed: 17},
  {id: 'swing1', n: 'Swing am Sonntag', g: 'Rock und Oldies', bpm: 132, key: 60, prog: [[2,'m7'],[7,'7'],[0,'M7'],[9,'m7']], feel: 'swing', seed: 29},
  {id: 'schl1', n: 'Schlager zum Mitklatschen', g: 'Schlager', bpm: 118, key: 53, prog: [[0,'M'],[0,'M'],[5,'M'],[7,'7']], feel: 'oompah', seed: 41},
  {id: 'schl2', n: 'Schlager-Walzer', g: 'Schlager', bpm: 150, key: 57, prog: [[0,'M'],[5,'M'],[7,'7'],[0,'M']], feel: 'waltz', seed: 53},
  {id: 'chill1', n: 'Entspannt am Morgen', g: 'Entspannt', bpm: 72, key: 53, prog: [[0,'M7'],[7,'M'],[2,'m7'],[0,'M7']], feel: 'chill', seed: 61},
  {id: 'chill2', n: 'Ruhiger Abend', g: 'Entspannt', bpm: 64, key: 57, prog: [[0,'m7'],[8,'M7'],[3,'M'],[10,'M']], feel: 'chill', seed: 71},
  {id: 'folk1', n: 'Lagerfeuer', g: 'Entspannt', bpm: 100, key: 55, prog: [[0,'M'],[5,'M'],[7,'M'],[0,'M']], feel: 'folk', seed: 83},
  {id: 'xmas1', n: 'Winterzauber', g: 'Weihnachten', bpm: 90, key: 60, prog: [[0,'M'],[9,'m'],[5,'M'],[7,'7']], feel: 'bells', seed: 97}
];
const BY = Object.fromEntries(TRACKS.map(t => [t.id, t]));

const rng = s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const noises = new WeakMap();
const noise = ac => { let b = noises.get(ac); if (!b) { b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(ac, b); } return b; };

function voice(C, t, len, midi, type, vol, o = {}) {
  const {ac, dest, keep} = C, osc = ac.createOscillator(), g = ac.createGain(); osc.type = type; osc.frequency.value = NOTE(midi);
  const a = o.a ?? .01, end = t + len;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(Math.max(.0001, vol * (o.sus ?? .5)), t + len * .6); g.gain.linearRampToValueAtTime(0, end);
  let out = osc; if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); out = f; }
  out.connect(g); g.connect(dest); osc.start(t); osc.stop(end + .02); keep.push(osc);
}
function kick(C, t, v = .5) { const {ac, dest, keep} = C, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .13);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(g); g.connect(dest); o.start(t); o.stop(t + .22); keep.push(o); }
function hit(C, t, len, freq, kind, v) { const {ac, dest, keep} = C, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise(ac); f.type = kind; f.frequency.value = freq;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + len + .02); keep.push(s); }
const snare = (C, t, v = .35) => { hit(C, t, .16, 1800, 'bandpass', v); voice(C, t, .08, 52, 'triangle', v * .5, {a: .002}); };
const hat = (C, t, v = .12, len = .05) => hit(C, t, len, 7000, 'highpass', v);

const chordNotes = (T, bar) => { const [off, q] = T.prog[bar % T.prog.length]; return {root: T.key + off, notes: Q[q].map(i => T.key + off + i), q}; };

/** One bar of a track starting at time t. */
function bar(C, T, n, t) {
  const beat = 60 / T.bpm, ch = chordNotes(T, n), R = rng(T.seed * 1000 + (n % T.prog.length) * 31), f = T.feel;
  const lead = (steps, vol = .16, type = 'triangle', lp) => { // a small tune from the scale, same every time round
    const sc = [0, 2, 4, 7, 9, 12], base = T.key + 12;
    steps.forEach(([b, l]) => { if (R() < .22) return; const useChord = R() < .55; const m = useChord ? ch.notes[Math.floor(R() * ch.notes.length)] + 12 : base + sc[Math.floor(R() * sc.length)];
      voice(C, t + b * beat, l * beat * .9, m, type, vol, {lp}); }); };
  if (f === 'pop') {
    ch.notes.forEach(m => voice(C, t, beat * 4, m, 'sine', .07, {a: .03, sus: .8}));
    for (let i = 0; i < 4; i++) { kick(C, t + i * beat, i % 2 ? 0 : .5); if (i % 2) snare(C, t + i * beat, .25); }
    for (let i = 0; i < 8; i++) hat(C, t + i * beat / 2, i % 2 ? .1 : .06);
    [0, 1.5, 2, 3.5].forEach(b => voice(C, t + b * beat, beat * .9, ch.root - 12, 'triangle', .3, {lp: 700}));
    lead([[0, 1], [1, .5], [1.5, .5], [2, 1], [3, .5], [3.5, .5]], .13, 'triangle');
  } else if (f === 'rock') {
    ch.notes.forEach(m => [0, 1, 2, 3].forEach(i => voice(C, t + i * beat, beat * .95, m - 12, 'sawtooth', .09, {lp: 900, sus: .7})));
    [0, 2].forEach(i => kick(C, t + i * beat, .55)); [1, 3].forEach(i => snare(C, t + i * beat, .4));
    for (let i = 0; i < 8; i++) hat(C, t + i * beat / 2, .1);
    voice(C, t, beat * 2, ch.root - 24, 'sawtooth', .22, {lp: 400}); voice(C, t + 2 * beat, beat * 2, ch.root - 24, 'sawtooth', .22, {lp: 400});
    lead([[0, 1], [1, 1], [2, .5], [2.5, .5], [3, 1]], .1, 'square', 1500);
  } else if (f === 'shuffle') {
    const sw = beat * 2 / 3; // triplet feel
    for (let i = 0; i < 4; i++) { kick(C, t + i * beat, i % 2 ? 0 : .5); if (i % 2) snare(C, t + i * beat, .35); hat(C, t + i * beat, .1); hat(C, t + i * beat + sw, .07); }
    const w = [0, 4, 7, 9, 10, 9, 7, 4]; w.forEach((s, i) => voice(C, t + i * beat / 2 * (i % 2 ? 1.0 : 1.0), beat * .45, ch.root - 12 + s, 'triangle', .26, {lp: 800}));
    ch.notes.forEach(m => voice(C, t + beat, beat * .5, m, 'square', .05, {lp: 1200})); ch.notes.forEach(m => voice(C, t + 3 * beat, beat * .5, m, 'square', .05, {lp: 1200}));
    lead([[0, .5], [.5, .5], [1, 1], [2, .5], [2.5, .5], [3, 1]], .1, 'square', 1800);
  } else if (f === 'swing') {
    const sw = beat * 2 / 3;
    for (let i = 0; i < 4; i++) { hit(C, t + i * beat, .12, 6000, 'highpass', .1); hit(C, t + i * beat + sw, .08, 6000, 'highpass', .06); }
    [1, 3].forEach(i => hat(C, t + i * beat, .16, .08)); kick(C, t, .25);
    const w = [0, 4, 7, 4]; w.forEach((s, i) => voice(C, t + i * beat, beat * .9, ch.root - 12 + s, 'triangle', .28, {lp: 700}));
    ch.notes.forEach(m => voice(C, t + .0 * beat, beat * 1.5, m, 'sine', .08, {a: .02})); ch.notes.forEach(m => voice(C, t + 2.5 * beat, beat * 1.2, m, 'sine', .08, {a: .02}));
    lead([[0, .5], [.5, .5], [1, 1], [2, .5], [3, 1]], .1, 'triangle');
  } else if (f === 'oompah') {
    for (let i = 0; i < 4; i++) { if (i % 2 === 0) { voice(C, t + i * beat, beat * .6, ch.root - 12, 'triangle', .34, {lp: 600}); kick(C, t + i * beat, .35); }
      else { ch.notes.forEach(m => voice(C, t + i * beat, beat * .5, m, 'square', .05, {lp: 1300})); snare(C, t + i * beat, .25); } }
    for (let i = 0; i < 8; i++) hat(C, t + i * beat / 2, .06);
    lead([[0, 1], [1, 1], [2, 1], [3, .5], [3.5, .5]], .14, 'triangle');
  } else if (f === 'waltz') {
    voice(C, t, beat * .8, ch.root - 12, 'triangle', .34, {lp: 600}); kick(C, t, .3);
    [1, 2].forEach(i => ch.notes.forEach(m => voice(C, t + i * beat, beat * .6, m, 'square', .045, {lp: 1200})));
    lead([[0, 1.5], [1.5, .5], [2, 1]], .14, 'triangle');
  } else if (f === 'chill') {
    ch.notes.forEach(m => voice(C, t, beat * 4, m, 'sine', .08, {a: .4, sus: .9}));
    voice(C, t, beat * 4, ch.root - 12, 'sine', .16, {a: .1, sus: .9});
    ch.notes.concat(ch.notes[0] + 12).forEach((m, i) => voice(C, t + i * beat * .5 + 2 * beat, beat * 1.2, m + 12, 'triangle', .06, {a: .02}));
    lead([[0, 2], [2, 1], [3, 1]], .08, 'sine');
  } else if (f === 'folk') {
    const pat = [0, 2, 1, 2, 0, 2, 1, 2]; pat.forEach((k, i) => voice(C, t + i * beat / 2, beat * .8, ch.notes[k] + (k ? 0 : -12), 'triangle', .16, {a: .005, sus: .2}));
    lead([[0, 1], [1, 1], [2, 1.5], [3.5, .5]], .1, 'sine');
  } else if (f === 'bells') {
    ch.notes.forEach(m => voice(C, t, beat * 4, m - 12, 'sine', .07, {a: .2, sus: .8}));
    for (let i = 0; i < 8; i++) hit(C, t + i * beat / 2, .06, 9000, 'highpass', .05);
    for (let i = 0; i < 8; i++) { const m = ch.notes[i % ch.notes.length] + 24; voice(C, t + i * beat / 2, beat * 1.4, m, 'sine', .09, {a: .003, sus: .1}); }
    lead([[0, 1], [1.5, .5], [2, 1], [3, 1]], .09, 'sine');
  }
}
const barLen = T => 60 / T.bpm * (T.feel === 'waltz' ? 3 : 4);

/** Plays a track for a fixed time into dest (used for the video captions). Returns a stop function. */
export function renderTrack(ac, dest, id, start, dur) {
  const T = BY[id]; if (!T) return () => {}; const C = {ac, dest, keep: []}, L = barLen(T);
  for (let n = 0, t = start; t < start + dur; n++, t += L) bar(C, T, n, t);
  const g = ac.createGain(); // soft fade out at the end
  return () => C.keep.forEach(o => { try { o.stop(); } catch (e) {} });
}

/** Plays a track again and again until stopped (page background music). */
export function loopTrack(ac, dest, id) {
  const T = BY[id]; if (!T) return () => {}; const C = {ac, dest, keep: []}, L = barLen(T);
  let n = 0, t = ac.currentTime + .1, alive = true;
  const pump = () => { if (!alive) return; while (t < ac.currentTime + 6) { bar(C, T, n++, t); t += L; } C.keep = C.keep.filter(o => o.context.currentTime < t + 1 && true); };
  pump(); const timer = setInterval(pump, 1500);
  return () => { alive = false; clearInterval(timer); C.keep.forEach(o => { try { o.stop(); } catch (e) {} }); };
}
