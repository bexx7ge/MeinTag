/* Family: pages of contacts, likes, smileys, comments, video replies and flames.
   `social` is either the demo (sample family, stored on this device) or the server connection (cloud.js). */
import {$, $$, esc, toast, todayK, shiftK, fmtLong, FLAME, openDlg, closeDlg, dlgTop} from './util.js';
import {ico} from './content.js';
import {avatarHTML} from './avatar.js';
import * as bgm from './bgm.js';
import {ctxFor, tileHTML, T} from './tiles.js';
import {shapeGrid, shapeById} from './muster.js';
import * as db from './db.js';
import {recordVideo} from './media.js';

export const EMOJI = ['❤️','😀','😂','😍','👏','🙏','😮','😢','🎉','🌸'];
export const QUICK = ['Wunderschön!','Lecker!','Liebe Grüße zurück!','Das Lied mag ich auch!','Hab dich lieb!','Gute Besserung!'];
export const MILES = [[3,'3 Tage'],[7,'1 Woche'],[30,'1 Monat'],[100,'100 Tage'],[365,'1 Jahr']];
export const VMAX = 10;

/** Heart state from {n, last}: ok (fed today), warn (fed yesterday, still glowing), off. */
export const fstate = o => { const t = todayK(); if (!o) return {n:0, s:'off'}; if (o.last===t) return {n:o.n, s:'ok'}; if (o.last===shiftK(t,-1)) return {n:o.n, s:'warn'}; return {n:0, s:'off'}; };
export const bump = o => { const t = todayK(); if (o.last===t) return false; o.n = o.last===shiftK(t,-1) ? o.n+1 : 1; o.last = t; return true; };

/* ---------- Demo family (works without any server) ---------- */
const FRIENDS = [
  {id:'erika', name:'Erika', rel:'Schwester', look:'blumen', types:['status','foto','kochen','spruch'], n:11, off:-1},
  {id:'lukas', name:'Lukas', rel:'Enkel', look:'achtziger', types:['meme','lied','status','wetter'], n:27, off:-1},
  {id:'sabine', name:'Sabine', rel:'Tochter', look:'maritim', types:['gruss','foto','raetsel','termin'], n:4, off:0},
  {id:'heinz', name:'Heinz', rel:'Nachbar', look:'industrial', types:['garten','wetter','lied','frueher'], n:6, off:-4}
];
export function demoSocial(getName) {
  let st = null;
  const load = async () => { if (st) return st; st = (await db.get('kv', 'demo')) || null;
    if (!st) { const t = todayK(); st = {me:{n:15, last:shiftK(t,-1)}, f:{}, r:{}};
      FRIENDS.forEach(f => { st.f[f.id] = {n:f.n, last:shiftK(t, f.off)}; }); }
    return st; };
  const keep = () => db.put('kv', 'demo', st);
  const rx = id => (st.r[id] = st.r[id] || {my:null, comments:[], videos:[]});
  const sample = (pageId) => { const [owner, day] = pageId.split('_'); const out = {likes:[], emojis:{}, comments:[], videos:[]};
    if (owner === 'me' && day === todayK()) { out.emojis['❤️'] = ['Erika','Lukas']; out.emojis['😍'] = ['Erika']; out.comments.push({name:'Sabine', text:'Lecker, da komme ich vorbei!'}); }
    if (owner === 'erika') out.comments.push({name:'Heinz', text:'Schöne Blumen!'});
    if (owner === 'sabine') { out.emojis['❤️'] = ['Lukas']; out.comments.push({name:'Lukas', text:'Bin dabei!'}); }
    return out; };
  const touch = async fid => { await load(); const a = bump(st.f[fid]), b = bump(st.me); await keep();
    if (b) toast(`Ihr Stern leuchtet: ${st.me.n} ${st.me.n===1?'Tag':'Tage'} in Folge!`); else if (a) toast(`Stern mit ${FRIENDS.find(f => f.id===fid).name}: ${st.f[fid].n}`); };
  return {
    mode:'demo',
    myPageId: day => `me_${day}`,
    async streak() { await load(); return fstate(st.me); },
    async feed(day) { await load();
      return FRIENDS.map((f, fi) => ({pageId:`${f.id}_${day}`, ownerId:f.id, name:f.name, rel:f.rel, look:f.look, day, media:{},
        slots: f.types.map(type => ({type, data:{}})), seedShift:(fi+1)*17, flame: fstate(st.f[f.id])})); },
    async reactions(pageId) { await load(); const base = sample(pageId), mine = rx(pageId), me = getName() || 'Sie';
      if (mine.my) (base.emojis[mine.my] = base.emojis[mine.my] || []).push(me);
      mine.comments.forEach(c => base.comments.push({name:me, text:c.text, mine:true}));
      for (const v of mine.videos) base.videos.push({name:me, url: await db.mediaUrl(v.vid), thumb: await db.mediaUrl(v.thumb), dur:v.dur, mine:true});
      base.my = mine.my; return base; },
    async react(pageId, emoji) { await load(); const r = rx(pageId); r.my = r.my === emoji ? null : emoji; await keep(); if (r.my) await touch(pageId.split('_')[0]); },
    async uncomment() {},
    async comment(pageId, text, tile, tname) { await load(); rx(pageId).comments.push({text, tile, at:Date.now()}); await keep(); await touch(pageId.split('_')[0]); },
    async videoReply(pageId, v) { await load(); rx(pageId).videos.push({vid: await db.putMedia(v.blob), thumb: v.thumb ? await db.putMedia(v.thumb) : null, dur:v.dur, at:Date.now()}); await keep(); await touch(pageId.split('_')[0]); },
    canReact: pageId => !pageId.startsWith('me_')
  };
}

