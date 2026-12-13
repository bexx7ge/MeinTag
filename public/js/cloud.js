/* Family connection over Supabase: account (e-mail and password, invitations), contacts by family code,
   page sync, reactions, video replies and Web Push. Loaded only when config.js holds the Supabase address. */
import {toast} from './util.js';
import * as db from './db.js';
import {fstate, bump} from './social.js';

const WEEK = 7 * 24 * 3600;
const fail = (error, fallback) => { if (error) throw Object.assign(new Error(error.message || fallback || 'Fehler'), {code: error.code}); };
const b64url = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };

export async function connect(cfg, getName, setName = () => {}) {
  const {createClient} = await import('../vendor/supabase.js');
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'meintag-auth'}});
  let session = (await sb.auth.getSession()).data.session;
  sb.auth.onAuthStateChange((_e, s) => { session = s; });
  const user = () => session?.user || null;

  // Sign-in and membership (see auth.js)
  const memberRow = async () => { const {data, error} = await sb.from('members').select('*').eq('id', user().id).maybeSingle(); fail(error); return data; };
  const isMember = async () => {
    if (!user()) return false;
    try { const m = await memberRow(); if (m) { await db.put('kv', 'member', user().id); return true; } await db.del('kv', 'member'); return false; }
    catch (e) { return (await db.get('kv', 'member')) === user().id; }   // offline: trust this device
  };
  const h = {
    user,
    async signIn(email, password) { const {data, error} = await sb.auth.signInWithPassword({email, password}); fail(error); session = data.session; },
    async signUp(email, password, name) {
      const {data, error} = await sb.auth.signUp({email, password, options: {data: {name}}}); fail(error);
      if (!data.session) throw Object.assign(new Error('Bitte zuerst die E-Mail bestätigen (Link in der E-Mail antippen), dann anmelden.'), {code: 'email_not_confirmed'});
      session = data.session;
    },
    async signOut() { await sb.auth.signOut(); session = null; },
    isMember,
    async readInvite(code) { const {data, error} = await sb.rpc('invite_info', {invite_code: code}); fail(error); return data; },
    async join(code, name) { const {error} = await sb.rpc('join_app', {invite_code: code, member_name: name || user()?.user_metadata?.name || ''}); fail(error); },
    async becomeAdmin(name) { const {error} = await sb.rpc('become_admin', {member_name: name}); fail(error); }
  };
  if (!(user() && await isMember())) { const {gate} = await import('./auth.js'); await gate(h); }
  const uid = user().id;

  // Profile: name from this device, or from the account on a new device
  let me = await memberRow().catch(() => null) || {code: '', name: '', admin: false, settings: {}};
  if (!getName() && me.name) setName(me.name);
  const saveProfile = async () => { const name = (getName() || '').slice(0, 30); if (name && name !== me.name) { await sb.from('members').update({name}).eq('id', uid); me.name = name; } };
  saveProfile().catch(() => {});

  // Media: uploaded once to the private "media" bucket, shown with signed links
  const up = (await db.get('kv', 'uploads')) || {};
  async function upload(id, folder = 'media') {
    if (up[id]) return up[id];
    const blob = await db.getMedia(id); if (!blob) return '';
    const ext = /video/.test(blob.type) ? (/mp4/.test(blob.type) ? 'mp4' : 'webm') : 'jpg';
    const path = `${uid}/${folder}/${id}.${ext}`;
    const {error} = await sb.storage.from('media').upload(path, blob, {contentType: blob.type || undefined, upsert: true});
    if (error && !/exists|Duplicate/i.test(error.message)) { if (/size|large/i.test(error.message)) toast('Das Video ist zu groß (höchstens 50 MB).'); throw error; }
    up[id] = path; await db.put('kv', 'uploads', up); return path;
  }
  const signed = new Map();
  async function sign(paths) {
    const need = [...new Set(paths.filter(p => p && !signed.has(p)))];
    if (need.length) { const {data} = await sb.storage.from('media').createSignedUrls(need, WEEK); (data || []).forEach(x => { if (x.signedUrl) signed.set(x.path, x.signedUrl); }); }
    return p => signed.get(p) || '';
  }
  const mediaIds = slots => { const ids = new Set(); const walk = v => { if (typeof v === 'string' && /^m[0-9a-z]{8,}$/.test(v)) ids.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(slots); return [...ids]; };

  /** Copies a saved day page to the family. */
  async function syncDay(day, rec) {
    try {
      const media = {}; for (const id of mediaIds(rec.slots)) { const p = await upload(id); if (p) media[id] = p; }
      const {error} = await sb.from('pages').upsert({id: `${uid}_${day}`, owner_id: uid, owner_name: getName() || '', day, look: rec.look || 'klassik',
        slots: JSON.parse(JSON.stringify(rec.slots)), media, updated_at: new Date().toISOString()});
      fail(error);
    } catch (e) { console.warn('sync', e); }
  }

  const local = (await db.get('kv', 'cloudStreak')) || {n: 0, last: ''};
  const pair = other => [uid, other].sort().join('_');
  async function contacts() { const {data, error} = await sb.from('contacts').select('other_id, name, rel').eq('owner_id', uid).order('created_at'); fail(error); return data.map(c => ({id: c.other_id, name: c.name, rel: c.rel})); }
  async function fed() { if (bump(local)) { await db.put('kv', 'cloudStreak', local); toast(`Ihre Flamme brennt: ${local.n} ${local.n === 1 ? 'Tag' : 'Tage'} in Folge!`); } }
  const errText = {code_unknown: 'Diesen Code gibt es nicht. Bitte noch einmal prüfen.', own_code: 'Das ist Ihr eigener Code.'};

  const api = {
    mode: 'cloud', uid, code: () => me.code, saveProfile, syncDay, contacts,
    email: () => user()?.email || '',
    myPageId: day => `${uid}_${day}`,
    canReact: pageId => !pageId.startsWith(uid + '_'),
    async addContact(code, rel = '') { const {data, error} = await sb.rpc('add_contact', {contact_code: code, relation: rel}); if (error) throw new Error(Object.entries(errText).find(([k]) => error.message.includes(k))?.[1] || 'Verbinden hat nicht geklappt.'); return data || 'Familie'; },
    async removeContact(id) { const {error} = await sb.rpc('remove_contact', {other: id}); fail(error); },
    async streak() {
      try { const {data} = await sb.from('members').select('streak_count, streak_last').eq('id', uid).single();
        if (data && (data.streak_last || '') >= (local.last || '')) return fstate({n: data.streak_count, last: data.streak_last}); } catch (e) {}
      return fstate(local);
    },
    async feed(day) {
      const list = await contacts(); if (!list.length) return [];
      const ids = list.map(c => c.id);
      const [{data: pages}, {data: flames}] = await Promise.all([
        sb.from('pages').select('owner_id, owner_name, look, slots, media').eq('day', day).in('owner_id', ids),
        sb.from('flames').select('pair, count, last_day').in('pair', ids.map(pair))]);
      const by = Object.fromEntries((pages || []).map(p => [p.owner_id, p]));
      const fl = Object.fromEntries((flames || []).map(f => [f.pair, f]));
      const url = await sign((pages || []).flatMap(p => Object.values(p.media || {})));
      return list.map(c => { const p = by[c.id], f = fl[pair(c.id)];
        const media = {}; for (const [k, v] of Object.entries(p?.media || {})) media[k] = url(v);
        return {pageId: `${c.id}_${day}`, ownerId: c.id, name: p?.owner_name || c.name, rel: c.rel, look: p?.look, day, slots: p?.slots || null, media,
          flame: f ? fstate({n: f.count, last: f.last_day}) : {n: 0, s: 'off'}}; });
    },
    async reactions(pageId) {
      const out = {emojis: {}, comments: [], videos: [], my: null};
      try {
        const [rx, cm, vd] = await Promise.all(['reactions', 'comments', 'videos'].map(t => sb.from(t).select('*').eq('page_id', pageId).order('at')));
        (rx.data || []).forEach(x => { (out.emojis[x.emoji] = out.emojis[x.emoji] || []).push(x.name || 'Jemand'); if (x.author === uid) out.my = x.emoji; });
        (cm.data || []).forEach(x => out.comments.push({name: x.name || 'Jemand', text: x.text, mine: x.author === uid}));
        const url = await sign((vd.data || []).flatMap(x => [x.path, x.thumb_path]));
        (vd.data || []).forEach(x => out.videos.push({name: x.name || 'Jemand', url: url(x.path), thumb: url(x.thumb_path), dur: Number(x.dur), mine: x.author === uid}));
      } catch (e) { console.warn('reactions', e); }
      return out;
    },
    async react(pageId, emoji) {
      const {data: cur} = await sb.from('reactions').select('emoji').eq('page_id', pageId).eq('author', uid).maybeSingle();
      if (cur?.emoji === emoji) { await sb.from('reactions').delete().eq('page_id', pageId).eq('author', uid); return; }
      if (cur) { const {error} = await sb.from('reactions').update({emoji}).eq('page_id', pageId).eq('author', uid); fail(error); }
      else { const {error} = await sb.from('reactions').insert({page_id: pageId, author: uid, emoji, name: getName() || ''}); fail(error); }
      await fed();
    },
    async comment(pageId, text) { const {error} = await sb.from('comments').insert({page_id: pageId, author: uid, name: getName() || '', text}); fail(error); await fed(); },
    async videoReply(pageId, v) {
      const vid = await db.putMedia(v.blob), th = v.thumb ? await db.putMedia(v.thumb) : null;
      const path = await upload(vid, 'replies'), thumb = th ? await upload(th, 'replies') : '';
      const {error} = await sb.from('videos').insert({page_id: pageId, author: uid, name: getName() || '', path, thumb_path: thumb, dur: Math.min(23, Math.round(v.dur || 0))}); fail(error); await fed();
    },
    /** Turns on Web Push for this browser (standard Push API, no Google account needed). */
    async enablePush(swReg) {
      if (!swReg || !('PushManager' in window)) throw new Error('Dieser Browser kann keine Benachrichtigungen. Auf dem iPhone: MeinTag erst zum Home-Bildschirm hinzufügen.');
      const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt.');
      const r = await fetch(`${cfg.supabaseUrl}/functions/v1/push`, {headers: {apikey: cfg.supabaseKey}}).then(x => x.json()).catch(() => ({}));
      if (!r.vapidPublicKey) throw new Error('Benachrichtigungen sind auf dem Server noch nicht eingerichtet.');
      let sub = await swReg.pushManager.getSubscription();
      if (sub && sub.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== r.vapidPublicKey) { await sub.unsubscribe(); sub = null; }
      sub = sub || await swReg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64url(r.vapidPublicKey)});
      const {error} = await sb.from('push_subscriptions').upsert({endpoint: sub.endpoint, user_id: uid, sub: sub.toJSON(), ua: navigator.userAgent.slice(0, 200)}); fail(error);
      return true;
    },
    async setPushPrefs(prefs) { me.settings = {...(me.settings || {}), ...prefs}; const {error} = await sb.from('members').update({settings: me.settings}).eq('id', uid); fail(error); },
    async pushPrefs() { return me.settings || {}; },

    // Account
    async signOut(wipe) { await sb.auth.signOut(); await db.del('kv', 'member'); await db.del('kv', 'uploads'); if (wipe) await db.wipe(); },
    async changePassword(password) { const {error} = await sb.auth.updateUser({password}); fail(error); },

    // Only for the creator: invitations and members
    isAdmin: async () => !!me.admin,
    async createInvite(name = '') { const {data, error} = await sb.rpc('create_invite', {for_name: name}); fail(error); return data; },
    async invites() { const {data, error} = await sb.from('app_invites').select('*').eq('by_id', uid).order('created_at', {ascending: false}); fail(error);
      return data.map(i => ({code: i.code, name: i.name, used: i.used, usedName: i.used_name, expires: new Date(i.expires_at)})); },
    async deleteInvite(code) { const {error} = await sb.from('app_invites').delete().eq('code', code); fail(error); },
    async members() { const {data, error} = await sb.rpc('member_list'); fail(error); return data; },
    async resetMemberPassword(id) { const {data, error} = await sb.functions.invoke('admin', {body: {action: 'reset_password', user_id: id}}); fail(error); if (!data?.password) throw new Error('Das hat nicht geklappt.'); return data.password; }
  };
  return api;
}
