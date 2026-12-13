/* "Heute": the page of a day, its tiles, reactions on it and the export as an image. */
import {dayState, $, esc, toast, todayK, shiftK, fmtLong, openDlg, closeDlg, dlgTop, saveFile, shareFile, canvasBlob} from './util.js';
import {ctxFor, tileHTML, T} from './tiles.js';
import * as db from './db.js';
import {S, getDay, saveDay} from './store.js';
import {editTile, addTile} from './editor.js';
import {social, reactBox} from './social.js';
import {filmPic} from './content.js';
import {avatarHTML} from './avatar.js';
import * as bgm from './bgm.js';

let cur = todayK(), rec = null, recDay = null, noClickUntil = 0;
export const currentDay = () => cur;
export function setDay(k) { cur = k; }

export async function renderPage(keep) {
  if (!(keep && rec && recDay === cur)) { rec = await getDay(cur, true); recDay = cur; }
  if (!rec.look) rec.look = S.look;
  await db.preload(rec.slots);
  const c = ctxFor(cur, db.cachedUrl, {live:true});
  $('#app').dataset.look = rec.look || S.look;
  $('#dt').textContent = fmtLong(cur);
  $('#who').textContent = S.name ? `${S.name}s Tag` : 'Mein Tag';
  { const a = social?.avatar?.(); $('#hAv').innerHTML = a ? `<button type="button" class="avbtn" data-goavatar aria-label="Profilbild ${a.url ? 'ändern' : 'hinzufügen'}">${avatarHTML({...a, name: S.name}, true)}${a.url ? '' : '<small>Profilbild</small>'}</button>` : ''; }
  $('#bToday').disabled = cur === todayK();
  $('#bNext').disabled = cur >= shiftK(todayK(), 7);
  const lk = dayState(cur).locked;
  document.querySelectorAll('.tipbar, #bAdd').forEach(el => el.hidden = lk);
  $('#grid').innerHTML = rec.slots.map((s, i) => tileHTML(s, i, c, !lk)).join('');
  const own = $('#ownRx');
  if (social) reactBox(social.myPageId(cur), own, {own:true});
  renderPubBar();
  renderBgm();
}
/** Background music of the page: choose, play and mute. Never starts by itself. */
let lastBgmDay = null;
function renderBgm() {
  const bar = $('#bgmBar'); if (!bar) return;
  if (lastBgmDay !== cur) { bgm.stop(); lastBgmDay = cur; }
  const lk = dayState(cur).locked, v = +rec.bgm || 0, now = bgm.playing(), mu = bgm.muted();
  bar.innerHTML = `<label for="bgmSel">🎵 Hintergrundmusik</label>
    <select id="bgmSel" ${lk ? 'disabled' : ''}><option value="0">Keine Musik</option>${bgm.MEL_GROUPS.map(([g, ids]) => `<optgroup label="${esc(g)}">${ids.map(i => `<option value="${i}" ${i === v ? 'selected' : ''}>${esc(bgm.MEL[i][0])}</option>`).join('')}</optgroup>`).join('')}</select>
    <div class="up">${v ? `<button type="button" class="btn2" data-bplay>${now === v ? '■ Stopp' : '▶ Abspielen'}</button>` : ''}<button type="button" class="btn2 gr" data-bmute aria-pressed="${mu}">${mu ? '🔇 Musik ist aus' : '🔊 Stumm schalten'}</button></div>`;
}
bgm.onBgm(() => { if ($('#bgmBar')) renderBgm(); });

/** Family only sees a page after "veröffentlichen"; afterwards changes are passed on automatically. */
function renderPubBar() {
  const bar = $('#pubBar'); if (!bar) return;
  const ds = dayState(cur);
  if (ds.locked) { bar.innerHTML = '<div class="pub done"><p class="ok">🔒 Dieser Tag ist abgeschlossen. Er bleibt so, wie er ist, und kann nicht mehr geändert werden.</p></div>'; return; }
  const grace = ds.grace ? '<p class="soft">Dieser Tag kann noch bis heute 10 Uhr geändert werden. Danach bleibt er so, wie er ist.</p>' : '';
  if (social?.mode !== 'cloud' || cur > todayK()) { bar.innerHTML = grace; return; }
  bar.innerHTML = rec.published
    ? `<div class="pub done"><p class="ok">✓ Für Familie und Freunde sichtbar. Änderungen werden übernommen.</p></div>`
    : `<div class="pub"><p><b>Noch ein Entwurf.</b> Familie und Freunde sehen ihn erst nach dem Veröffentlichen.</p><button type="button" class="btn2 big" data-pub>Jetzt veröffentlichen</button></div>`;
  bar.insertAdjacentHTML('beforeend', grace);
}
async function publish(btn) {
  if (dayState(cur).locked) { toast('Dieser Tag ist abgeschlossen.'); return renderPage(); }
  btn.disabled = true; btn.textContent = 'Wird veröffentlicht … bitte warten';
  const ok = await social.syncDay(cur, rec);
  if (!ok) { btn.disabled = false; btn.textContent = 'Jetzt veröffentlichen'; return toast('Das hat nicht geklappt. Bitte Internet prüfen und noch einmal versuchen.'); }
  rec.published = true; await db.put('days', cur, rec); renderPubBar();
  toast('Veröffentlicht – Familie und Freunde bekommen eine Nachricht');
}
const save = async () => { if (dayState(cur).locked) { toast('Dieser Tag ist abgeschlossen.'); return renderPage(); } await saveDay(cur, rec); await renderPage(true); };

