/* Profile picture: a rectangle (landscape or portrait), picked and cropped on the phone, shown next to names. */
import {$, esc, toast, openDlg, closeDlg, dlgTop, canvasBlob} from './util.js';

/** Markup of a picture, or a letter box when the person has none. a = {url, shape, name}. */
export const avatarHTML = (a, big = false) => {
  const url = a.url || a.avatar, cls = `av ${a.shape === 'h' ? 'port' : 'land'}${big ? ' big' : ''}`;
  return url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">`
    : `<span class="${cls} ph" aria-hidden="true">${esc((a.name || '?').trim().charAt(0).toUpperCase())}</span>`;
};

const SIZE = {q: [480, 360], h: [360, 480]};

/** Dialog: choose a photo, pick landscape or portrait, move and zoom it, save. onSave(blob, shape). */
export function pickAvatar(onSave) {
  const dlg = openDlg(`${dlgTop('Profilbild wählen', 'Ein Foto aussuchen, Form wählen und passend schieben.')}
    <div class="up"><label>Foto wählen<input type="file" accept="image/*" id="avF"></label></div><div id="avBox"></div>`);
  let img = null, shape = 'q', zoom = 1, ox = 0, oy = 0, cv = null;
  const draw = () => { if (!cv || !img) return; const [cw, ch] = cv.width ? [cv.width, cv.height] : SIZE[shape];
    const base = Math.max(cw / img.width, ch / img.height), s = base * zoom, w = img.width * s, h = img.height * s;
    ox = Math.max(-(w - cw) / 2, Math.min((w - cw) / 2, ox)); oy = Math.max(-(h - ch) / 2, Math.min((h - ch) / 2, oy));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch); g.drawImage(img, (cw - w) / 2 + ox, (ch - h) / 2 + oy, w, h); };
  const show = () => { const [cw, ch] = SIZE[shape];
    $('#avBox').innerHTML = `<h3>Form</h3><div class="ch" data-shape><button type="button" data-s="q" class="${shape==='q'?'sel':''}">Querformat</button><button type="button" data-s="h" class="${shape==='h'?'sel':''}">Hochformat</button></div>
      <h3>Bild verschieben (mit dem Finger ziehen)</h3><canvas id="avC" width="${cw}" height="${ch}" class="avc ${shape==='h'?'port':''}"></canvas>
      <h3><label for="avZ">Größe</label></h3><input type="range" id="avZ" min="1" max="3" step="0.02" value="${zoom}">
      <div class="foot"><button type="button" class="btn2 gr" data-close>Abbrechen</button><button type="button" class="btn2" id="avOk">Speichern</button></div>`;
    cv = $('#avC'); draw();
    let drag = null;
    cv.onpointerdown = e => { drag = {x: e.clientX, y: e.clientY, ox, oy}; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!drag) return; const k = cv.width / cv.getBoundingClientRect().width; ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k; draw(); };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; };
    $('#avZ').oninput = e => { zoom = +e.target.value; draw(); };
    $('#avOk').onclick = async () => { const blob = await canvasBlob(cv, 'image/jpeg', .88); closeDlg();
      try { await onSave(blob, shape); toast('Profilbild gespeichert'); } catch (err) { toast('Das Speichern hat nicht geklappt. Bitte noch einmal versuchen.'); } };
    dlg.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { shape = b.dataset.s; ox = oy = 0; show(); });
  };
  $('#avF').onchange = async e => { const f = e.target.files[0]; if (!f) return;
    try { img = await createImageBitmap(f); } catch (err) { return toast('Die Datei ließ sich nicht öffnen.'); }
    zoom = 1; ox = oy = 0; show(); };
}