export let social = null;
export const setSocial = s => { social = s; };

/* ---------- Reaction box (under a page) ---------- */
const tileName = (el, ti) => { const t = (el.closest('.fr') || document.getElementById('page'))?.querySelector(`.tile[data-ti="${ti}"] .th span, .tile[data-i="${ti}"] .th span, .scell[data-ti="${ti}"]`); return t ? (t.dataset.n || t.textContent).trim() : ''; };
export async function reactBox(pageId, el, {own = false} = {}) {
  const r = await social.reactions(pageId); const can = social.canReact(pageId);
  if (!can) { r.comments = r.comments.filter(c => !c.mine); r.videos = r.videos.filter(v => !v.mine); } // eigene Seite: nur Reaktionen anderer
  const counts = EMOJI.map(e => [e, (r.emojis[e]||[]).length]).filter(x => x[1]);
  el.innerHTML = `
    ${counts.length ? `<div class="r sum">${counts.map(([e,n]) => `<span class="pill" title="${esc((r.emojis[e]||[]).join(', '))}">${e} ${n}</span>`).join('')}<span class="soft">${esc(Object.values(r.emojis).flat().filter((x,i,a) => a.indexOf(x)===i).slice(0,4).join(', '))}</span></div>` : (own ? '<p class="soft">Noch keine Reaktionen auf diese Seite.</p>' : '')}
    ${can ? `<div class="r emo" role="group" aria-label="Reagieren">${EMOJI.map(e => `<button type="button" class="emob ${r.my===e?'on':''}" data-emo="${e}" aria-label="Mit ${e} reagieren">${e}</button>`).join('')}</div>` : ''}
    ${r.videos.length ? `<div class="vids">${r.videos.map((v,i) => `<button type="button" class="vrep" data-play="${i}"><span class="vth" style="${v.thumb?`background-image:url('${esc(v.thumb)}')`:''}"><span class="vbadge">▶ Video</span></span><span><b>${esc(v.name)}</b><br>${Math.round(v.dur||0)} Sekunden</span></button>`).join('')}</div>` : ''}
    ${r.comments.length ? `<ul class="cms">${r.comments.map(c => `<li><b>${esc(c.name)}:</b> ${c.tile != null && tileName(el, c.tile) ? `<i>Zu „${esc(tileName(el, c.tile))}“:</i> ` : ''}${esc(c.text)}${c.mine ? ' <span class="sent">✓ gesendet</span>' : ''}</li>`).join('')}</ul>` : ''}
    ${can ? `<div class="r">${QUICK.map(q => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="cm"><input type="text" aria-label="Kommentar schreiben" placeholder="Kommentar schreiben …" maxlength="300"><button type="submit">Senden</button></form>
    <button type="button" class="vbtn" data-vrec>${ico('film')} Mit Video antworten (bis ${VMAX} Sek.)</button>` : ''}`;
  el.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.emo) { await social.react(pageId, b.dataset.emo); toast(r.my === b.dataset.emo ? 'Zurückgenommen' : '✓ Gesendet: ' + b.dataset.emo); return reactBox(pageId, el, {own}); }
    if (b.dataset.q) { await social.comment(pageId, b.dataset.q); toast('✓ Gesendet: ' + b.dataset.q); return reactBox(pageId, el, {own}); }
    if (b.dataset.play != null) { const v = r.videos[+b.dataset.play]; openDlg(`${dlgTop('Video von ' + v.name)}<video class="full" src="${esc(v.url)}" controls autoplay playsinline></video>`); return; }
    if (b.hasAttribute('data-vrec')) { const v = await recordVideo(VMAX); if (v) { toast('Video wird gesendet …'); await social.videoReply(pageId, v); toast('Video-Antwort gesendet'); reactBox(pageId, el, {own}); } }
  };
  el.onsubmit = async e => { e.preventDefault(); const inp = $('input', e.target), x = inp.value.trim(); if (!x) return; await social.comment(pageId, x.slice(0,300)); toast('✓ Kommentar gesendet'); reactBox(pageId, el, {own}); };
}

