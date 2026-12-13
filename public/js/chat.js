/* Chat: private messages (text, photos, voice) between people who may see each other. */
import {$, esc, toast, openDlg, closeDlg, dlgTop} from './util.js';
import {social} from './social.js';
import {avatarHTML} from './avatar.js';
import {shrink} from './media.js';

let timer = 0, badgeTimer = 0, rec = null;
const cloud = () => social?.mode === 'cloud' && social.chatList;
const av = p => avatarHTML({avatar: social.chatUrl(p.avatar), shape: p.shape, name: p.name});
const hm = t => new Date(t).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'});
const dayLabel = t => { const d = new Date(t), n = new Date(), k = x => x.toDateString(); const y = new Date(n); y.setDate(n.getDate() - 1);
  return k(d) === k(n) ? 'Heute' : k(d) === k(y) ? 'Gestern' : d.toLocaleDateString('de-DE', {weekday: 'long', day: 'numeric', month: 'long'}); };
const stop = () => { clearInterval(timer); timer = 0; };
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Red number on the "Chat" tab: how many unread messages. */
export function chatBadge() {
  const run = async () => { if (document.hidden || !cloud()) return; try { const d = await social.chatList(); setBadge(d.unread); } catch (e) {} };
  const setBadge = n => { const b = $('#navChat'); if (!b) return; b.hidden = !n; b.textContent = n > 99 ? '99+' : n; };
  chatBadge.set = setBadge; clearInterval(badgeTimer); badgeTimer = setInterval(run, 60000); setTimeout(run, 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
}

export async function renderChat(root, otherId) {
  stop(); cancelRec();
  if (!cloud()) { root.innerHTML = '<div class="set"><h2>Plaudern</h2><p>Das Plaudern ist da, sobald MeinTag mit dem Server verbunden ist.</p></div>'; return; }
  if (otherId) return renderConv(root, otherId);
  const draw = async () => {
    let d; try { d = await social.chatList(); } catch (e) { root.innerHTML = '<div class="set"><h2>Plaudern</h2><p>Das Plaudern ist gerade nicht erreichbar.</p></div>'; return; }
    chatBadge.set?.(d.unread);
    const prev = m => !m ? 'Noch keine Nachricht' : m.expired ? 'Nicht mehr verfügbar' : (m.mine ? 'Sie: ' : '') + (m.kind === 'voice' ? '🎤 Sprachnachricht' : m.kind === 'photo' ? '📷 Foto' : esc(m.body));
    const people = d.people.filter(p => !p.blocked || p.last).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
    root.innerHTML = `<div class="set"><h2>Plaudern</h2>
      ${people.length ? '<p>Tippen Sie auf eine Person, um zu schreiben. Hier stehen alle, bei denen Sie und die andere Person sich gegenseitig auf JA gestellt haben.</p>' : '<p>Noch niemand zum Schreiben. Plaudern können Sie mit allen, die Sie auf JA gestellt haben und die Sie ebenfalls auf JA gestellt haben (siehe „Familie &amp; Freunde“).</p>'}
      <ul class="clist chl">${people.map(p => `<li><button type="button" class="chrow" data-open="${esc(p.id)}">${av(p)}<span class="ct"><b>${esc(p.name)}</b>${p.muted ? ' 🔕' : ''}${p.blocked ? ' 🚫' : ''}<span class="soft">${prev(p.last)}</span></span>${p.unread && !p.blocked ? `<span class="nbadge on">${p.unread}</span>` : ''}</button></li>`).join('')}</ul></div>`;
  };
  root.onclick = e => { const b = e.target.closest('[data-open]'); if (b) location.hash = '#chat/' + b.dataset.open; };
  await draw(); timer = setInterval(() => { if (!document.hidden && root.isConnected && location.hash === '#chat') draw(); }, 20000);
}

function cancelRec() { if (rec) { try { rec.stopped = true; rec.mr.state !== 'inactive' && rec.mr.stop(); rec.stream.getTracks().forEach(t => t.stop()); } catch (e) {} clearInterval(rec.t); rec = null; } }

async function renderConv(root, id) {
  let lastId = 0, info = null, people = [];
  try { people = (await social.chatList()).people; } catch (e) {}
  const who = people.find(p => p.id === id);
  if (!who) { root.innerHTML = '<div class="set"><button type="button" class="btn2" data-back>◀ Zurück</button><h2>Plaudern</h2><p>Mit dieser Person können Sie nicht schreiben. Das geht nur, wenn Sie sich gegenseitig auf JA gestellt haben.</p></div>'; root.onclick = e => { if (e.target.closest('[data-back]')) location.hash = '#chat'; }; return; }
  root.innerHTML = `<div class="conv"><div class="chead"><button type="button" class="btn2" data-back>◀ Zurück</button>${av(who)}<b>${esc(who.name)}</b><button type="button" class="btn2" data-menu aria-label="Mehr">⋯</button></div>
    <div class="msgs" id="msgs" aria-live="polite"></div><div id="cNote" class="soft cnote"></div>
    <div class="compose" id="cmp"></div></div>`;
  const box = $('#msgs', root);
  const nearEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 140 || window.innerHeight + scrollY >= document.body.scrollHeight - 160;
  const bottom = () => { const c = $('#cmp', root); (c || box).scrollIntoView({block: 'end'}); };
  let lastDay = '';
  const bubble = m => {
    let inner;
    if (m.expired) inner = '<i class="soft">Nicht mehr verfügbar (nach 30 Tagen gelöscht)</i>';
    else if (m.kind === 'voice') inner = `<audio controls preload="none" src="${esc(social.chatUrl(m.media))}"></audio><span class="soft">${mmss(m.dur)}</span>`;
    else if (m.kind === 'photo') inner = `<img class="cph" data-big="${esc(social.chatUrl(m.media))}" src="${esc(social.chatUrl(m.media))}" alt="Foto" loading="lazy">`;
    else inner = esc(m.body).replace(/\n/g, '<br>');
    const dl = dayLabel(m.at); const head = dl !== lastDay ? `<div class="cday">${esc(dl)}</div>` : ''; lastDay = dl;
    return `${head}<div class="m ${m.mine ? 'out' : 'in'}" data-id="${m.id}">${inner}<small>${hm(m.at)}${m.mine ? ` · <button type="button" class="lnk" data-del="${m.id}">löschen</button>` : ''}</small></div>`;
  };
  const note = () => { $('#cNote', root).textContent = info?.blocked ? `Sie haben ${who.name} blockiert. Nachrichten von dieser Person kommen nicht an.` : info?.blockedByOther ? 'Ihre Nachrichten werden von dieser Person derzeit nicht angenommen.' : info?.muted ? '🔕 Benachrichtigungen von dieser Person sind aus.' : ''; };
  const compose = () => { const c = $('#cmp', root); if (!c) return; const off = info?.blocked || info?.blockedByOther;
    c.innerHTML = off ? '' : `<textarea id="cTxt" rows="1" placeholder="Nachricht schreiben …" maxlength="1500"></textarea>
      <button type="button" class="ic" data-photo aria-label="Foto senden">📷</button><button type="button" class="ic" data-rec aria-label="Sprachnachricht aufnehmen">🎤</button><button type="button" class="ic go" data-send aria-label="Senden">➤</button>
      <input type="file" id="cFile" accept="image/*" hidden>`; };
  const load = async first => {
    let d; try { d = await social.chatMsgs(id, first ? 0 : lastId); } catch (e) { return; }
    info = d; note();
    if (first) { box.innerHTML = ''; lastDay = ''; compose(); }
    if (d.msgs.length) { const was = first || nearEnd(); box.insertAdjacentHTML('beforeend', d.msgs.filter(m => !box.querySelector(`[data-id="${m.id}"]`)).map(bubble).join('')); lastId = Math.max(lastId, ...d.msgs.map(m => m.id)); if (was) setTimeout(bottom, 50); chatBadge.refresh?.(); }
    else if (first) box.innerHTML = '<p class="soft" style="text-align:center">Noch keine Nachrichten. Schreiben Sie die erste!</p>';
    if (first || d.msgs.some(m => !m.mine)) social.chatList().then(x => chatBadge.set?.(x.unread)).catch(() => {});
  };
  const send = async payload => { try { await social.chatSend(id, payload); box.querySelector('p.soft')?.remove(); await load(lastId === 0); setTimeout(bottom, 80); return true; }
    catch (e) { toast(e.code === 'chat_blocked' ? 'Ihre Nachricht wurde nicht angenommen.' : e.code === 'too_fast' ? 'Bitte einen Moment warten.' : e.code === 'storage_full' ? 'Der Speicher von MeinTag ist voll.' : e.code === 'network' ? 'Keine Internetverbindung.' : 'Das hat nicht geklappt. Bitte noch einmal versuchen.'); return false; } };
  const stopRec = async (ok) => {
    if (!rec) return; const r = rec; rec = null; clearInterval(r.t);
    const done = new Promise(res => { r.mr.onstop = res; }); try { r.mr.state !== 'inactive' && r.mr.stop(); } catch (e) {} await done; r.stream.getTracks().forEach(t => t.stop());
    compose(); if (!ok || r.stopped) return;
    const blob = new Blob(r.chunks, {type: r.mime || r.mr.mimeType || 'audio/mp4'}); if (blob.size < 800) return toast('Die Aufnahme war zu kurz.');
    await send({kind: 'voice', blob, dur: Math.max(1, Math.round((Date.now() - r.t0) / 1000))});
  };
  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Dieses Gerät kann hier keine Sprachnachrichten aufnehmen.');
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); } catch (e) { return toast('Bitte erlauben Sie den Zugriff auf das Mikrofon.'); }
    const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    let mr; try { mr = new MediaRecorder(stream, mime ? {mimeType: mime, audioBitsPerSecond: 32000} : {audioBitsPerSecond: 32000}); } catch (e) { stream.getTracks().forEach(t => t.stop()); return toast('Aufnahme geht hier nicht.'); }
    rec = {mr, stream, chunks: [], mime, t0: Date.now(), stopped: false}; mr.ondataavailable = e => e.data.size && rec?.chunks.push(e.data); mr.start(1000);
    $('#cmp', root).innerHTML = `<div class="recbar"><div class="rt"><span class="dot"></span>Aufnahme läuft … <b id="rTm">0:00</b></div><div class="soft">Sprechen Sie jetzt. Höchstens 60 Sekunden.</div>
      <div class="rb"><button type="button" class="btn2 rd" data-recx>Wegwerfen</button><button type="button" class="btn2 ok2" data-recok>Senden</button></div></div>`; setTimeout(bottom, 50);
    rec.t = setInterval(() => { if (!rec) return; const s = Math.round((Date.now() - rec.t0) / 1000); const el = $('#rTm', root); if (el) el.textContent = mmss(s); if (s >= 60) stopRec(true); }, 500);
  };
  root.onclick = async e => { const b = e.target.closest('button,img[data-big]'); if (!b) return;
    if (b.matches('[data-back]')) { cancelRec(); location.hash = '#chat'; return; }
    if (b.dataset.big) return openDlg(`${dlgTop('Foto')}<img class="shot" src="${esc(b.dataset.big)}" alt="Foto">`).onclick = ev => { if (ev.target.closest('[data-close]')) closeDlg(); };
    if (b.dataset.del != null && b.hasAttribute('data-del')) { if (!confirm('Diese Nachricht löschen?')) return; try { await social.chatDelete(b.dataset.del); box.querySelector(`[data-id="${b.dataset.del}"]`)?.remove(); } catch (er) { toast('Das hat nicht geklappt.'); } return; }
    if (b.hasAttribute('data-send')) { const t = $('#cTxt', root); const v = t.value.trim(); if (!v) return t.focus(); t.value = ''; if (!(await send({kind: 'text', body: v}))) t.value = v; return; }
    if (b.hasAttribute('data-photo')) return $('#cFile', root).click();
    if (b.hasAttribute('data-rec')) return startRec();
    if (b.hasAttribute('data-recx')) return stopRec(false);
    if (b.hasAttribute('data-recok')) return stopRec(true);
    if (b.hasAttribute('data-menu')) { const dlg = openDlg(`${dlgTop(who.name)}<div class="foot col">
        <button type="button" class="btn2" data-mute>${info?.muted ? '🔔 Wieder Benachrichtigungen erhalten' : '🔕 Stumm schalten'}</button><p class="soft">Stumm: Nachrichten kommen an, aber es gibt keine Meldung.</p>
        <button type="button" class="btn2 ${info?.blocked ? 'ok2' : 'rd'}" data-block>${info?.blocked ? 'Blockierung aufheben' : '🚫 Blockieren'}</button><p class="soft">Blockiert: Von ${esc(who.name)} kommen keine Nachrichten mehr bei Ihnen an.</p></div>`);
      dlg.onclick = async ev => { const x = ev.target.closest('button'); if (!x) return; if (x.hasAttribute('data-close')) return closeDlg();
        const muted = x.hasAttribute('data-mute') ? !info.muted : !!info.muted, blocked = x.hasAttribute('data-block') ? !info.blocked : !!info.blocked;
        try { await social.chatPrefs(id, muted, blocked); closeDlg(); toast(x.hasAttribute('data-block') ? (blocked ? 'Blockiert' : 'Blockierung aufgehoben') : (muted ? 'Stumm geschaltet' : 'Meldungen wieder an')); await load(true); } catch (er) { toast('Das hat nicht geklappt.'); } }; } };
  root.onchange = async e => { if (e.target.id !== 'cFile' || !e.target.files[0]) return; const f = e.target.files[0]; e.target.value = '';
    try { toast('Foto wird gesendet …'); const blob = await shrink(f, 1280); await send({kind: 'photo', blob}); } catch (er) { toast('Das Foto ließ sich nicht senden.'); } };
  root.onkeydown = e => { if (e.target.id === 'cTxt' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('[data-send]', root)?.click(); } };
  await load(true);
  timer = setInterval(() => { if (!document.hidden && root.isConnected && location.hash.startsWith('#chat/') && !rec) load(false); }, 4000);
}