export function initPage() {
  $('#grid').addEventListener('click', e => { if (Date.now() < noClickUntil) { e.preventDefault(); e.stopPropagation(); return; } const rm = e.target.closest('.rm'); if (rm) { e.stopPropagation(); return removeTile(+rm.dataset.rm); } if (e.target.closest('a,video')) return; const t = e.target.closest('.tile'); if (t && t.dataset.i != null) editTile(cur, rec, +t.dataset.i, save); });
  $('#grid').addEventListener('keydown', e => { if (e.target.closest('.rm')) return; if ((e.key==='Enter'||e.key===' ') && e.target.classList.contains('tile')) { e.preventDefault(); editTile(cur, rec, +e.target.dataset.i, save); } });
  $('#hAv').addEventListener('click', e => { if (!e.target.closest('[data-goavatar]')) return; document.querySelector('.nav [data-go="einstellungen"]')?.click(); setTimeout(() => document.getElementById('avSet')?.scrollIntoView({behavior:'smooth', block:'start'}), 600); });
  $('#bgmBar').addEventListener('change', async e => { if (e.target.id !== 'bgmSel') return; rec.bgm = +e.target.value || 0; await save(); if (rec.bgm) { if (bgm.muted()) toast('Die Musik ist stumm geschaltet. Unter „Musik ist aus“ wieder einschalten.'); else bgm.play(rec.bgm); } else bgm.stop(); });
  $('#bgmBar').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-bplay')) { if (bgm.muted()) { await bgm.setMuted(false); } bgm.toggle(+rec.bgm); }
    if (b.hasAttribute('data-bmute')) { await bgm.setMuted(!bgm.muted()); toast(bgm.muted() ? 'Musik ist stumm' : 'Musik ist wieder an'); } });
  $('#bAdd').addEventListener('click', () => addTile(rec, save));
  $('#pubBar').addEventListener('click', e => { const b = e.target.closest('[data-pub]'); if (b) publish(b); });
  enableDrag($('#grid'));
  $('#bPrev').addEventListener('click', () => { cur = shiftK(cur, -1); renderPage(); });
  $('#bNext').addEventListener('click', () => { cur = shiftK(cur, 1); renderPage(); });
  $('#bToday').addEventListener('click', () => { cur = todayK(); renderPage(); });
  $('#bShare').addEventListener('click', exportImage);
}
/** Long press on a tile, then drag it to another place (touch and mouse). */
function enableDrag(grid) {
  let st = null, raf = 0;
  const target = () => { const r = st.el.getBoundingClientRect();
    return [...grid.children].find(t => { if (t === st.el) return false; const b = t.getBoundingClientRect(); return st.x >= b.left && st.x <= b.right && st.y >= b.top && st.y <= b.bottom; }) || null; };
  const paint = () => { if (!st?.active) return;
    st.el.style.transform = `translate(${st.x - st.x0}px, ${st.y - st.y0 + (window.scrollY - st.sy0)}px)`;
    const t = target(); if (t !== st.over) { st.over?.classList.remove('drop'); st.over = t; t?.classList.add('drop'); } };
  const loop = () => { if (!st?.active) return; const h = innerHeight;
    if (st.y < 100) scrollBy(0, -16); else if (st.y > h - 170) scrollBy(0, 16);
    paint(); raf = requestAnimationFrame(loop); };
  const end = async cancel => { if (!st) return; clearTimeout(st.timer); cancelAnimationFrame(raf);
    const s = st; st = null; if (!s.active) return;
    s.el.classList.remove('drag'); s.el.style.transform = ''; s.over?.classList.remove('drop'); document.body.classList.remove('dragging');
    noClickUntil = Date.now() + 500;
    const to = s.over ? +s.over.dataset.i : -1;
    if (!cancel && to >= 0 && to !== s.i) { rec.slots.splice(to, 0, rec.slots.splice(s.i, 1)[0]); await save(); toast('Kachel verschoben'); } };
  grid.addEventListener('pointerdown', e => {
    if (e.button > 0 || st) return; const t = e.target.closest('.tile'); if (!t || t.dataset.i == null || e.target.closest('a,button,video,input,.tools')) return;
    st = {el: t, i: +t.dataset.i, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, sy0: window.scrollY, active: false, over: null};
    st.timer = setTimeout(() => { if (!st) return; st.active = true; st.sy0 = window.scrollY; t.classList.add('drag'); document.body.classList.add('dragging'); navigator.vibrate?.(30); loop(); }, 500);
  });
  addEventListener('pointermove', e => { if (!st) return; st.x = e.clientX; st.y = e.clientY;
    if (!st.active && Math.hypot(st.x - st.x0, st.y - st.y0) > 10) { clearTimeout(st.timer); st = null; } });
  addEventListener('pointerup', () => end(false)); addEventListener('pointercancel', () => end(true));
  addEventListener('touchmove', e => { if (st?.active) e.preventDefault(); }, {passive: false});
  grid.addEventListener('contextmenu', e => { if (e.target.closest('.tile')) e.preventDefault(); });
}