/* ---------- Family view ---------- */
let famSel = '';
/* Red number on the tab: people who posted today and whose page I have not opened yet. */
export function famBadge() {
  const set = n => { const el = document.getElementById('navFam'); if (el) { el.textContent = n; el.hidden = !n; } };
  famBadge.set = (n, day) => { if (day === todayK()) set(n); };
  const run = async () => { try { if (social?.mode !== 'cloud') return set(0); const d = todayK(); const f = await social.feed(d); set(f.filter(p => p.slots && !localStorage.getItem(`mt_seen_${d}_${p.ownerId || p.name}`)).length); } catch (e) {} };
  famBadge.refresh = run; clearInterval(famBadge.t); famBadge.t = setInterval(run, 90000); setTimeout(run, 3500);
}
function feedTiles(p, day) {
  const c = ctxFor(day, id => p.media[id] || '', {live:true}), shp = shapeById(p.shape);
  const tile = (s, j) => tileHTML(s, j, c, false).replace('<div class="tile"', `<div class="tile" data-ti="${j}"`);
  if (!shp) return p.slots.map(tile).join('');
  const {html, usedIdx} = shapeGrid(p.slots, shp, 'data-ti', {title: p.name ? p.name + 's Tag' : 'Tag', date: fmtLong(day)});
  return `<div class="sgwrap">${html}<p class="soft sgcap">Tippen Sie auf ein Feld, um den Baustein groß zu sehen.</p></div>` + p.slots.map((s, j) => usedIdx.has(j) ? '' : tile(s, j)).join('');
}
function openCell(sec, pageId, ti, day, p) {
  const s = p.slots[ti]; if (!s) return; const c = ctxFor(day, id => p.media[id] || '', {live:true}), name = T[s.type]?.n || 'Baustein', can = social.canReact(pageId);
  const dlg = openDlg(`${dlgTop(name)}<section class="fr" data-look="${esc(p.look || 'klassik')}"><div class="grid">${tileHTML(s, ti, c, false)}</div></section>
    ${can ? `<div class="tem">${['❤️','😀','👍','🎉','🌸'].map(e => `<button type="button" data-t="${e}">${e}</button>`).join('')}</div><div class="tq">${['Lecker!','Wunderschön!','Hab dich lieb!'].map(q => `<button type="button" data-t="${q}">${q}</button>`).join('')}</div><form class="tf"><input type="text" aria-label="Eigener Kommentar" placeholder="Eigener Kommentar …" maxlength="300"><button type="submit">Senden</button></form>` : ''}`);
  const send = async txt => { try { await social.comment(pageId, txt, ti, name); } catch (e) { return toast('Das hat nicht geklappt.'); } closeDlg(); toast('✓ Gesendet: ' + txt); const rx = $('[data-rx]', sec); if (rx) reactBox(pageId, rx); };
  dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg(); if (b.dataset.t) send(b.dataset.t); };
  dlg.onsubmit = e => { e.preventDefault(); const x = $('input', dlg).value.trim(); if (x) send(x.slice(0, 300)); };
}
export async function renderFamily(root, day, pick) {
  if (pick !== undefined) famSel = pick || '';
  const me = await social.streak();
  const msg = me.s==='ok' ? 'Prima! Sie haben heute Ihren Stern verdient.' : me.s==='warn' ? 'Heute noch eine Seite liken, kommentieren oder mit Smiley versehen – sonst verblasst Ihr Stern.' : 'Reagieren Sie heute auf eine Seite, dann verdienen Sie sich Ihren Stern für heute.';
  let feed = await social.feed(day);
  const seen0 = p => !p.slots || localStorage.getItem(`mt_seen_${day}_${p.ownerId || p.name}`);
  feed = feed.map((p, i) => [p, i]).sort((a, b) => (seen0(a[0]) ? 1 : 0) - (seen0(b[0]) ? 1 : 0) || a[1] - b[1]).map(x => x[0]); // neue Beiträge zuerst
  const ids = feed.map((p, i) => p.ownerId || p.name);
  const markSeen = id => { if (!id) return; localStorage.setItem(seenK(id), '1'); const c = root.querySelector(`.fcard[data-oid="${CSS.escape(id)}"] .newt`); c?.remove(); famBadge.refresh?.(); };
  const seenK = id => `mt_seen_${day}_${id}`;
  const isNew = (p, id) => !!p.slots && !localStorage.getItem(seenK(id));
  const posts = feed.filter(p => p.slots);
  if (!famSel || !posts.some(p => (p.ownerId || p.name) === famSel)) famSel = posts[0] ? (posts[0].ownerId || posts[0].name) : '';
  const lower = `<div class="streak slim"><div class="bigf ${me.s==='off'?'flame off':''}">${FLAME}</div><div class="grow"><div class="num">${me.n} ${me.n===1?'Tag':'Tage'} <span class="mid">Sterne-Serie</span></div><div class="sm">${msg}</div></div></div>
    <details class="howstar"><summary>So bekommen Sie Ihren Stern</summary><p>Reagieren Sie heute auf eine Seite aus Ihrer Familie oder von Ihren Freunden, mit einem Herz, einem Smiley, einem Kommentar oder einer Video-Antwort. Das genügt für einen Stern am Tag. Reagieren Sie an mehreren Tagen hintereinander, wächst Ihre Sterne-Serie. Lassen Sie einen Tag aus, beginnt sie von vorn.</p><div class="ms">${MILES.map(([n,l]) => `<span class="${me.n>=n?'got':''}">${l}</span>`).join('')}</div></details>`;
  root.innerHTML = `<div class="days cmp"><button type="button" class="b" data-fd="-1">◀ Vortag</button><b class="dlabel">${esc(fmtLong(day))}</b><button type="button" class="b" data-fd="1" ${day>=todayK()?'disabled':''}>Folgetag ▶</button></div>
    ${feed.length ? (posts.length ? '' : `<div class="empty"><p class="big">${day === todayK() ? 'Heute hat noch niemand etwas gepostet.' : 'An diesem Tag gibt es keine Beiträge.'}</p></div>`) : `<div class="empty"><p class="big">Noch niemand in Ihrer Gruppe.</p><p>Sobald Sie jemanden einladen oder eingeladen werden, erscheint die Person hier und im Reiter <b>Familie &amp; Freunde</b>.</p></div>`}
    ${feed.map((p, i) => !p.slots ? '' : `<section class="fr fcard ${famSel === ids[i] ? 'open' : ''}" data-look="${esc(p.look||'klassik')}" data-i="${i}" data-oid="${esc(ids[i])}"><div class="hd fhd" role="button" tabindex="0" aria-expanded="${famSel === ids[i]}"><div class="in"><div class="nm">${avatarHTML(p, true)}<span class="fnm"><h2>${esc(p.name)}</h2><span class="fpv">${esc(p.slots.map(s => T[s.type]?.n).filter(Boolean).slice(0, 4).join(' · '))}</span></span></div><span class="dt">${isNew(p, ids[i]) ? '<b class="newt">neu</b> ' : ''}<span class="fcnt"></span>${p.flame?` <span class="flame ${p.flame.s==='off'?'off':''}" title="Herz">${FLAME}${p.flame.n}</span>`:''}<span class="farr">▾</span></span></div></div><div class="fbody">
      ${p.slots ? `<div class="grid">${feedTiles(p, day)}</div>` : `<p class="empty">${p.pastHidden ? `${esc(p.name)} zeigt ältere Tage nicht.` : `Von ${esc(p.name)} gibt es für diesen Tag hier noch nichts zu sehen.`}</p>`}
      ${p.slots && p.flame?.s==='warn' ? `<div class="warn">Der Stern mit ${esc(p.name)} verblasst heute, wenn Sie nicht reagieren.</div>` : ''}
      ${p.slots && p.bgm ? `<button type="button" class="btn2 gr bgmb" data-bgm="${+p.bgm}">♪ Musik der Seite abspielen</button>` : ''}
      ${p.slots ? `<div class="acts" data-rx="${esc(p.pageId)}"></div>` : ''}</div></section>`).join('')}
    ${lower}
    ${social.mode==='demo' ? '<p class="note">Beispielpersonen: So sieht es aus, sobald Ihre Familie verbunden ist (Reiter Familie &amp; Freunde).</p>' : ''}`;
  // seed shift so sample pages differ from each other
  feed.forEach((p, i) => { if (p.seedShift && p.slots) { const c = ctxFor(day, id => p.media[id] || '', {live:true}); c.seed += p.seedShift; $(`.fr[data-i="${i}"] .grid`, root).innerHTML = p.slots.map((s, j) => tileHTML(s, j, c, false).replace('<div class="tile"', `<div class="tile" data-ti="${j}"`)).join(''); } });
  $$('[data-rx]', root).forEach(el => { reactBox(el.dataset.rx, el); tileComments(el.closest('.fr'), el.dataset.rx); });
  const bl = () => $$('[data-bgm]', root).forEach(x => { x.textContent = bgm.playing() === +x.dataset.bgm ? '■ Musik stoppen' : '♪ Musik der Seite abspielen'; });
  root._off?.(); root._off = bgm.onBgm(bl); bl();
  markSeen(famSel);
  root.onclick = e => { const fh = e.target.closest('.fhd'); if (fh) { const card = fh.closest('.fcard'), was = card.classList.contains('open'); $$('.fcard.open', root).forEach(x => { x.classList.remove('open'); x.querySelector('.fhd').setAttribute('aria-expanded', 'false'); }); if (!was) { card.classList.add('open'); fh.setAttribute('aria-expanded', 'true'); famSel = card.dataset.oid; markSeen(famSel); card.scrollIntoView({block: 'start', behavior: 'smooth'}); } else famSel = ''; return; } const sc = e.target.closest('.fr .scell[data-ti]'); if (sc) { const sec = sc.closest('.fr'); openCell(sec, sec.querySelector('[data-rx]').dataset.rx, +sc.dataset.ti, day, feed[+sec.dataset.i]); return; } const tl = e.target.closest('.fr .tile[data-ti]'); if (tl && !e.target.closest('button,a,audio,video,input,textarea,select,.tcm')) { openTileSheet(tl, tl.closest('.fr').querySelector('[data-rx]').dataset.rx); return; } const m = e.target.closest('[data-bgm]'); if (m) { if (bgm.muted()) return toast('Die Musik ist stumm geschaltet (Einstellungen oder Reiter „Meine Seite“).'); bgm.toggle(+m.dataset.bgm); return; } const b = e.target.closest('[data-fd]'); if (b) renderFamily(root, shiftK(day, +b.dataset.fd)); };
}

