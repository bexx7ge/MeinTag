/* Muster: die Bausteine einer Seite in einer Form (Herz, Tanne, Sonne …) anordnen. Optional; Standard bleibt die normale Liste. */
import {$, esc, openDlg, closeDlg, dlgTop} from './util.js';
import {ico} from './content.js';
import {T} from './tiles.js';
import {SHAPES, SHAPE_CATS, shapeById} from './shapes.js';
import {layoutFill, fitFont, labelOf} from './fill.js';

/** Grid of small fields. Returns the markup and how many slots were placed (the rest stays a normal list). */
/** Which of the k fields of a shape get a tile (spread evenly, so the whole shape stays visible). */
export const spreadCells = (n, k) => { const s = new Set(); if (n >= k) { for (let i = 0; i < k; i++) s.add(i); return s; } for (let j = 0; j < n; j++) s.add(Math.floor((j + .5) * k / n)); return s; };
const hue = t => { let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export const tileColor = t => `hsl(${hue(t)} 55% 36%)`;
const SHORT = {foto:'Fotos', status:'Status', spruch:'Spruch', lied:'Lied', kochen:'Essen', meme:'Witz', wetter:'Wetter', video:'Video', ausflug:'Unterwegs', gruss:'Gruß', frueher:'Früher', damals:'Damals', nachricht:'News', gemacht:'Gemacht', raetsel:'Rätsel', garten:'Garten', termin:'Termin', wasser:'Trinken', lesen:'Lesen', tier:'Tier'};
export const shortName = (type, n) => SHORT[type] || n.split(/\s+/)[0].slice(0, 8);
let uid = 0;
export const tileLabel = type => T[type].n;
/** Bausteine füllen die Form lückenlos (kein Leerraum). Gibt SVG zurück; jedes Feld ist ein <g class="scell" attr="Index">. */
export function shapeGrid(slots, shape, attr = 'data-i', head = null) {
  const valid = slots.map((s, i) => [s, i]).filter(([s]) => T[s.type]);
  const L = layoutFill(shape, valid.length), id = 'cl' + (++uid);
  const gf = Math.min(5, ...L.cells.map((c, i) => fitFont(c, tileLabel(valid[i][0].type), L.inside)));
  let g = '';
  L.cells.forEach((c, i) => {
    const [sl, idx] = valid[i], nm = tileLabel(sl.type), {lines, ic} = labelOf(c, nm, gf, L.inside), lh = gf * 1.2, tot = lines.length * lh + ic, y0 = c.y - tot / 2;
    g += `<g class="scell" ${attr}="${idx}" data-n="${esc(T[sl.type].n)}" role="button" tabindex="0" aria-label="${esc(T[sl.type].n)}" style="--tc:${tileColor(sl.type)}"><g clip-path="url(#${id})"><polygon points="${c.pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="${tileColor(sl.type)}" class="sfp"/></g>`
      + (ic ? ico(T[sl.type].i).replace('<svg ', `<svg x="${(c.x - ic / 2).toFixed(1)}" y="${y0.toFixed(1)}" width="${ic.toFixed(1)}" height="${ic.toFixed(1)}" style="color:#fff" `) : '')
      + lines.map((l, k) => `<text x="${c.x.toFixed(1)}" y="${(y0 + ic + gf * .88 + k * lh).toFixed(1)}" font-size="${gf.toFixed(2)}" text-anchor="middle" fill="#fff" font-weight="700">${esc(l)}</text>`).join('') + '</g>';
  });
  const svg = `<svg class="sgsvg" viewBox="0 0 ${L.W.toFixed(1)} ${L.H.toFixed(1)}" data-shape="${esc(shape.id)}"><defs><clipPath id="${id}"><path transform="scale(${L.cs})" d="${L.clip}"/></clipPath></defs>${g}</svg>`;
  return {html: `<div class="sgcard">${head ? `<div class="sghead"><b>${esc(head.title)}</b><span>${esc(head.date)}</span></div>` : ''}${svg}</div>`, usedIdx: new Set(valid.map(v => v[1]))};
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
