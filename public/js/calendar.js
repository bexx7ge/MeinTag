/* Calendar archive: every saved day page, by date search, week, month and year, plus summaries. */
import {$, $$, esc, toast, key, parseKey, todayK, shiftK, fmtLong, MONTHS, WD, weekStart, weekNo, openDlg, closeDlg, dlgTop, saveFile, shareFile, canvasBlob} from './util.js';
import {facts, ctxFor, tileHTML, VIDEO_BADGE} from './tiles.js';
import * as db from './db.js';
import {S} from './store.js';
import {PAL, poster, dayCard, pdfFrom} from './summary.js';
import {social, reactBox} from './social.js';

const V = {mode:'monat', at: todayK()};
let goToDay = () => {};
export function initCalendar(openDay) { goToDay = openDay; }

const range = () => {
  const d = parseKey(V.at);
  if (V.mode === 'tag') return [V.at, V.at];
  if (V.mode === 'woche') { const a = weekStart(V.at); return [a, shiftK(a, 6)]; }
  if (V.mode === 'monat') return [key(new Date(d.getFullYear(), d.getMonth(), 1)), key(new Date(d.getFullYear(), d.getMonth()+1, 0))];
  return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
};
const title = () => { const d = parseKey(V.at), [a, b] = range();
  if (V.mode === 'tag') return fmtLong(V.at);
  if (V.mode === 'woche') return `Woche ${weekNo(V.at)}: ${parseKey(a).getDate()}. ${MONTHS[parseKey(a).getMonth()]} – ${parseKey(b).getDate()}. ${MONTHS[parseKey(b).getMonth()]} ${parseKey(b).getFullYear()}`;
  if (V.mode === 'monat') return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return `Jahr ${d.getFullYear()}`; };
const step = n => { const d = parseKey(V.at);
  if (V.mode === 'tag') V.at = shiftK(V.at, n); else if (V.mode === 'woche') V.at = shiftK(V.at, 7*n);
  else if (V.mode === 'monat') V.at = key(new Date(d.getFullYear(), d.getMonth()+n, 1)); else V.at = key(new Date(d.getFullYear()+n, 0, 1)); };

/** Small picture of a day: first photo, else video thumbnail with "Video", else colour and text. */
function thumb(r, f, small) {
  const id = f.photos[0] || f.videoThumb, u = id ? db.cachedUrl(id) : '';
  const p = PAL[r.look] || PAL.klassik;
  return `<span class="cth" style="${u ? `background-image:url('${esc(u)}')` : `background:${p.bg};color:${p.head}`}">${u ? '' : `<span class="ctx">${esc(small ? '' : (f.status || f.quote))}</span>`}${!f.photos[0] && f.videoThumb ? VIDEO_BADGE : ''}${f.photos[0] && f.video ? '<span class="vbadge">+ Video</span>' : ''}</span>`;
}

