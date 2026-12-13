/* Background music of a page: starts only after a tap, can be switched off for good ("stumm"). */
import {MEL, MEL_GROUPS, playMelody} from './media.js';
import {loopTrack} from './music.js';
import {S, saveSettings} from './store.js';

let ac = null, master = null, stopFn = null, timer = 0, cur = 0;
const subs = new Set();
const tell = () => subs.forEach(f => { try { f(); } catch (e) {} });
export const onBgm = f => { subs.add(f); return () => subs.delete(f); };
export const playing = () => cur;           // index of the playing piece, 0 = none
export const muted = () => !!S.musicOff;

export function stop() { clearTimeout(timer); timer = 0; if (stopFn) { try { stopFn(); } catch (e) {} } stopFn = null; const was = cur; cur = 0; if (was) tell(); }
/** Plays piece idx (index into MEL) until stop(). Returns false when music is muted or not available. */
export function play(idx) {
  stop(); const m = MEL[idx]; if (!idx || !m || muted()) return false;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
    if (!master) { master = ac.createGain(); master.gain.value = .6; master.connect(ac.destination); }
    if (m[3]) stopFn = loopTrack(ac, master, m[3]);
    else { let s = () => {}; const again = () => { s = playMelody(ac, master, idx, ac.currentTime + .1, 60); timer = setTimeout(again, 59500); }; again(); stopFn = () => s(); }
    cur = idx; tell(); return true;
  } catch (e) { return false; }
}
export const toggle = idx => (cur === idx ? (stop(), false) : play(idx));
export async function setMuted(v) { S.musicOff = !!v; await saveSettings(); if (v) stop(); tell(); }
export const nameOf = idx => MEL[idx]?.[0] || '';
export { MEL_GROUPS, MEL };
