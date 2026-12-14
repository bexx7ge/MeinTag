/* "Heute": the page of a day, its tiles, reactions on it and the export as an image. */
import {drawTree} from './sheet.js';
import {dayState, $, esc, toast, todayK, shiftK, fmtLong, openDlg, closeDlg, dlgTop, saveFile, shareFile, canvasBlob} from './util.js';
import {ctxFor, tileHTML, T, previewOf} from './tiles.js';
import * as db from './db.js';
import {S, getDay, saveDay} from './store.js';
import {editTile, addTile} from './editor.js';
import {shapeGrid, openShapePicker, shapeById, tileColor, tileLabel} from './muster.js';
import {layoutFill, fitFont, labelOf} from './fill.js';
import {social, reactBox, tileComments, rxOpen} from './social.js';
import {filmPic, ico} from './content.js';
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
  const shp = shapeById(rec.shape);
  if (shp) { const {html, usedIdx} = shapeGrid(rec.slots, shp, 'data-i', {title: S.name ? S.name + 's Tag' : 'Mein Tag', date: fmtLong(cur)}); $('#grid').innerHTML = `<div class="sgwrap">${html}<p class="soft sgcap">Tippen Sie auf ein Feld, um den Baustein ${lk ? 'zu sehen' : 'zu bearbeiten'}.</p></div>` + rec.slots.map((s, i) => usedIdx.has(i) ? '' : tileHTML(s, i, c, !lk)).join(''); }
  else $('#grid').innerHTML = rec.slots.map((s, i) => tileHTML(s, i, c, !lk)).join('');
  { const sb = $('#bShape'); if (sb) { sb.textContent = shp ? `▦ Muster: ${shp.n} – ändern` : '▦ Als Muster anordnen'; sb.hidden = lk; } }
  const own = $('#ownRx');
  if (social) { reactBox(social.myPageId(cur), own, {own:true}); tileComments($('#page'), social.myPageId(cur)); rxOpen(cur); }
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

