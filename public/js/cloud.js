/* Family connection over Firebase: account, contacts by invite code, page sync, reactions, video replies, push.
   Loaded only when config.js holds a Firebase configuration. */
import {toast, todayK} from './util.js';
import * as db from './db.js';
import {fstate, bump} from './social.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');

export async function connect(cfg, getName) {
  const F = await import('../vendor/firebase.js');
  const app = F.initializeApp(cfg.firebase);
  const auth = F.getAuth(app);
  let fs; try { fs = F.initializeFirestore(app, cfg.emulators ? {} : {localCache: F.persistentLocalCache()}); } catch (e) { fs = F.initializeFirestore(app, {}); }
  const st = F.getStorage(app);
  if (cfg.emulators) { // local testing with the Firebase emulators
    F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings:true}); F.connectFirestoreEmulator(fs, '127.0.0.1', 8080); F.connectStorageEmulator(st, '127.0.0.1', 9199); }
  const user = await new Promise((ok, fail) => { const off = F.onAuthStateChanged(auth, u => { if (u) { off(); ok(u); } }); if (!auth.currentUser) F.signInAnonymously(auth).catch(fail); });
  const uid = user.uid, D = (...p) => F.doc(fs, ...p), C = (...p) => F.collection(fs, ...p);

  // Profile and invite code
  let me = (await F.getDoc(D('users', uid))).data() || {};
  if (!me.code) { me.code = newCode(); await F.setDoc(D('users', uid), {code: me.code, name: getName() || '', created: F.serverTimestamp()}, {merge:true}); }
  const saveProfile = async () => { const name = getName() || ''; await F.setDoc(D('users', uid), {name}, {merge:true}); await F.setDoc(D('invites', me.code), {uid, name}); };
  await saveProfile();

  // Uploads: media id -> download URL, remembered on this device
  const up = (await db.get('kv', 'uploads')) || {};
  async function upload(id, folder = 'media') {
    if (up[id]) return up[id];
    const blob = await db.getMedia(id); if (!blob) return '';
    const ext = /video/.test(blob.type) ? (/mp4/.test(blob.type) ? 'mp4' : 'webm') : 'jpg';
    const r = F.ref(st, `users/${uid}/${folder}/${id}.${ext}`);
    await F.uploadBytes(r, blob, {contentType: blob.type || undefined});
    up[id] = await F.getDownloadURL(r); await db.put('kv', 'uploads', up); return up[id];
  }
  const mediaIds = slots => { const ids = new Set(); const walk = v => { if (typeof v === 'string' && /^m[0-9a-z]{8,}$/.test(v)) ids.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(slots); return [...ids]; };

  /** Copies a saved day page to the family (only today and later edits count as new pages). */
  async function syncDay(day, rec) {
    try {
      const media = {}; for (const id of mediaIds(rec.slots)) { const u = await upload(id); if (u) media[id] = u; }
      await F.setDoc(D('pages', `${uid}_${day}`), {owner: uid, ownerName: getName() || '', day, look: rec.look || 'klassik', slots: JSON.parse(JSON.stringify(rec.slots)), media, updatedAt: F.serverTimestamp()}, {merge:true});
    } catch (e) { console.warn('sync', e); }
  }

  const local = (await db.get('kv', 'cloudStreak')) || {n:0, last:''};
  const pair = other => [uid, other].sort().join('_');

  async function contacts() { return (await F.getDocs(C('users', uid, 'contacts'))).docs.map(d => ({id: d.id, ...d.data()})); }

  const api = {
    mode: 'cloud', uid, code: () => me.code, saveProfile, syncDay, contacts,
    myPageId: day => `${uid}_${day}`,
    canReact: pageId => !pageId.startsWith(uid + '_'),
    async addContact(code, rel = '') {
      code = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code === me.code) throw new Error('Das ist Ihr eigener Code.');
      const inv = await F.getDoc(D('invites', code)); if (!inv.exists()) throw new Error('Diesen Code gibt es nicht. Bitte noch einmal prüfen.');
      const {uid: other, name} = inv.data();
      await F.setDoc(D('users', uid, 'contacts', other), {name: name || 'Familie', rel, code, at: F.serverTimestamp()});
      return name || 'Familie';
    },
    async removeContact(id) { await F.deleteDoc(D('users', uid, 'contacts', id)); },
    async streak() { try { const s = (await F.getDoc(D('users', uid))).data()?.streak; if (s && (s.lastDay || '') >= (local.last || '')) return fstate({n: s.count, last: s.lastDay}); } catch (e) {} return fstate(local); },
    async feed(day) {
      const list = await contacts();
      return Promise.all(list.map(async c => {
        let page = null, flame = null;
        try { const p = await F.getDoc(D('pages', `${c.id}_${day}`)); page = p.exists() ? p.data() : null; } catch (e) {}
        try { const f = (await F.getDoc(D('flames', pair(c.id)))).data(); flame = f ? fstate({n: f.count, last: f.lastDay}) : {n:0, s:'off'}; } catch (e) {}
        return {pageId: `${c.id}_${day}`, ownerId: c.id, name: page?.ownerName || c.name, rel: c.rel, look: page?.look, day, slots: page?.slots || null, media: page?.media || {}, flame};
      }));
    },
    async reactions(pageId) {
      const out = {emojis:{}, comments:[], videos:[], my:null};
      try {
        const [rx, cm, vd] = await Promise.all(['reactions','comments','videos'].map(k => F.getDocs(F.query(C('pages', pageId, k), F.orderBy('at')))));
        rx.docs.forEach(d => { const x = d.data(); (out.emojis[x.emoji] = out.emojis[x.emoji] || []).push(x.name || 'Jemand'); if (d.id === uid) out.my = x.emoji; });
        cm.docs.forEach(d => { const x = d.data(); out.comments.push({name: x.name || 'Jemand', text: x.text, mine: x.author === uid}); });
        vd.docs.forEach(d => { const x = d.data(); out.videos.push({name: x.name || 'Jemand', url: x.url, thumb: x.thumb, dur: x.dur, mine: x.author === uid}); });
      } catch (e) { console.warn('reactions', e); }
      return out;
    },
    async react(pageId, emoji) {
      const r = D('pages', pageId, 'reactions', uid); const cur = (await F.getDoc(r)).data();
      if (cur?.emoji === emoji) await F.deleteDoc(r); else { await F.setDoc(r, {emoji, name: getName() || '', author: uid, at: F.serverTimestamp()}); await fed(); }
    },
    async comment(pageId, text) { await F.addDoc(C('pages', pageId, 'comments'), {author: uid, name: getName() || '', text, at: F.serverTimestamp()}); await fed(); },
    async videoReply(pageId, v) {
      const vid = await db.putMedia(v.blob), th = v.thumb ? await db.putMedia(v.thumb) : null;
      const url = await upload(vid, 'replies'), thumb = th ? await upload(th, 'replies') : '';
      await F.addDoc(C('pages', pageId, 'videos'), {author: uid, name: getName() || '', url, thumb, dur: Math.round(v.dur || 0), at: F.serverTimestamp()}); await fed();
    },
    /** Turns on push notifications for this browser (needs the VAPID key from config.js). */
    async enablePush(swReg) {
      if (!(await F.isSupported())) throw new Error('Dieser Browser kann keine Benachrichtigungen. Auf dem iPhone: App erst zum Home-Bildschirm hinzufügen.');
      const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt.');
      const m = F.getMessaging(app);
      await new Promise((ok, fail) => { const t = setTimeout(() => fail(new Error('Keine Antwort vom Push-Dienst.')), 20000);
        F.onRegistered(m, async fid => { clearTimeout(t); await F.setDoc(D('users', uid, 'devices', fid), {platform: 'web', ua: navigator.userAgent.slice(0, 200), at: F.serverTimestamp()}); ok(); });
        F.register(m, {vapidKey: cfg.vapidKey, serviceWorkerRegistration: swReg}).catch(fail); });
      F.onMessage(m, p => toast(`${p.notification?.title || ''} ${p.notification?.body || ''}`.trim()));
      return true;
    },
    async setPushPrefs(prefs) { await F.setDoc(D('users', uid), {settings: prefs}, {merge:true}); },
    async pushPrefs() { return (await F.getDoc(D('users', uid))).data()?.settings || {}; }
  };
  async function fed() { if (bump(local)) { await db.put('kv', 'cloudStreak', local); toast(`Ihre Flamme brennt: ${local.n} ${local.n===1?'Tag':'Tage'} in Folge!`); } }
  return api;
}