/* ---------- Reaktionen auf einzelne Bausteine ---------- */
export async function tileComments(sec, pageId) {
  if (!sec) return; let r; try { r = await social.reactions(pageId); } catch (e) { return; }
  { const n = Object.values(r.emojis || {}).flat().length + r.comments.length + r.videos.length, fc = sec.querySelector('.fcnt'); if (fc) fc.textContent = n ? `💬 ${n}` : ''; }
  const by = {}; r.comments.filter(c => c.tile != null).forEach(c => (by[c.tile] = by[c.tile] || []).push(c));
  const can = social.canReact(pageId);
  $$('.tile[data-ti], .tile[data-i]', sec).forEach(t => { $('.tcm', t)?.remove(); $('.tbub', t)?.remove(); const l = by[t.dataset.ti ?? t.dataset.i] || [];
    if (l.length) t.insertAdjacentHTML('beforeend', `<div class="tcm">${l.map(c => `<div class="cm1"><b>${esc(c.name)}:</b> ${esc(c.text)}${c.mine ? ' <span class="sent">✓ gesendet</span>' : ''}</div>`).join('')}</div>`);
    if ((can && t.dataset.ti != null) || l.length) t.insertAdjacentHTML('afterbegin', `<span class="tbub ${l.length ? '' : 'n0'}" aria-hidden="true">💬${l.length ? ' ' + l.length : ''}</span>`); });
}
let tsTimer;
function openTileSheet(tile, pageId) {
  if (!social.canReact(pageId)) return;
  const ti = +tile.dataset.ti, name = $('.th span', tile)?.textContent || 'Baustein';
  $$('.tile.tsel').forEach(x => x.classList.remove('tsel')); tile.classList.add('tsel');
  let sh = $('#tsheet'); if (!sh) { sh = document.createElement('div'); sh.id = 'tsheet'; document.body.appendChild(sh); }
  sh.innerHTML = `<div class="tsh"><button type="button" class="tx" data-tx aria-label="Schließen">✕</button><h4>Zu „${esc(name)}“</h4>
    <div class="tem">${['❤️','😀','👍','🎉','🌸'].map(e => `<button type="button" data-t="${e}" aria-label="${e} senden">${e}</button>`).join('')}</div>
    <div class="tq">${['Lecker!','Wunderschön!','Hab dich lieb!'].map(q => `<button type="button" data-t="${q}">${q}</button>`).join('')}</div>
    <form class="tf"><input type="text" aria-label="Eigener Kommentar" placeholder="Eigener Kommentar …" maxlength="300"><button type="submit">Senden</button></form></div>`;
  sh.className = 'on';
  const close = () => { sh.className = ''; tile.classList.remove('tsel'); };
  const send = async txt => { const sec = tile.closest('.fr'); let id; try { id = await social.comment(pageId, txt, ti, name); } catch (e) { return toast('Das hat nicht geklappt.'); }
    close(); await tileComments(sec, pageId); { const rx = $('[data-rx]', sec); if (rx) reactBox(pageId, rx); }
    let u = $('#tundo'); if (!u) { u = document.createElement('div'); u.id = 'tundo'; document.body.appendChild(u); }
    u.innerHTML = `<span>✓ Gesendet: ${esc(txt)}</span><button type="button">Rückgängig</button>`; u.className = 'on'; clearTimeout(tsTimer); tsTimer = setTimeout(() => { u.className = ''; }, 5000);
    $('button', u).onclick = async () => { u.className = ''; if (id != null) { try { await social.uncomment(pageId, id); } catch (e) {} await tileComments(sec, pageId); { const rx = $('[data-rx]', sec); if (rx) reactBox(pageId, rx); } } }; };
  sh.onclick = e => { if (e.target.closest('[data-tx]')) return close(); const b = e.target.closest('[data-t]'); if (b) send(b.dataset.t); };
  sh.onsubmit = e => { e.preventDefault(); const i = $('input', sh), x = i.value.trim(); if (x) send(x.slice(0, 300)); };
}

