/* Meme maker: own photo or a simple built-in picture, big white text with black outline on top and bottom. All in the browser. */
import {$, esc, toast, openDlg, dlgTop, canvasBlob} from './util.js';
import {shrink} from './media.js';

const BACKS = [['Himmel', g => { const a = g.createLinearGradient(0, 0, 0, 750); a.addColorStop(0, '#4aa3ff'); a.addColorStop(1, '#d8efff'); g.fillStyle = a; g.fillRect(0, 0, 1000, 750); g.fillStyle = '#fff'; [[200, 200, 90], [330, 190, 70], [700, 280, 100], [820, 270, 70]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); }],
  ['Abendrot', g => { const a = g.createLinearGradient(0, 0, 0, 750); a.addColorStop(0, '#2b1a5c'); a.addColorStop(.6, '#ff7a3d'); a.addColorStop(1, '#ffd36b'); g.fillStyle = a; g.fillRect(0, 0, 1000, 750); g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(500, 560, 110, 0, 7); g.fill(); g.fillStyle = '#1b1b1b'; g.fillRect(0, 620, 1000, 130); }],
  ['Wiese', g => { const a = g.createLinearGradient(0, 0, 0, 750); a.addColorStop(0, '#9bd6ff'); a.addColorStop(.55, '#e8f6ff'); a.addColorStop(.55, '#6cc04a'); a.addColorStop(1, '#2f8f2f'); g.fillStyle = a; g.fillRect(0, 0, 1000, 750); g.fillStyle = '#ffd400'; g.beginPath(); g.arc(850, 120, 70, 0, 7); g.fill(); }],
  ['Einfarbig', g => { g.fillStyle = '#7a1f2b'; g.fillRect(0, 0, 1000, 750); }]];

function wrap(g, text, maxW) { const words = text.split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; }
function drawText(g, text, W, H, top) { text = (text || '').trim().toUpperCase(); if (!text) return;
  let size = Math.round(W / 8), lines;
  for (; size > 24; size -= 4) { g.font = `900 ${size}px Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif`; lines = wrap(g, text, W * .92); if (lines.length <= 3 && lines.every(l => g.measureText(l).width <= W * .94)) break; }
  g.font = `900 ${size}px Impact, "Arial Black", "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round'; g.lineWidth = Math.max(4, size / 7); g.strokeStyle = '#000'; g.fillStyle = '#fff';
  const lh = size * 1.08, total = lines.length * lh, y0 = top ? W * .02 : H - total - W * .02;
  lines.forEach((l, i) => { g.strokeText(l, W / 2, y0 + i * lh); g.fillText(l, W / 2, y0 + i * lh); }); }

/** onDone(blob | null): null = cancelled. */
export function memeStudio(onDone) {
  let img = null, back = 0, t1 = '', t2 = '';
  const dlg = openDlg(`${dlgTop('Eigenes Meme gestalten', 'Bild wählen, oben und unten Text eintippen.')}
    <h3>1. Bild</h3><div class="up"><label>Eigenes Foto wählen<input type="file" accept="image/*" id="mmF"></label></div>
    <div class="ch" id="mmB">${BACKS.map(([n], i) => `<button type="button" data-b="${i}" class="${i === 0 ? 'sel' : ''}">${esc(n)}</button>`).join('')}</div>
    <h3><label for="mmT">2. Text oben</label></h3><input type="text" id="mmT" maxlength="60" placeholder="z. B. Wenn der Kuchen alle ist">
    <h3><label for="mmU">3. Text unten</label></h3><input type="text" id="mmU" maxlength="60" placeholder="z. B. und keiner war es">
    <canvas id="mmC" class="avc" width="1000" height="750" style="max-width:100%"></canvas>
    <div class="foot"><button type="button" class="btn2 gr" data-mmx>Abbrechen</button><button type="button" class="btn2" data-mmok>Meme übernehmen</button></div>`);
  const cv = $('#mmC'), g = cv.getContext('2d');
  const draw = () => { if (img) { const r = Math.min(1000 / img.width, 1000 / img.height); cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r); g.drawImage(img, 0, 0, cv.width, cv.height); }
    else { cv.width = 1000; cv.height = 750; BACKS[back][1](g); } drawText(g, t1, cv.width, cv.height, true); drawText(g, t2, cv.width, cv.height, false); };
  draw();
  dlg.oninput = e => { if (e.target.id === 'mmT') t1 = e.target.value; if (e.target.id === 'mmU') t2 = e.target.value; draw(); };
  dlg.onchange = async e => { if (e.target.id !== 'mmF' || !e.target.files[0]) return; try { img = await createImageBitmap(await shrink(e.target.files[0], 1000)); $('#mmB').querySelectorAll('button').forEach(b => b.classList.remove('sel')); draw(); } catch (err) { toast('Das Foto ließ sich nicht öffnen.'); } };
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.b != null) { back = +b.dataset.b; img = null; $('#mmB').querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === b)); draw(); }
    if (b.hasAttribute('data-mmx') || b.hasAttribute('data-close')) return onDone(null);
    if (b.hasAttribute('data-mmok')) { if (!t1.trim() && !t2.trim()) return toast('Bitte oben oder unten einen Text eintippen.'); onDone(await canvasBlob(cv, 'image/jpeg', .85)); } };
}
