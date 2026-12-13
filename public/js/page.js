/* "Heute": the page of a day, its tiles, reactions on it and the export as an image. */
import {$, esc, toast, todayK, shiftK, fmtLong, openDlg, closeDlg, dlgTop, saveFile, shareFile, canvasBlob} from './util.js';
import {ctxFor, tileHTML, T} from './tiles.js';
import * as db from './db.js';
import {S, getDay, saveDay} from './store.js';
import {editTile, addTile} from './editor.js';
import {social, reactBox} from './social.js';
import {filmPic} from './content.js';

let cur = todayK(), rec = null;
export const currentDay = () => cur;
export function setDay(k) { cur = k; }

export async function renderPage() {
  rec = await getDay(cur, true);
  if (!rec.look) rec.look = S.look;
  await db.preload(rec.slots);
  const c = ctxFor(cur, db.cachedUrl, {live:true});
  $('#app').dataset.look = rec.look || S.look;
  $('#dt').textContent = fmtLong(cur);
  $('#who').textContent = S.name ? `${S.name}s Tag` : 'Mein Tag';
  $('#bToday').disabled = cur === todayK();
  $('#bNext').disabled = cur >= shiftK(todayK(), 7);
  $('#grid').innerHTML = rec.slots.map((s, i) => tileHTML(s, i, c, true)).join('');
  const own = $('#ownRx');
  if (social) reactBox(social.myPageId(cur), own, {own:true});
}
const save = async () => { await saveDay(cur, rec); await renderPage(); };

export function initPage() {
  $('#grid').addEventListener('click', e => { const rm = e.target.closest('.rm'); if (rm) { e.stopPropagation(); return removeTile(+rm.dataset.rm); } if (e.target.closest('a,video')) return; const t = e.target.closest('.tile'); if (t) editTile(cur, rec, +t.dataset.i, save); });
  $('#grid').addEventListener('keydown', e => { if (e.target.closest('.rm')) return; if ((e.key==='Enter'||e.key===' ') && e.target.classList.contains('tile')) { e.preventDefault(); editTile(cur, rec, +e.target.dataset.i, save); } });
  $('#bAdd').addEventListener('click', () => addTile(rec, save));
  $('#bPrev').addEventListener('click', () => { cur = shiftK(cur, -1); renderPage(); });
  $('#bNext').addEventListener('click', () => { cur = shiftK(cur, 1); renderPage(); });
  $('#bToday').addEventListener('click', () => { cur = todayK(); renderPage(); });
  $('#bShare').addEventListener('click', exportImage);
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