export async function renderCalendar(root = $('#vCal')) {
  const [a, b] = range(); const recs = await db.range(a, b); const by = Object.fromEntries(recs.map(r => [r.day, r]));
  const fs = Object.fromEntries(recs.map(r => [r.day, facts(r)]));
  await db.preload(Object.values(fs).map(f => [f.photos[0], f.videoThumb]));
  let body = '';
  if (V.mode === 'tag') {
    const r = by[V.at];
    if (r) { await db.preload(r.slots); const c = ctxFor(V.at, db.cachedUrl, {live:true});
      body = `<div class="app-inline" data-look="${esc(r.look||S.look)}"><div class="page"><div class="hd"><div class="in"><h1>${esc(S.name ? S.name + 's Tag' : 'Mein Tag')}</h1><span class="dt">${esc(fmtLong(V.at))}</span></div></div><div class="grid">${r.slots.map((s,i) => tileHTML(s, i, c, false)).join('')}</div></div></div>
        <div class="acts" id="calRx"></div>
        <div class="foot"><button type="button" class="btn2" data-edit="${V.at}">Diese Seite bearbeiten</button></div>`; }
    else body = `<div class="empty"><p class="big">Für diesen Tag gibt es keine Seite.</p>${V.at <= shiftK(todayK(), 7) ? `<button type="button" class="btn2" data-edit="${V.at}">Seite für diesen Tag anlegen</button>` : ''}</div>`;
  } else if (V.mode === 'woche') {
    body = `<div class="wk">${Array.from({length:7}, (_, i) => { const k = shiftK(a, i), r = by[k], f = fs[k];
      return `<button type="button" class="wday ${r?'':'none'}" data-day="${k}">${r ? thumb(r, f) : '<span class="cth none"></span>'}<span class="wtx"><b>${esc(parseKey(k).toLocaleDateString('de-DE', {weekday:'long', day:'numeric', month:'long'}))}</b><span>${r ? esc(f.status || f.quote) : 'Keine Seite'}</span></span></button>`; }).join('')}</div>`;
  } else if (V.mode === 'monat') {
    const d0 = parseKey(a), lead = (d0.getDay()+6)%7, n = parseKey(b).getDate();
    body = `<div class="mon"><div class="wdh">${WD.map(w => `<span>${w}</span>`).join('')}</div><div class="mgrid">${'<span></span>'.repeat(lead)}${Array.from({length:n}, (_, i) => { const k = shiftK(a, i), r = by[k];
      return `<button type="button" class="mday ${r?'has':''} ${k===todayK()?'today':''}" data-day="${k}" aria-label="${esc(fmtLong(k))}${r?'':' – keine Seite'}">${r ? thumb(r, fs[k], true) : ''}<span class="dn">${i+1}</span></button>`; }).join('')}</div></div>`;
  } else {
    const y = parseKey(a).getFullYear();
    body = `<div class="yr">${MONTHS.map((m, mi) => { const first = new Date(y, mi, 1), days = new Date(y, mi+1, 0).getDate(), lead = (first.getDay()+6)%7;
      const cnt = recs.filter(r => parseKey(r.day).getMonth() === mi).length;
      return `<button type="button" class="ymon" data-month="${key(first)}"><b>${m}</b><span class="soft">${cnt} ${cnt===1?'Seite':'Seiten'}</span><span class="ydots">${'<i></i>'.repeat(lead)}${Array.from({length:days}, (_, i) => `<i class="${by[key(new Date(y, mi, i+1))]?'on':'off'}"></i>`).join('')}</span></button>`; }).join('')}</div>`;
  }
  root.innerHTML = `
    <div class="seg" role="tablist">${[['tag','Tag'],['woche','Woche'],['monat','Monat'],['jahr','Jahr']].map(([k,l]) => `<button type="button" role="tab" class="${V.mode===k?'sel':''}" data-mode="${k}">${l}</button>`).join('')}</div>
    <div class="search"><label for="calDate">Datum suchen</label><input type="date" id="calDate" value="${V.at}"><button type="button" class="btn2 gr" data-today>Heute</button></div>
    <div class="days"><button type="button" class="b" data-step="-1" aria-label="Zurück">◀</button><h2 class="ctitle">${esc(title())}</h2><button type="button" class="b" data-step="1" aria-label="Weiter">▶</button></div>
    ${V.mode !== 'tag' ? `<div class="sumbar"><p><b>${recs.length}</b> ${recs.length===1?'Seite':'Seiten'} ${V.mode==='woche'?'in dieser Woche':V.mode==='monat'?'in diesem Monat':'in diesem Jahr'}.</p>${recs.length ? `<button type="button" class="btn2 big" data-sum>📖 Fotobuch ${V.mode==='woche'?'der Woche':V.mode==='monat'?'des Monats':'des Jahres'} erstellen</button>` : '<p class="soft">Sobald Seiten da sind, können Sie hier ein Fotobuch als PDF oder Bild erstellen.</p>'}</div>` : ''}
    ${body}`;
  if (V.mode === 'tag' && by[V.at] && social) reactBox(social.myPageId(V.at), $('#calRx', root), {own:true});
  root.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { V.mode = b.dataset.mode; return renderCalendar(root); }
    if (b.dataset.step) { step(+b.dataset.step); return renderCalendar(root); }
    if (b.hasAttribute('data-today')) { V.at = todayK(); return renderCalendar(root); }
    if (b.dataset.day) { V.mode = 'tag'; V.at = b.dataset.day; return renderCalendar(root); }
    if (b.dataset.month) { V.mode = 'monat'; V.at = b.dataset.month; return renderCalendar(root); }
    if (b.dataset.edit) return goToDay(b.dataset.edit);
    if (b.hasAttribute('data-sum')) return summaryDialog(recs, a, b2(a, b));
  };
  root.onchange = e => { if (e.target.id === 'calDate' && e.target.value) { V.at = e.target.value; if (V.mode === 'jahr') V.mode = 'monat'; renderCalendar(root); } };
}
const b2 = (a) => range()[1];

