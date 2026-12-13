/* Local storage in IndexedDB: day pages, media blobs (photos, videos) and settings.
   Everything stays on the device; cloud.js copies it to the server when the family connection is on. */
const DB = 'tagesseite', VER = 1;
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((ok, fail) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => { const d = r.result;
      if (!d.objectStoreNames.contains('days')) d.createObjectStore('days');
      if (!d.objectStoreNames.contains('media')) d.createObjectStore('media');
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((ok, fail) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const r = fn(s);
    t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });
}
export const get = (store, k) => tx(store, 'readonly', s => s.get(k));
export const put = (store, k, v) => tx(store, 'readwrite', s => s.put(v, k));
export const del = (store, k) => tx(store, 'readwrite', s => s.delete(k));
export const keys = store => tx(store, 'readonly', s => s.getAllKeys());
/** All day records between two keys (inclusive), as [{day, ...rec}]. */
export async function range(from, to) {
  const d = await open();
  return new Promise((ok, fail) => { const out = []; const t = d.transaction('days'); const c = t.objectStore('days').openCursor(IDBKeyRange.bound(from, to));
    c.onsuccess = () => { const cur = c.result; if (cur) { out.push({day:cur.key, ...cur.value}); cur.continue(); } else ok(out); }; c.onerror = () => fail(c.error); });
}

/* Media: blobs by id, with object URLs cached for rendering. */
const urls = new Map();
export async function putMedia(blob) { const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); await put('media', id, blob); return id; }
export const getMedia = id => get('media', id);
export async function mediaUrl(id) {
  if (!id) return '';
  if (urls.has(id)) return urls.get(id);
  const b = await get('media', id); const u = b ? URL.createObjectURL(b) : '';
  urls.set(id, u); return u;
}
export const cachedUrl = id => urls.get(id) || '';
/** Loads object URLs for every media id found in the given values. */
export async function preload(...vals) {
  const ids = new Set(); const walk = v => { if (!v) return; if (typeof v === 'string') { if (/^m[0-9a-z]{8,}$/.test(v)) ids.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (typeof v === 'object') Object.values(v).forEach(walk); };
  vals.forEach(walk); await Promise.all([...ids].map(mediaUrl));
}
export async function persist() { try { return await navigator.storage?.persist?.(); } catch (e) { return false; } }
/** Deletes everything stored on this device (used when signing out and wiping). */
export async function wipe() { const d = await open(); d.close(); dbp = null; await new Promise(ok => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => ok(); }); }