/** Family only sees a page after "Jetzt posten"; afterwards changes are passed on automatically. */
function renderPubBar() {
  const bar = $('#pubBar'); if (!bar) return;
  const ds = dayState(cur);
  const b0 = $('#pubBar2'); if (b0) b0.innerHTML = '';
  if (ds.locked) { bar.innerHTML = '<div class="pub done"><p class="ok">🔒 Dieser Tag ist abgeschlossen. Er bleibt so, wie er ist, und kann nicht mehr geändert werden.</p></div>'; return; }
  const grace = ds.grace ? '<p class="soft">Dieser Tag kann noch bis heute 10 Uhr geändert werden. Danach bleibt er so, wie er ist.</p>' : '';
  if (social?.mode !== 'cloud' || cur > todayK()) { bar.innerHTML = grace; return; }
  bar.innerHTML = rec.published
    ? `<div class="pub done"><p class="ok">✓ Für Familie und Freunde sichtbar. Änderungen werden übernommen.</p></div>`
    : `<div class="pub"><p><b>Noch ein Entwurf.</b> Familie und Freunde sehen ihn erst nach dem Posten.</p><div class="pvwrap" aria-hidden="true"><div class="pvin"></div></div><button type="button" class="btn2 big" data-pub>Jetzt posten</button></div>`;
  fillPreview(bar);
  const b2 = $('#pubBar2'); if (b2) b2.innerHTML = !ds.locked && social?.mode === 'cloud' && cur <= todayK() && !rec.published ? '<div class="pub"><button type="button" class="btn2 big" data-pub>Jetzt posten</button></div>' : '';
  bar.insertAdjacentHTML('beforeend', grace);
}
/** Small, not clickable preview of the finished page, as others will see it (list or pattern). */
function fillPreview(bar) {
  const w = bar.querySelector('.pvwrap'), inn = w && w.querySelector('.pvin'); if (!inn) return;
  const c = ctxFor(cur, db.cachedUrl, {live:true}), shp = shapeById(rec.shape), look = rec.look || S.look, nm = S.name ? S.name + 's Tag' : 'Mein Tag';
  const body = shp ? shapeGrid(rec.slots, shp, 'data-pv', {title: nm, date: fmtLong(cur)}) : null;
  const W = shp ? 380 : 900;
  inn.innerHTML = `<div class="app pvapp ${shp ? '' : 'pvlist'}" data-look="${esc(look)}">` + (shp
    ? `${body.html}<div class="grid">${rec.slots.map((s, i) => body.usedIdx.has(i) ? '' : tileHTML(s, i, c, false)).join('')}</div>`
    : `<div class="page"><div class="hd"><div class="in"><h1>${esc(nm)}</h1><span class="dt">${esc(fmtLong(cur))}</span></div></div><div class="grid">${rec.slots.map((s, i) => tileHTML(s, i, c, false)).join('')}</div></div>`) + '</div>';
  const fit = () => { const k = (w.clientWidth || 300) / W; inn.style.width = W + 'px'; inn.style.transform = `scale(${k})`; w.style.height = Math.ceil(inn.offsetHeight * k) + 'px'; };
  fit(); requestAnimationFrame(fit); document.fonts?.ready.then(fit).catch(() => {});
}
async function publish(btn) {
  if (dayState(cur).locked) { toast('Dieser Tag ist abgeschlossen.'); return renderPage(); }
  btn.disabled = true; btn.textContent = 'Wird gepostet … bitte warten';
  const ok = await social.syncDay(cur, rec);
  if (!ok) { btn.disabled = false; btn.textContent = 'Jetzt posten'; return toast('Das hat nicht geklappt. Bitte Internet prüfen und noch einmal versuchen.'); }
  rec.published = true; await db.put('days', cur, rec); renderPubBar();
  toast('Gepostet – Familie und Freunde bekommen eine Nachricht');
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
  $('#bShape')?.addEventListener('click', () => openShapePicker(rec.shape || '', async id => { rec.shape = id; await save(); toast(id ? 'Muster eingestellt' : 'Normale Liste eingestellt'); }));
  $('#grid').addEventListener('click', e => { const sc = e.target.closest('.scell[data-i]'); if (!sc) return; const i = +sc.dataset.i;
    if (dayState(cur).locked) { const c = ctxFor(cur, db.cachedUrl, {live:true}), s = rec.slots[i]; if (s) openDlg(`${dlgTop(T[s.type]?.n || 'Baustein')}<div class="app bigtile" data-look="${esc(rec.look || S.look)}">${tileHTML(s, i, c, false)}</div>`); return; }
    editTile(cur, rec, i, save); });
  $('#pubBar').addEventListener('click', e => { const b = e.target.closest('[data-pub]'); if (b) publish(b); });
  $('#pubBar2')?.addEventListener('click', e => { const b = e.target.closest('[data-pub]'); if (b) publish(b); });
  enableDrag($('#grid'));
  $('#bPrev').addEventListener('click', () => { cur = shiftK(cur, -1); renderPage(); });
  $('#bNext').addEventListener('click', () => { cur = shiftK(cur, 1); renderPage(); });
  $('#bToday').addEventListener('click', () => { cur = todayK(); renderPage(); });
  $('#bShare').addEventListener('click', () => exportImage());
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
    if (!cancel && to >= 0 && to !== s.i) { rec.slots.splice(to, 0, rec.slots.splice(s.i, 1)[0]); await save(); toast('Baustein verschoben'); } };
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