async function summaryDialog(recs, from, to) {
  const kind = V.mode, d = parseKey(from);
  const ttl = kind === 'woche' ? 'Meine Woche' : kind === 'monat' ? `Mein ${MONTHS[d.getMonth()]}` : `Mein Jahr ${d.getFullYear()}`;
  const sub = kind === 'woche' ? title().replace(/^Woche \d+: /, '') : kind === 'monat' ? String(d.getFullYear()) : `${recs.length} Tagesseiten`;
  const dlg = openDlg(`${dlgTop('Zusammenfassung', ttl)}
    <div class="ch two"><button type="button" data-fmt="jpg"><b>Als Bild (JPG)</b><br>Ein Plakat mit Fotos und Höhepunkten – gut zum Teilen.</button>
    <button type="button" data-fmt="pdf"><b>Als PDF-Heft</b><br>${kind === 'jahr' ? 'Jahresplakat und je ein Plakat pro Monat' : 'Plakat und danach jeder Tag auf einer Seite'} – gut zum Drucken.</button></div>
    <div id="sumOut"></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    const out = $('#sumOut');
    if (b.dataset.fmt) {
      out.innerHTML = '<p class="busy">Wird erstellt …</p><div class="prog"><i id="sbar"></i></div>'; $$('[data-fmt]', dlg).forEach(x => x.disabled = true);
      try { await document.fonts?.ready;
        let blob, name;
        if (b.dataset.fmt === 'jpg') { blob = await canvasBlob(await poster(kind, ttl, sub, recs, from, to, S.name, S.look)); name = `meintag-${kind}-${from}.jpg`; }
        else { const pages = [() => poster(kind, ttl, sub, recs, from, to, S.name, S.look)];
          if (kind === 'jahr') for (let m = 0; m < 12; m++) { const mf = key(new Date(d.getFullYear(), m, 1)), mt = key(new Date(d.getFullYear(), m+1, 0)), mr = recs.filter(r => r.day >= mf && r.day <= mt);
            if (mr.length) pages.push(() => poster('monat', `Mein ${MONTHS[m]}`, String(d.getFullYear()), mr, mf, mt, S.name, S.look)); }
          else recs.forEach(r => pages.push(() => dayCard(r, S.name)));
          blob = await pdfFrom(pages, p => { const s = $('#sbar'); if (s) s.style.width = Math.round(p*100) + '%'; }); name = `meintag-${kind}-${from}.pdf`; }
        const url = URL.createObjectURL(blob);
        out.innerHTML = `${b.dataset.fmt === 'jpg' ? `<img class="shot" src="${url}" alt="Vorschau der Zusammenfassung">` : `<p class="ok">Das PDF ist fertig (${Math.max(1, Math.round(blob.size/1024/1024))} MB).</p>`}
          <div class="foot"><button type="button" class="btn2" data-share>Teilen</button><button type="button" class="btn2 gr" data-save>Herunterladen</button></div>`;
        dlg._f = {blob, name};
      } catch (err) { console.error(err); out.innerHTML = '<p class="warn">Das hat leider nicht geklappt. Bitte erneut versuchen.</p>'; }
      $$('[data-fmt]', dlg).forEach(x => x.disabled = false);
    }
    if (b.hasAttribute('data-share') && dlg._f) { if (!(await shareFile(dlg._f.blob, dlg._f.name, ttl))) saveFile(dlg._f.blob, dlg._f.name); }
    if (b.hasAttribute('data-save') && dlg._f) saveFile(dlg._f.blob, dlg._f.name);
  };
}
