/* Family connection to the MeinTag server (Cloudflare Worker, same address as the app):
   account (e-mail and password, invitations), contacts by family code, page sync, reactions,
   video replies and Web Push. Used only when the server answers at /api/hello. */
import {toast} from './util.js';
import * as db from './db.js';
import {fstate, bump} from './social.js';

const enc = new TextEncoder();
const b64url = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const mediaUrl = p => p ? '/api/media/' + p : '';

/** The password never leaves the device as typed: it is turned into a 64-character key first. */
export async function derive(email, password) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', iterations: 200000, salt: enc.encode('meintag:' + email.trim().toLowerCase())}, key, 256);
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** PIN: the same fixed salt for everybody; the server adds its own salt on top. */
export const derivePin = pin => derive('pin@meintag.invalid', String(pin));

async function call(method, path, body) {
  let r;
  try { r = await fetch(path, {method, headers: body !== undefined ? {'Content-Type': 'application/json'} : {}, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin'}); }
  catch (e) { throw Object.assign(new Error('Keine Internetverbindung.'), {code: 'network'}); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Fehler'), {code: data.error || 'error', status: r.status});
  return data;
}

export async function connect(hello, getName, setName = () => {}) {
  let me = null;
  try { me = (await call('GET', '/api/me')).me; } catch (e) { if (e.code === 'network') throw e; }

  const h = {
    user: () => me,
    async signIn(email, password) { me = (await call('POST', '/api/login', {email, pw: await derive(email, password)})).me; },
    async signInPin(name, pin) { me = (await call('POST', '/api/login-pin', {name, pw: await derivePin(pin)})).me; },
    async registerPin(name, pin, invite) { me = (await call('POST', '/api/register-pin', {name, invite, pw: await derivePin(pin)})).me; return me.loginName; },
    async register(email, password, name, invite) { me = (await call('POST', '/api/register', {email, name, invite, pw: await derive(email, password)})).me; },
    async registerAdmin(email, password, name) { me = (await call('POST', '/api/register-admin', {email, name, pw: await derive(email, password)})).me; },
    async signOut() { await call('POST', '/api/logout').catch(() => {}); me = null; },
    async readInvite(code) { return await call('GET', '/api/invite/' + encodeURIComponent(code)); }
  };
  if (!me) { const {gate} = await import('./auth.js'); await gate(h); }
  await db.put('kv', 'cloud', true);
  const uid = me.id;

  if (!getName() && me.name) setName(me.name);
  const saveProfile = async () => { const name = (getName() || '').slice(0, 30); if (name && name !== me.name) { me = (await call('PATCH', '/api/me', {name})).me; } };
  saveProfile().catch(() => {});

  // Media: uploaded once, then shown from the server (only for connected family)
  const up = (await db.get('kv', 'uploads')) || {};
  async function upload(id, folder = 'media') {
    if (up[id]) return up[id];
    const blob = await db.getMedia(id); if (!blob) return '';
    const ext = /video/.test(blob.type) ? (/mp4/.test(blob.type) ? 'mp4' : 'webm') : 'jpg';
    const path = `${uid}/${folder}/${id}.${ext}`;
    const r = await fetch('/api/media/' + path, {method: 'PUT', body: blob, headers: {'Content-Type': blob.type || (ext === 'jpg' ? 'image/jpeg' : 'video/' + ext)}});
    if (!r.ok) { if (r.status === 413) toast('Das Video ist zu groß (höchstens 50 MB).'); if (r.status === 507) toast('Der Speicher von MeinTag ist voll. Bitte beim Ersteller melden.'); throw new Error('upload ' + r.status); }
    up[id] = path; await db.put('kv', 'uploads', up); return path;
  }
  const mediaIds = slots => { const ids = new Set(); const walk = v => { if (typeof v === 'string' && /^m[0-9a-z]{8,}$/.test(v)) ids.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(slots); return [...ids]; };

  /** Copies a saved day page to the family. */
  async function syncDay(day, rec) {
    try {
      const media = {}; for (const id of mediaIds(rec.slots)) { const p = await upload(id); if (p) media[id] = p; }
      await call('PUT', '/api/pages/' + day, {look: rec.look || 'klassik', bgm: rec.bgm || 0, shape: rec.shape || '', slots: JSON.parse(JSON.stringify(rec.slots)), media});
      return true;
    } catch (e) { console.warn('sync', e); return false; }
  }

  const local = (await db.get('kv', 'cloudStreak')) || {n: 0, last: ''};
  async function fed() { if (bump(local)) { await db.put('kv', 'cloudStreak', local); toast(`Ihr Stern leuchtet: ${local.n} ${local.n === 1 ? 'Tag' : 'Tage'} in Folge!`); } }
  const errText = {code_unknown: 'Diesen Code gibt es nicht. Bitte noch einmal prüfen.', own_code: 'Das ist Ihr eigener Code.'};
  const mapMedia = m => Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, mediaUrl(v)]));

  const api = {
    mode: 'cloud', uid, code: () => me.code, saveProfile, syncDay,
    contacts: async () => (await call('GET', '/api/contacts')).map(c => ({...c, avatar: mediaUrl(c.avatar)})),
    news: async () => (await call('GET', '/api/news')).items || [],
    avatar: () => ({url: mediaUrl(me.avatar), shape: me.avatarShape}),
    async setAvatar(blob, shape) { const path = await upload(await db.putMedia(blob), 'avatar'); me = (await call('PATCH', '/api/me', {avatar: path, avatarShape: shape})).me; },
    async clearAvatar() { me = (await call('PATCH', '/api/me', {avatar: ''})).me; },
    email: () => me.email,
    loginName: () => me.loginName || '',
    async deleteAccount(secret) { const pw = me.email ? await derive(me.email, secret) : await derivePin(secret); await call('DELETE', '/api/me', {pw}); await db.del('kv', 'cloud'); await db.del('kv', 'uploads'); await db.wipe(); },
    isAdminNow: () => !!me.admin,
    async setPin(pin) { me = (await call('POST', '/api/pin', {pw: await derivePin(pin)})).me; return me.loginName; },
    async resetMemberPin(id, pin) { await call('POST', `/api/members/${id}/pin`, {pw: await derivePin(pin)}); },
    myPageId: day => `${uid}_${day}`,
    canReact: pageId => !pageId.startsWith(uid + '_'),
    /** Whether this person may see my pages. */
    setVisible: (id, visible) => call('PATCH', '/api/contacts/' + id, {hidden: !visible}),
    async streak() {
      try { const s = (await call('GET', '/api/me')).me.streak; if ((s.last || '') >= (local.last || '')) return fstate({n: s.n, last: s.last}); } catch (e) {}
      return fstate(local);
    },
    async feed(day) {
      const list = await call('GET', '/api/feed?day=' + day);
      return list.map(c => { const p = c.page;
        return {pageId: `${c.ownerId}_${day}`, ownerId: c.ownerId, name: p?.owner_name || c.name, rel: c.rel, avatar: mediaUrl(c.avatar), shape: c.shape, pastHidden: !!c.pastHidden, look: p?.look, shape: p?.shape || '', bgm: p?.bgm || 0, day, slots: p?.slots || null, media: mapMedia(p?.media),
          flame: c.flame ? fstate({n: c.flame.count, last: c.flame.last_day}) : {n: 0, s: 'off'}}; });
    },
    async reactions(pageId) {
      const out = {emojis: {}, comments: [], videos: [], my: null};
      try {
        const d = await call('GET', `/api/pages/${pageId}/reactions`);
        d.reactions.forEach(x => { (out.emojis[x.emoji] = out.emojis[x.emoji] || []).push(x.name || 'Jemand'); if (x.author === uid) out.my = x.emoji; });
        d.comments.forEach(x => out.comments.push({id: x.id, tile: x.tile, name: x.name || 'Jemand', text: x.text, mine: x.author === uid}));
        d.videos.forEach(x => out.videos.push({name: x.name || 'Jemand', url: mediaUrl(x.path), thumb: mediaUrl(x.thumb_path), dur: Number(x.dur), mine: x.author === uid}));
      } catch (e) { console.warn('reactions', e); }
      return out;
    },
    async react(pageId, emoji) {
      const d = await call('GET', `/api/pages/${pageId}/reactions`).catch(() => null);
      const mine = d?.reactions.find(x => x.author === uid)?.emoji;
      if (mine === emoji) { await call('DELETE', `/api/pages/${pageId}/reaction`); return; }
      await call('PUT', `/api/pages/${pageId}/reaction`, {emoji}); await fed();
    },
    async comment(pageId, text, tile, tname) { const r = await call('POST', `/api/pages/${pageId}/comments`, {text, tile: tile ?? null, tname: tname || ''}); await fed(); return r.id; },
    async uncomment(pageId, id) { await call('DELETE', `/api/pages/${pageId}/comments?id=${id}`); },
    async videoReply(pageId, v) {
      const vid = await db.putMedia(v.blob), th = v.thumb ? await db.putMedia(v.thumb) : null;
      const path = await upload(vid, 'replies'), thumb = th ? await upload(th, 'replies') : '';
      await call('POST', `/api/pages/${pageId}/videos`, {path, thumb, dur: Math.min(10, Math.round(v.dur || 0))}); await fed();
    },
    /** Turns on Web Push for this browser (standard Push API, no Google account needed). */
    async enablePush(swReg) {
      if (!swReg || !('PushManager' in window)) throw new Error('Dieser Browser kann keine Benachrichtigungen. Auf dem iPhone: MeinTag erst zum Home-Bildschirm hinzufügen.');
      const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt.');
      const {vapidPublicKey} = await call('GET', '/api/hello');
      let sub = await swReg.pushManager.getSubscription();
      if (sub?.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== vapidPublicKey) { await sub.unsubscribe(); sub = null; }
      sub = sub || await swReg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64url(vapidPublicKey)});
      await call('POST', '/api/push', {subscription: sub.toJSON()});
      return true;
    },
    // Wie geht es Ihnen?
    checkin: () => call('GET', '/api/checkin'),
    checkinSet: b => call('PUT', '/api/checkin', b),
    checkinAnswer: mood => call('POST', '/api/checkin/answer', {mood}),
    checkinFeed: () => call('GET', '/api/checkin/feed'),
    checkinOffer: (id, hour) => call('POST', `/api/members/${id}/checkin-offer`, {hour}),
    // Chat
    chatList: () => call('GET', '/api/chat'),
    chatMsgs: (id, after = 0) => call('GET', `/api/chat/${id}${after ? '?after=' + after : ''}`),
    chatDelete: id => call('DELETE', '/api/chat/msg/' + id),
    chatPrefs: (id, muted, blocked) => call('PATCH', `/api/chat/${id}/prefs`, {muted, blocked}),
    chatUrl: mediaUrl,
    async chatSend(id, {kind = 'text', body = '', blob = null, dur = 0}) {
      let media = '';
      if (blob) {
        const t = blob.type || '', ext = kind === 'photo' ? 'jpg' : /mp4|aac/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : 'webm';
        media = `${uid}/chat/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const r = await fetch('/api/media/' + media, {method: 'PUT', body: blob, headers: {'Content-Type': t || (kind === 'photo' ? 'image/jpeg' : 'audio/' + ext)}});
        if (!r.ok) throw Object.assign(new Error('upload'), {code: r.status === 507 ? 'storage_full' : r.status === 413 ? 'too_large' : 'upload'});
      }
      return call('POST', '/api/chat/' + id, {kind, body, media, dur});
    },
    async setPushPrefs(prefs) { me = (await call('PATCH', '/api/me', {settings: prefs})).me; },
    async pushPrefs() { return me.settings || {}; },

    // Account
    async signOut(wipe) { await call('POST', '/api/logout').catch(() => {}); await db.del('kv', 'cloud'); await db.del('kv', 'uploads'); if (wipe) await db.wipe(); },
    async changePassword(password) { await call('POST', '/api/password', {pw: await derive(me.email, password)}); },

    // Only for the creator: invitations and members
    isAdmin: async () => !!me.admin,
    async createInvite(name = '', checkin = null) { return (await call('POST', '/api/invites', {name, checkin})).code; },
    async invites() { return (await call('GET', '/api/invites')).map(i => ({code: i.code, name: i.name, used: !!i.used, usedName: i.used_name, expires: new Date(i.expires_at)})); },
    deleteInvite: code => call('DELETE', '/api/invites/' + code),
    members: () => call('GET', '/api/members'),
    pushTest: () => call('POST', '/api/push/test'),
    pushStatus: () => call('GET', '/api/push/status'),
    /** The creator picks a temporary password for a member who forgot theirs. */
    async resetMemberPassword(id, email) {
      const CH = 'abcdefghjkmnpqrstuvwxyz23456789', pw = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => CH[b % CH.length]).join('');
      await call('POST', `/api/members/${id}/password`, {pw: await derive(email, pw)}); return pw;
    }
  };
  return api;
}