/** Takes a tile off today's page after a short question. It can be added again with "+ Weitere Kachel". */
function removeTile(i) {
  const slot = rec.slots[i]; if (!slot) return; const name = T[slot.type]?.n || 'Kachel';
  const dlg = openDlg(`${dlgTop(`„${name}“ entfernen?`)}<p>Die Kachel verschwindet von dieser Seite und auch von den nächsten neuen Seiten. Was Sie darin eingetragen haben, geht verloren.</p><p>Sie können sie jederzeit mit „+ Weitere Kachel hinzufügen“ wieder holen.</p>
    <div class="foot"><button type="button" class="btn2 gr" data-close>Nein, behalten</button><button type="button" class="btn2 rd" data-yes>Ja, entfernen</button></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    if (b.hasAttribute('data-yes')) { rec.slots.splice(i, 1); closeDlg(); await save(); toast(`„${name}“ entfernt – wieder holen mit „+ Weitere Kachel“`); } };
}
export async function setLook(look) { S.look = look; if (rec) { rec.look = look; await saveDay(cur, rec); } await renderPage(); }

/* ---------- Page as image (for the WhatsApp status) ---------- */
export async function pageCanvas(day, record, look) {
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;';
  const wrap = document.createElement('div'); wrap.className = 'app'; wrap.dataset.look = look; wrap.style.minHeight = '0';
  await db.preload(record.slots);
  const c = ctxFor(day, db.cachedUrl, {live:false});
  wrap.innerHTML = `<div class="page ex"><div class="hd"><div class="in"><h1>${esc(S.name ? S.name + 's Tag' : 'Mein Tag')}</h1><span class="dt">${esc(fmtLong(day))}</span></div></div><div class="grid">${record.slots.map((s, i) => tileHTML(s, i, c, false)).join('')}</div></div>`;
  host.appendChild(wrap); document.body.appendChild(host);
  try { await document.fonts?.ready; const el = wrap.firstElementChild;
    return await window.html2canvas(el, {scale:1.2, backgroundColor:getComputedStyle(wrap).backgroundColor, logging:false, useCORS:true}); }
  finally { host.remove(); }
}
async function exportImage() {
  const dlg = openDlg(`${dlgTop('Seite als Bild')}<p class="busy">Bild wird erstellt …</p>`);
  try {
    const cv = await pageCanvas(cur, rec, rec.look || S.look); const blob = await canvasBlob(cv); const url = URL.createObjectURL(blob);
    const name = `meintag-${cur}.jpg`;
    dlg.innerHTML = `${dlgTop('Ihre Tagesseite als Bild')}<img class="shot" src="${url}" alt="Vorschau der Tagesseite">
      <div class="foot"><button type="button" class="btn2" data-share>Teilen (z. B. WhatsApp-Status)</button><button type="button" class="btn2 gr" data-save>Bild speichern</button></div>
      <h3>So kommt das Bild in den WhatsApp-Status</h3>
      <ol class="steps"><li>„Teilen“ tippen und WhatsApp wählen, dann „Mein Status“. Oder: Bild speichern.</li><li>In WhatsApp unten auf „Status“ und das Kamera-Symbol tippen, Bild auswählen.</li><li>Auf „Senden“ tippen – fertig!</li></ol>`;
    dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
      if (b.hasAttribute('data-share')) { if (!(await shareFile(blob, name, 'Mein Tag'))) { toast('Teilen geht hier nicht – das Bild wird gespeichert.'); saveFile(blob, name); } }
      if (b.hasAttribute('data-save')) saveFile(blob, name); };
  } catch (err) { console.error(err); dlg.querySelector('.busy').textContent = 'Das Bild konnte nicht erstellt werden. Bitte erneut versuchen.'; }
}
