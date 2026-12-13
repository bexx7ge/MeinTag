/* App state: settings and day pages, saved in IndexedDB. Listeners hear about every saved day (cloud sync). */
import * as db from './db.js';
import {DEFAULT10} from './tiles.js';

export const S = {name:'', look:'klassik', size:1, tab:'heute', setupDone:false};
const listeners = new Set();
export const onDaySaved = fn => listeners.add(fn);

export async function loadSettings() {
  try { Object.assign(S, (await db.get('kv', 'settings')) || {}); } catch (e) {}
  return S;
}
export async function saveSettings() { try { await db.put('kv', 'settings', {...S}); } catch (e) {} }

/** The page of a day. A new day takes the tile choice of the latest earlier day. */
/** Der Baustein „Spruch zum Schmunzeln“ ist keine Standardbaustein mehr; nur wenn sie noch nie bearbeitet wurde, verschwindet sie von selbst. */
const unusedMeme = t => !(t.type === 'meme' && !Object.keys(t.data || {}).length);
export async function getDay(day, create = true) {
  let rec = await db.get('days', day);
  const stored = !!rec;
  if (!rec && create) {
    const all = (await db.keys('days')).filter(k => k < day).sort();
    const prev = all.length ? await db.get('days', all[all.length-1]) : null;
    rec = {slots: (prev ? prev.slots.filter(unusedMeme).map(s => s.type) : DEFAULT10).map(type => ({type, data:{}})), look: S.look, createdAt: Date.now()};
  }
  // Der alte Baustein „Früher war’s so“ ohne eigenen Inhalt wird zum neuen Baustein „Damals“
  if (rec && rec.slots) rec.slots = rec.slots.filter(t => t.type !== 'clip' && (!stored || unusedMeme(t))); // Baustein „Clip des Tages“ gibt es nicht mehr
  if (rec && rec.slots) rec.slots.forEach(t => { if (t.type === 'frueher' && !Object.keys(t.data || {}).length) t.type = 'damals'; });
  return rec || null;
}
export async function saveDay(day, rec) {
  rec.updatedAt = Date.now(); rec.look = rec.look || S.look;
  await db.put('days', day, rec);
  listeners.forEach(fn => { try { fn(day, rec); } catch (e) {} });
}
export const allDays = async () => (await db.keys('days')).sort();
