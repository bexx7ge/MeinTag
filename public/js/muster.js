/* Muster: die Bausteine einer Seite in einer Form (Herz, Tanne, Sonne …) anordnen. Optional; Standard bleibt die normale Liste. */
import {$, esc, openDlg, closeDlg, dlgTop} from './util.js';
import {ico} from './content.js';
import {T} from './tiles.js';
import {SHAPES, SHAPE_CATS, shapeById} from './shapes.js';

/** Grid of small fields. Returns the markup and how many slots were placed (the rest stays a normal list). */
/** Which of the k fields of a shape get a tile (spread evenly, so the whole shape stays visible). */
export const spreadCells = (n, k) => { const s = new Set(); if (n >= k) { for (let i = 0; i < k; i++) s.add(i); return s; } for (let j = 0; j < n; j++) s.add(Math.floor((j + .5) * k / n)); return s; };
const hue = t => { let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export const tileColor = t => `hsl(${hue(t)} 55% 36%)`;
const SHORT = {foto:'Fotos', status:'Status', spruch:'Spruch', lied:'Lied', kochen:'Essen', meme:'Witz', wetter:'Wetter', video:'Video', ausflug:'Unterwegs', gruss:'Gruß', frueher:'Früher', damals:'Damals', nachricht:'News', gemacht:'Gemacht', raetsel:'Rätsel', garten:'Garten', termin:'Termin', wasser:'Trinken', lesen:'Lesen', tier:'Tier'};
export const shortName = (type, n) => SHORT[type] || n.split(/\s+/)[0].slice(0, 8);
export function shapeGrid(slots, shape, attr = 'data-i', head = null) {
  const valid = slots.map((s, i) => [s, i]).filter(([s]) => T[s.type]);
  const pos = spreadCells(Math.min(valid.length, shape.k), shape.k);
  let k = 0, vi = 0, html = '';
  for (const row of shape.m) for (let x = 0; x < shape.w; x++) {
    if (row[x] !== 'X') { html += '<span class="scell se"></span>'; continue; }
    const v = pos.has(k++) ? valid[vi++] : null;
    html += v ? `<button type="button" class="scell" ${attr}="${v[1]}" data-n="${esc(T[v[0].type].n)}" aria-label="${esc(T[v[0].type].n)}" style="--tc:${tileColor(v[0].type)}">${ico(T[v[0].type].i)}<em>${esc(shortName(v[0].type, T[v[0].type].n))}</em></button>` : '<span class="scell sf" aria-hidden="true">✦</span>';
  }
  const used = Math.min(shape.k, valid.length);
  return {html: `<div class="sgcard">${head ? `<div class="sghead"><b>${esc(head.title)}</b><span>${esc(head.date)}</span></div>` : ''}<div class="sgrid" style="grid-template-columns:repeat(${shape.w},minmax(0,1fr))" data-shape="${esc(shape.id)}">${html}</div></div>`, usedIdx: new Set(valid.slice(0, used).map(v => v[1]))};
}

const mini = s => `<svg class="shsvg" viewBox="0 0 ${s.w} ${s.h}" width="60" height="${Math.max(24, Math.round(60 * s.h / s.w))}" aria-hidden="true">${s.m.map((r, y) => [...r].map((c, x) => c === 'X' ? `<rect x="${x + .06}" y="${y + .06}" width=".88" height=".88" rx=".12" fill="#7a1620"/>` : '').join('')).join('')}</svg>`;

/** Dialog to choose a shape. onPick('') = normal list. */
export function openShapePicker(current, onPick) {
  let cat = '', q = '';
  const dlg = openDlg('');
  const draw = () => {
    const l = SHAPES.filter(s => (!cat || s.c === cat) && (!q || s.n.toLowerCase().includes(q)));
    dlg.innerHTML = `${dlgTop('Muster wählen', 'So ordnen sich Ihre Bausteine an.')}
      <button type="button" class="btn2 ${current ? 'gr' : 'ok2'} fullw" data-pick="">${current ? 'Normale Liste (Standard)' : '✓ Normale Liste (Standard)'}</button>
      <input type="search" class="shsearch" id="shq" placeholder="Form suchen …" value="${esc(q)}" aria-label="Form suchen">
      <div class="ch shcats"><button type="button" data-cat="" class="${cat ? '' : 'sel'}">Alle</button>${Object.entries(SHAPE_CATS).map(([k, v]) => `<button type="button" data-cat="${k}" class="${cat === k ? 'sel' : ''}">${v}</button>`).join('')}</div>
      <div class="shov">${l.map(s => `<button type="button" class="shth ${current === s.id ? 'sel' : ''}" data-pick="${s.id}">${mini(s)}<span>${esc(s.n)}</span></button>`).join('') || '<p>Keine Form gefunden.</p>'}</div>`;
    const i = $('#shq', dlg); if (i && q) { i.focus(); i.setSelectionRange(q.length, q.length); }
  };
  dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) return closeDlg();
    if (b.dataset.cat != null) { cat = b.dataset.cat; return draw(); }
    if (b.dataset.pick != null) { closeDlg(); onPick(b.dataset.pick); } };
  dlg.oninput = e => { if (e.target.id === 'shq') { q = e.target.value.trim().toLowerCase(); const pos = e.target.selectionStart; draw(); const n = $('#shq', dlg); n.focus(); n.setSelectionRange(pos, pos); } };
  draw();
}
export {shapeById, SHAPES};