/** Takes a tile off today's page after a short question. It can be added again with "+ Weiteren Baustein". */
function removeTile(i) {
  const slot = rec.slots[i]; if (!slot) return; const name = T[slot.type]?.n || 'Baustein';
  const dlg = openDlg(`${dlgTop(`„${name}“ entfernen?`)}<p>Der Baustein verschwindet von dieser Seite und auch von den nächsten neuen Seiten. Was Sie darin eingetragen haben, geht verloren.</p><p>Sie können sie jederzeit mit „+ Weiteren Baustein hinzufügen“ wieder holen.</p>
    <div class="foot"><button type="button" class="btn2 gr" data-close>Nein, behalten</button><button type="button" class="btn2 rd" data-yes>Ja, entfernen</button></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    if (b.hasAttribute('data-yes')) { rec.slots.splice(i, 1); closeDlg(); await save(); toast(`„${name}“ entfernt – wieder holen mit „+ Weiteren Baustein“`); } };
}
export async function setLook(look) { S.look = look; if (rec) { rec.look = look; await saveDay(cur, rec); } await renderPage(); }

/* ---------- Page as image: always one DIN A4 sheet (portrait) ---------- */
const A4H = 297 / 210, A4W_PX = 1240;   // 150 dpi
const blobToUrl = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(''); r.readAsDataURL(b); });
/** Photos as data addresses: the image maker on iPhones does not handle blob: addresses reliably. */
async function inlineImages(slots) {
  const ids = new Set(); const walk = v => { if (typeof v === 'string' && /^m[0-9a-z]{8,}$/.test(v)) ids.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(slots);
  const map = {}; await Promise.all([...ids].map(async id => { try { const b = await db.getMedia(id); if (b && /^image\//.test(b.type || '')) map[id] = await blobToUrl(b); } catch (e) {} })); return map;
}
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
export async function pageCanvas(day, record, look, {photos = true, quality = 1, cancel = {}} = {}) {
  if (shapeById(record.shape)) return shapeCanvas(day, record, look, {photos, quality, cancel});
  const map = photos ? await inlineImages(record.slots) : {};
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-30000px;top:0;pointer-events:none;';
  const wrap = document.createElement('div'); wrap.className = 'app'; wrap.dataset.look = look; wrap.style.minHeight = '0';
  const c = ctxFor(day, id => map[id] || '', {live:false});
  wrap.innerHTML = `<div class="page ex"><div class="hd"><div class="in"><h1>${esc(S.name ? S.name + 's Tag' : 'Mein Tag')}</h1><span class="dt">${esc(fmtLong(day))}</span></div></div><div class="grid">${record.slots.map((s, i) => tileHTML(s, i, c, false)).join('')}</div></div>`;
  host.appendChild(wrap); document.body.appendChild(host);
  try { await withTimeout(document.fonts?.ready ?? Promise.resolve(), 5000).catch(() => {});
    const el = wrap.firstElementChild, grid = el.querySelector('.grid');
    // The smallest width at which everything fits on one sheet gives the largest tiles and text.
    const tiles = [...grid.querySelectorAll('.tile')]; el.querySelector('.hd').style.flex = 'none';
    // Equal row heights: measure the tallest tile, then the sheet height with all rows that tall.
    const fit = (L, cols) => { el.style.cssText = `width:${L}px;height:auto;display:block;position:relative`; grid.style.cssText = `grid-template-columns:repeat(${cols},minmax(0,1fr));gap:14px;grid-auto-rows:auto`;
      const mh = Math.max(0, ...tiles.map(t => t.offsetHeight)); grid.style.gridAutoRows = mh + 'px'; return el.offsetHeight <= L * A4H; };
    let L = 0, cols = 1;
    for (const [cs, lo, hi] of [[1, 340, 720], [2, 460, 1200], [3, 600, 1800], [4, 800, 2400]]) { cols = cs; for (let x = lo; x <= hi && !L; x += 20) if (fit(x, cs)) L = x; if (L) break; }
    const H = Math.round((L || 2400) * A4H);
    if (L) { el.style.height = H + 'px'; el.style.display = 'flex'; el.style.flexDirection = 'column'; grid.style.flex = '1'; grid.style.gridAutoRows = '1fr'; }
    else { L = 2400; cols = 4; fit(L, cols); }
    tiles.forEach(t => { t.style.justifyContent = 'center'; });
    if (cancel.stop) throw new Error('abgebrochen');
    const sc = A4W_PX * quality / L, Hh = el.offsetHeight;
    const cv = document.createElement('canvas'); cv.width = Math.round(L * sc); cv.height = Math.round(Hh * sc); const g = cv.getContext('2d'); if (!g) throw new Error('canvas');
    g.fillStyle = getComputedStyle(wrap).backgroundColor; g.fillRect(0, 0, cv.width, cv.height);
    await withTimeout(drawTree(el, g, sc, cancel), 20000);
    const OW = Math.round(A4W_PX * quality), OH = Math.round(OW * A4H);
    if (cv.height <= OH + 2) return cv;
    // Still taller than one sheet (very many tiles): shrink onto an A4 sheet.
    const out = document.createElement('canvas'); out.width = OW; out.height = OH; const g2 = out.getContext('2d');
    g2.fillStyle = getComputedStyle(wrap).backgroundColor; g2.fillRect(0, 0, out.width, out.height); const k = out.height / cv.height; g2.drawImage(cv, (out.width - cv.width * k) / 2, 0, cv.width * k, out.height); return out; }
  finally { host.remove(); }
}

/** Muster als A4-Blatt: Hochformat oder Querformat je nach Form, mit Rand, Name und Datum. */
async function shapeCanvas(day, record, look, {photos, quality, cancel}) {
  const shp = shapeById(record.shape), land = shp.w > shp.h * 1.2;
  const PW = land ? 1754 : 1240, PH = land ? 1240 : 1754, M = 60, GAP = 10;
  const map = photos ? await inlineImages(record.slots) : {};
  const c = ctxFor(day, id => map[id] || '', {live:false});
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-30000px;top:0;pointer-events:none;';
  const wrap = document.createElement('div'); wrap.className = 'app'; wrap.dataset.look = look;
  wrap.style.cssText = `min-height:0;width:${PW}px;height:${PH}px;padding:${M}px;box-sizing:border-box;display:flex;flex-direction:column;gap:20px`;
  const valid = record.slots.map((s, i) => [s, i]).filter(([s]) => T[s.type]);
  wrap.innerHTML = `<div class="page ex" style="flex:1;display:flex;flex-direction:column;min-height:0;max-width:none;width:100%;margin:0"><div class="hd"><div class="in"><h1>${esc(S.name ? S.name + 's Tag' : 'Mein Tag')}</h1><span class="dt">${esc(fmtLong(day))}</span></div></div><div class="sgx" style="flex:1;min-height:0"></div></div>`;
  host.appendChild(wrap); document.body.appendChild(host);
  try { await withTimeout(document.fonts?.ready ?? Promise.resolve(), 5000).catch(() => {});
    const page = wrap.firstElementChild, area = page.querySelector('.sgx'), hd = page.querySelector('.hd'); hd.style.flex = 'none';
    area.style.cssText = 'flex:1;min-height:0';
    if (cancel.stop) throw new Error('abgebrochen');
    const cv = document.createElement('canvas'); cv.width = Math.round(PW * quality); cv.height = Math.round(PH * quality); const g = cv.getContext('2d'); if (!g) throw new Error('canvas');
    g.fillStyle = getComputedStyle(wrap).backgroundColor; g.fillRect(0, 0, cv.width, cv.height);
    await withTimeout(drawTree(wrap, g, quality, cancel), 20000);
    await drawFill(g, quality, area.getBoundingClientRect(), wrap.getBoundingClientRect(), shp, valid, c, getComputedStyle(wrap).fontFamily);
    return cv; }
  finally { host.remove(); }
}
const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
/** Zeichnet das lückenlos gefüllte Muster (Zellen, Fotos, Namen) in den Bereich des Blatts. */
async function drawFill(g, q, ar, wr, shp, valid, c, fam) {
  const L = layoutFill(shp, valid.length), k = Math.min(ar.width / L.W, ar.height / L.H) * q;
  const ox = (ar.left - wr.left) * q + (ar.width * q - L.W * k) / 2, oy = (ar.top - wr.top) * q + (ar.height * q - L.H * k) / 2;
  const gf = Math.min(5, ...L.cells.map((cl, i) => fitFont(cl, tileLabel(valid[i][0].type), L.inside)));
  const clip = new Path2D(); clip.addPath(new Path2D(L.clip), new DOMMatrix().scale(L.cs));
  const polyPath = cl => { const p = new Path2D(); cl.pts.forEach((pt, j) => j ? p.lineTo(pt[0], pt[1]) : p.moveTo(pt[0], pt[1])); p.closePath(); return p; };
  g.save(); g.translate(ox, oy); g.scale(k, k); g.clip(clip);
  const imgs = await Promise.all(L.cells.map((cl, i) => { const pv = previewOf(valid[i][0], c, valid[i][1]); return pv.img ? loadImg(pv.img) : null; }));
  L.cells.forEach((cl, i) => { const p = polyPath(cl), col = tileColor(valid[i][0].type); g.fillStyle = col; g.fill(p);
    const im = imgs[i]; if (im) { const xs = cl.pts.map(t => t[0]), ys = cl.pts.map(t => t[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), bw = x1 - x0, bh = y1 - y0, sc = Math.max(bw / im.width, bh / im.height);
      g.save(); g.clip(p); g.drawImage(im, (x0 + x1) / 2 - im.width * sc / 2, (y0 + y1) / 2 - im.height * sc / 2, im.width * sc, im.height * sc); g.restore(); } });
  g.lineJoin = 'round'; g.lineWidth = 1.6; g.strokeStyle = '#fdf8ee'; L.cells.forEach(cl => g.stroke(polyPath(cl)));
  g.restore();
  g.save(); g.translate(ox, oy); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `700 ${gf}px ${fam}`;
  for (let i = 0; i < L.cells.length; i++) { const cl = L.cells[i], sl = valid[i][0], {lines, ic: ic0} = labelOf(cl, tileLabel(sl.type), gf, L.inside), ic = imgs[i] ? 0 : ic0, lh = gf * 1.2, tot = lines.length * lh + ic, y0 = cl.y - tot / 2;
    if (ic) { const im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ico(T[sl.type].i).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" ').replace(/currentColor/g, '#fff'))); if (im) g.drawImage(im, cl.x - ic / 2, y0, ic, ic); }
    if (imgs[i]) { g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 2; }
    g.fillStyle = '#fff'; lines.forEach((l, j) => g.fillText(l, cl.x, y0 + ic + gf * .88 + j * lh)); g.shadowBlur = 0; }
  g.restore();
}

let expJob = null;
async function exportImage(photos = true, quality = 1) {
  if (expJob) expJob.stop = true; const job = expJob = {stop: false};
  const dlg = openDlg(`${dlgTop('Seite als Bild')}<p class="busy">Bild wird erstellt …</p>`, () => { job.stop = true; });
  dlg.onclick = e => { if (e.target.closest('[data-close]')) closeDlg(); };
  try {
    await new Promise(r => setTimeout(r, 30));
    const cv = await pageCanvas(cur, rec, rec.look || S.look, {photos, quality, cancel: job}); if (job.stop) return;
    const blob = await withTimeout(canvasBlob(cv), 15000); if (!blob) throw new Error('leer'); if (job.stop) return; const url = URL.createObjectURL(blob);
    const name = `meintag-${cur}.jpg`;
    dlg.innerHTML = `${dlgTop('Ihre Tagesseite als Bild (DIN A4)')}${photos ? '' : '<p class="soft">Dieses Bild ist ohne Fotos entstanden.</p>'}<img class="shot" src="${url}" alt="Vorschau der Tagesseite">
      <div class="foot"><button type="button" class="btn2" data-share>Teilen (z. B. WhatsApp-Status)</button><button type="button" class="btn2 gr" data-save>Bild speichern</button><button type="button" class="btn2 gr" data-pdf>Als PDF speichern</button></div>
      <h3>So kommt das Bild in den WhatsApp-Status</h3>
      <ol class="steps"><li>„Teilen“ tippen und WhatsApp wählen, dann „Mein Status“. Oder: Bild speichern.</li><li>In WhatsApp unten auf „Status“ und das Kamera-Symbol tippen, Bild auswählen.</li><li>Auf „Senden“ tippen – fertig!</li></ol>`;
    dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
      if (b.hasAttribute('data-share')) { if (!(await shareFile(blob, name, 'Mein Tag'))) { toast('Teilen geht hier nicht – das Bild wird gespeichert.'); saveFile(blob, name); } }
      if (b.hasAttribute('data-save')) saveFile(blob, name);
      if (b.hasAttribute('data-pdf')) { try { const {jsPDF} = window.jspdf, land = cv.width > cv.height, doc = new jsPDF({unit: 'mm', format: 'a4', orientation: land ? 'landscape' : 'portrait', compress: true});
          doc.addImage(cv.toDataURL('image/jpeg', .88), 'JPEG', 0, 0, land ? 297 : 210, land ? 210 : 297, undefined, 'FAST'); saveFile(doc.output('blob'), `meintag-${cur}.pdf`); } catch (err) { toast('Das PDF ließ sich nicht erstellen.'); } } };
  } catch (err) { if (job.stop) return; console.error(err);
    dlg.innerHTML = `${dlgTop('Seite als Bild')}<p>Das Bild ließ sich nicht erstellen${err.message === 'timeout' ? ' (es dauerte zu lange)' : ''}.</p><div class="foot"><button type="button" class="btn2" data-again>Noch einmal versuchen</button>${photos ? '<button type="button" class="btn2 gr" data-nophoto>Ohne Fotos versuchen</button>' : ''}</div>`;
    dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg(); if (b.hasAttribute('data-again')) exportImage(photos, quality === 1 ? .75 : quality); if (b.hasAttribute('data-nophoto')) exportImage(false, .75); }; }
}