/* ---------- Neue Reaktionen auf die eigene Seite (getrennt von "neuen Beiträgen") ---------- */
const rxTotal = r => Object.values(r.emojis || {}).flat().length + r.comments.filter(c => !c.mine).length + r.videos.filter(v => !v.mine).length;
const rxKey = day => `mt_rx_${day}`;
export function rxBadge() {
  const set = n => { const el = document.getElementById('navHeute'); if (el) { el.textContent = n; el.hidden = !n; } };
  const run = async () => { try { if (social?.mode !== 'cloud') return set(0); const d = todayK(), r = await social.reactions(social.myPageId(d)), t = rxTotal(r);
    if (document.querySelector('#vHeute.on')) { localStorage.setItem(rxKey(d), t); return set(0); }
    set(Math.max(0, t - Number(localStorage.getItem(rxKey(d)) || 0))); } catch (e) {} };
  rxBadge.refresh = run; clearInterval(rxBadge.t); rxBadge.t = setInterval(run, 90000); setTimeout(run, 4500);
}
/** Called when my own page is shown: remember what I have seen, and offer a jump to what is new. */
export async function rxOpen(day) {
  const bar = document.getElementById('rxBar'); if (!bar) return;
  if (day !== todayK() || social?.mode !== 'cloud') { bar.innerHTML = ''; return; }
  let r; try { r = await social.reactions(social.myPageId(day)); } catch (e) { return; }
  const t = rxTotal(r), n = Math.max(0, t - Number(localStorage.getItem(rxKey(day)) || 0));
  localStorage.setItem(rxKey(day), t); rxBadge.refresh?.();
  if (!n) { if (!bar.dataset.keep) bar.innerHTML = ''; return; }
  bar.dataset.keep = '1';
  bar.innerHTML = `<button type="button" class="rxb" data-rxgo>💬 ${n} ${n === 1 ? 'neue Reaktion' : 'neue Reaktionen'} – hier ansehen</button>`;
  bar.onclick = () => rxJump(r.comments.filter(c => !c.mine && c.tile != null).map(c => c.tile).pop());
}
export function rxJump(ti) {
  const t = ti != null ? document.querySelector(`#page .tile[data-i="${ti}"]`) : null, el = t || document.getElementById('ownRx');
  if (!el) return; el.scrollIntoView({block: 'center', behavior: 'smooth'});
  el.classList.add('thl'); setTimeout(() => el.classList.remove('thl'), 3500);
}
