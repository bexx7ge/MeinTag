/* Editing a tile, adding tiles, the photo collage and the video caption studio. */
import {$, $$, esc, toast, openDlg, closeDlg, dlgTop, saveFile, canvasBlob} from './util.js';
import {ico, SPRUECHE} from './content.js';
import {T, resolve, ctxFor, LAYOUTS, FRAMES, rects} from './tiles.js';
import * as db from './db.js';
import {social} from './social.js';
import {CLIP_SEARCH, ytId, ytSearch} from './tiles.js';
import {memeStudio} from './meme.js';
import {listEvents, fmtDate, TOPICS} from './history.js';
import {shrink, collageCanvas, videoThumb, drawOverlay, burn, playMelody, TEXTS, STICK, MEL, MEL_GROUPS} from './media.js';
import {M, W} from './content.js';

const typeGrid = sel => `<div class="ch">${Object.entries(T).map(([k,t]) => `<button type="button" data-type="${k}" class="${k===sel?'sel':''}">${ico(t.i)}${esc(t.n)}</button>`).join('')}</div>`;

let evf = {}; // filters of the "Damals" picker
/** Opens the editor for tile i of a day. `save` stores the day and re-renders. */
export async function editTile(day, rec, i, save) {
  const s = rec.slots[i], t = T[s.type]; s.data = s.data || {};
  await db.preload(s.data);
  let news = null; if (t.f.some(f => f.t==='news')) { try { news = social?.news ? await social.news() : []; } catch (e) { news = []; } }
  const c = ctxFor(day, db.cachedUrl), v = resolve(s, c, i);
  const fields = t.f.map(f => {
    if (f.t==='choice') return `<h3>${esc(f.l)}</h3><div class="ch" data-k="${f.k}">${f.opts.map((o,oi) => `<button type="button" data-v="${oi}" class="${oi===v[f.k] && !(f.none && s.data[f.k]==null)?'sel':''}">${esc(o)}</button>`).join('')}</div>${f.none?'<div class="up"><button type="button" class="btn2 gr" data-rndc="'+f.k+'">🎲 Zufälliges Gericht nehmen</button></div>':''}`;
    if (f.t==='quote') { const today = f.def(c);
      return `<h3>${esc(f.l)}</h3><p class="quote big2">„${esc(s.data.own || f.opts[v[f.k]])}“</p>
        <div class="up"><button type="button" class="btn2" data-rand>Zufälligen Spruch nehmen</button>${(s.data.pick!=null||s.data.own)?'<button type="button" class="btn2 gr" data-today>Spruch des Tages zurück</button>':''}</div>
        <h3>Oder aus der Liste wählen (${f.opts.length} Sprüche)</h3><div class="ch list" data-k="${f.k}">${f.opts.map((o,oi) => `<button type="button" data-v="${oi}" class="${oi===v[f.k]&&!s.data.own?'sel':''}">${oi===today?'<b>Heute: </b>':''}${esc(o)}</button>`).join('')}</div>`; }
    if (f.t==='text') return `<h3><label for="f_${f.k}">${esc(f.l)}</label></h3><input type="text" id="f_${f.k}" data-k="${f.k}" value="${esc(s.data[f.k]||'')}" placeholder="${esc(f.def ? f.def(c) : 'Hier schreiben …')}" maxlength="140">`;
    if (f.t==='place') return `<h3><label for="f_${f.k}">${esc(f.l)}</label></h3><input type="text" id="f_${f.k}" data-k="${f.k}" value="${esc(s.data[f.k]||'')}" placeholder="${esc(f.def(c))}" maxlength="80"><div class="up"><button type="button" class="btn2 gr" data-locate="${f.k}">📍 Meinen Standort eintragen</button></div><p class="soft">Der Standort wird nur nach Ihrem Tipp abgefragt. Ihr Handy fragt Sie dazu um Erlaubnis. Sie können den Text danach ändern.</p>`;
    if (f.t==='countdown') { const cd = v.cd; return `<h3>${esc(f.l)}</h3><div class="ch" data-cd="on"><button type="button" data-cdon="0" class="${cd.on?'':'sel'}">Aus</button><button type="button" data-cdon="1" class="${cd.on?'sel':''}">Ein</button></div>
      ${cd.on?`<h3><label for="cd_t">Worauf freuen Sie sich? (zum Beispiel Konzert, Urlaub)</label></h3><input type="text" id="cd_t" data-cd="title" value="${esc(cd.title)}" maxlength="60" placeholder="Konzert">
      <h3><label for="cd_d">An welchem Tag?</label></h3><input type="date" id="cd_d" data-cd="date" value="${esc(cd.date)}">`:'<p class="soft">Schalten Sie ein, um die Tage bis zu einem Erlebnis zu zählen.</p>'}`; }
    if (f.t==='event') { const F = evf, today = c.date, cur = v.ev.date;
      const chips = (key, opts) => `<div class="ch">${opts.map(([val, lab]) => `<button type="button" data-evf="${key}:${val}" class="${(F[key]||'')===val?'sel':''}">${esc(lab)}</button>`).join('')}</div>`;
      return `<h3>Gewähltes Ereignis</h3><p class="big2"><b>${esc(fmtDate(v.ev.date))}</b><br>${esc(v.ev.text)}</p>
        <div class="up"><button type="button" class="btn2" data-evrand>🎲 Zufälliges Ereignis</button>${s.data.ev?'<button type="button" class="btn2 gr" data-evauto>Vorschlag des Tages zurück</button>':''}</div>
        <h3>Wie lange ist es her?</h3>${chips('yrs', [['', 'Egal'], ['10', 'ca. 10 Jahre'], ['20', 'ca. 20 Jahre'], ['30', 'ca. 30 Jahre'], ['40', 'ca. 40 Jahre'], ['50', 'ca. 50 Jahre']])}
        <h3>Wo?</h3>${chips('reg', [['', 'Alle'], ['D', 'Deutschland'], ['W', 'Welt']])}
        <h3>Thema</h3>${chips('top', [['', 'Alle'], ...TOPICS.map(t => [t, t])])}
        <h3><label for="evd">Oder ein Datum wählen (zeigt die nächstliegenden Ereignisse)</label></h3><input type="date" id="evd" data-evdate value="${esc(F.date||'')}">
        <h3>Zum Auswählen antippen</h3><div class="ch list">${listEvents(F, today).map(e => `<button type="button" data-ev="${e.date}" class="${e.date===cur&&s.data.ev?'sel':''}"><b>${esc(fmtDate(e.date))}:</b> ${esc(e.text)}</button>`).join('') || '<p class="soft">Dazu gibt es nichts. Bitte einen Filter ändern.</p>'}</div>`; }
    if (f.t==='news') { const cur = v.nw; return `<h3>Gewählte Nachricht</h3><p class="big2">${cur ? esc(cur.t) : 'Noch keine gewählt.'}</p>
      <h3>Aktuelle Nachrichten zum Auswählen (Quelle: tagesschau.de)</h3>${news.length ? `<div class="ch list">${news.map((n, ni) => `<button type="button" data-news="${ni}" class="${cur && cur.t===n.t?'sel':''}">${esc(n.t)}</button>`).join('')}</div>` : '<p class="soft">Gerade lassen sich keine Nachrichten abrufen. Bitte später noch einmal öffnen.</p>'}
      ${cur ? '<div class="up"><button type="button" class="btn2 gr" data-clear="nw">Nachricht entfernen</button></div>' : ''}
      <p class="soft">Es erscheinen nur Überschrift und der erste Satz. Der ganze Artikel steht auf tagesschau.de.</p>`; }
    if (f.t==='clip') return `<h3>1. Einen Clip suchen</h3><p class="soft">Tippen Sie auf ein Thema. YouTube öffnet sich in einem neuen Fenster.</p><div class="ch">${CLIP_SEARCH.map(([l, q]) => `<a class="chlink" href="${esc(ytSearch(q, ''))}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>
      <h3>2. Link kopieren</h3><p class="soft">Beim Clip auf „Teilen“ und dann auf „Link kopieren“ tippen. Dann zurück zu MeinTag.</p>
      <h3><label for="clipU">3. Link hier einfügen</label></h3><input type="text" id="clipU" data-clip value="${esc(s.data.url||'')}" placeholder="https://www.youtube.com/watch?v=…" inputmode="url" autocomplete="off">
      <p class="soft" id="clipOk">${v.url ? '✓ Der Clip ist eingetragen.' : 'Noch kein gültiger YouTube-Link.'}</p>
      ${v.url ? '<div class="up"><button type="button" class="btn2 gr" data-clear="url">Clip entfernen</button></div>' : ''}`;
    if (f.t==='memegen') return `<h3>Oder selbst ein Meme gestalten</h3><div class="up"><button type="button" class="btn2" data-memegen>🎨 Eigenes Meme gestalten</button>${s.data.mm?'<button type="button" class="btn2 gr" data-clear="mm">Eigenes Meme entfernen</button>':''}</div>${s.data.mm?'<p class="soft">Ihr eigenes Meme wird angezeigt. Mit „entfernen“ kommt das Bild aus der Liste wieder.</p>':''}`;
    if (f.t==='photo') return `<h3>${esc(f.l)}</h3><div class="up"><label>${ico('camera')}Foto wählen<input type="file" accept="image/*" data-photo="${f.k}"></label>${s.data[f.k]?`<button type="button" class="btn2 gr" data-clear="${f.k}">Foto entfernen</button>`:''}</div>`;
    if (f.t==='video') return `<h3>${esc(f.l)}</h3><div class="up"><label>${ico('film')}${s.data.vid?'Anderes Video wählen':'Video wählen'}<input type="file" accept="video/*" data-video></label>${s.data.vid?`<button type="button" class="btn2" data-studio>Beschriften: Text, Symbole, Musik</button><button type="button" class="btn2 gr" data-vsave>Video speichern</button><button type="button" class="btn2 gr" data-clear="vid">Video entfernen</button>`:''}</div>`;
    if (f.t==='photos') { const imgs = v.imgs, n = imgs.length, MX = f.max || 5;
      return `<h3>${esc(f.l)}</h3><div class="thumbs">${imgs.map((id,j) => `<figure><div class="im" style="background-image:url('${esc(db.cachedUrl(id))}')"></div>${j?`<button type="button" data-front="${j}">Nach vorn</button>`:''}<button type="button" data-del="${j}">Entfernen</button></figure>`).join('')}</div>
      <div class="up">${n<MX?`<label>${ico('camera')}${n?'Weitere Fotos':'Fotos'} wählen (noch ${MX-n})<input type="file" accept="image/*" multiple data-photos></label>`:`<b>${MX} Fotos – mehr passen nicht hinein.</b>`}</div>
      ${n>1?`<h3>Collage-Form</h3><div class="lay">${LAYOUTS[n].map((L,li) => `<button type="button" data-lay="${li}" class="${li===v.lay?'sel':''}" aria-label="Form ${li+1}"><div class="mini">${rects(L,true).map(r => `<i style="left:${r.l}%;top:${r.t}%;width:${r.w}%;height:${r.h}%"></i>`).join('')}</div></button>`).join('')}</div>
      <h3>Rahmen</h3><div class="ch" data-k="frame">${FRAMES.map((fr,fi) => `<button type="button" data-v="${fi}" class="${fi===v.frame?'sel':''}">${fr[0]}</button>`).join('')}</div>
      <div class="up"><button type="button" class="btn2 gr" data-colsave>Collage als Bild speichern</button></div>`:''}`; }
    return '';
  }).join('');
  const dlg = openDlg(`${dlgTop(t.n, 'Änderungen werden sofort übernommen.')}${fields}
    <div class="foot"><button type="button" class="btn2 gr" data-reset>Auf Vorschlag zurücksetzen</button>${i>=10?'<button type="button" class="btn2 rd" data-remove>Kachel entfernen</button>':''}<button type="button" class="btn2" data-close>Fertig</button></div>`);
  const again = async () => { await save(); editTile(day, rec, i, save); };
  dlg.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) return closeDlg();
    const grp = b.closest('[data-k]');
    if (grp && b.dataset.v != null) { s.data[grp.dataset.k] = +b.dataset.v; if (grp.classList.contains('list')) { delete s.data.own; return again(); } $$('button', grp).forEach(x => x.classList.toggle('sel', x===b)); return save(); }
    if (b.hasAttribute('data-memegen')) return memeStudio(async blob => { if (blob) { s.data.mm = await db.putMedia(blob); await save(); toast('Meme übernommen'); } editTile(day, rec, i, save); });
    if (b.dataset.news != null) { const n = news[+b.dataset.news]; if (n) s.data.nw = {t: n.t, s: n.s, u: n.u, d: n.d}; return again(); }
    if (b.dataset.rndc) { const f = t.f.find(x => x.k===b.dataset.rndc); s.data[f.k] = Math.floor(Math.random()*f.opts.length); delete s.data.own; return again(); }
    if (b.dataset.evf) { const [k, val] = b.dataset.evf.split(':'); evf[k] = val; return again(); }
    if (b.dataset.ev) { s.data.ev = b.dataset.ev; return again(); }
    if (b.hasAttribute('data-evrand')) { const l = listEvents(evf, c.date); const pool = l.length ? l : listEvents({}, c.date); s.data.ev = pool[Math.floor(Math.random()*pool.length)].date; return again(); }
    if (b.hasAttribute('data-evauto')) { delete s.data.ev; return again(); }
    if (b.hasAttribute('data-rand')) { const f = t.f.find(x => x.t==='quote'); let r; do { r = Math.floor(Math.random()*f.opts.length); } while (r === v.pick && f.opts.length > 1); s.data.pick = r; delete s.data.own; toast('Neuer Spruch'); return again(); }
    if (b.hasAttribute('data-today')) { delete s.data.pick; delete s.data.own; return again(); }
    if (b.dataset.clear) { delete s.data[b.dataset.clear]; if (b.dataset.clear==='vid') { delete s.data.thumb; delete s.data.orig; delete s.data.ovset; } return again(); }
    if (b.dataset.del != null || b.dataset.front != null) { const imgs = v.imgs.slice(); if (b.dataset.del != null) imgs.splice(+b.dataset.del, 1); else imgs.unshift(imgs.splice(+b.dataset.front, 1)[0]); s.data.imgs = imgs; return again(); }
    if (b.dataset.lay != null) { s.data.lay = +b.dataset.lay; $$('[data-lay]', dlg).forEach(x => x.classList.toggle('sel', x===b)); return save(); }
    if (b.hasAttribute('data-colsave')) { const r = resolve(s, c, i); const acc = getComputedStyle($('#app')).getPropertyValue('--acc').trim();
      const cv = await collageCanvas(r.imgs.map(db.cachedUrl), r.lay, r.frame, acc); return saveFile(await canvasBlob(cv), `collage-${day}.jpg`); }
    if (b.dataset.cdon != null) { s.data.cd = {...v.cd, on: b.dataset.cdon==='1'}; return again(); }
    if (b.dataset.locate) { toast('Standort wird gesucht …');
      try { const pos = await new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, {timeout:15000, maximumAge:60000}) : no(new Error('x')));
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=de&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`).then(x => x.json());
        const a = r.address || {}, ort = [a.amenity || a.tourism || a.leisure || a.shop || a.road, a.city || a.town || a.village || a.suburb].filter(Boolean).join(', ') || (r.display_name||'').split(',').slice(0,2).join(',');
        if (!ort) throw new Error('leer'); s.data[b.dataset.locate] = ort.slice(0, 80); toast('Standort eingetragen'); return again();
      } catch (err) { toast('Der Standort ließ sich nicht ermitteln. Bitte den Ort einfach eintippen.'); return; } }
    if (b.hasAttribute('data-studio')) return studio(day, rec, i, save);
    if (b.hasAttribute('data-vsave')) { const bl = await db.getMedia(s.data.vid); return saveFile(bl, `video-${day}.${/mp4/.test(bl?.type||'')?'mp4':'webm'}`); }
    if (b.hasAttribute('data-reset')) { s.data = {}; toast('Vorschlag wiederhergestellt'); return again(); }
    if (b.hasAttribute('data-remove')) { rec.slots.splice(i, 1); await save(); closeDlg(); toast('Kachel entfernt'); }
  };
  dlg.oninput = e => { if (e.target.hasAttribute('data-clip')) { const u = e.target.value.trim(); if (ytId(u)) { s.data.url = u; $('#clipOk').textContent = '✓ Der Clip ist eingetragen.'; clearTimeout(dlg._t); dlg._t = setTimeout(save, 400); } else $('#clipOk').textContent = u ? 'Das ist kein gültiger YouTube-Link.' : 'Noch kein gültiger YouTube-Link.'; return; }
    const cdk = e.target.dataset.cd; if (cdk) { s.data.cd = {...resolve(s, c, i).cd, [cdk]: e.target.value}; clearTimeout(dlg._t); dlg._t = setTimeout(save, 400); return; }
    const k = e.target.dataset.k; if (k && e.target.type==='text') { s.data[k] = e.target.value; clearTimeout(dlg._t); dlg._t = setTimeout(save, 400); } };
  dlg.onchange = async e => {
    const inp = e.target; if (inp.hasAttribute('data-evdate')) { evf.date = inp.value; return again(); }
    const files = [...(inp.files||[])]; if (!files.length) return;
    try {
      if (inp.dataset.photo) { s.data[inp.dataset.photo] = await db.putMedia(await shrink(files[0])); toast('Foto eingefügt'); }
      else if (inp.hasAttribute('data-photos')) { const MX = t.f.find(x => x.t==='photos').max || 5, have = resolve(s, c, i).imgs.slice(), take = files.slice(0, MX-have.length);
        if (files.length > take.length) toast(`Es passen höchstens ${MX} Fotos hinein.`);
        for (const f of take) have.push(await db.putMedia(await shrink(f))); s.data.imgs = have; }
      else if (inp.hasAttribute('data-video')) {
        if (files[0].size > 200e6) { toast('Das Video ist sehr groß. Bitte ein kürzeres wählen.'); return; }
        const mx = t.f.find(x => x.t==='video').max;
        if (mx) { const dur = await new Promise(r => { const u = URL.createObjectURL(files[0]), el = document.createElement('video'); el.preload = 'metadata'; el.onloadedmetadata = () => { r(el.duration); URL.revokeObjectURL(u); }; el.onerror = () => r(0); el.src = u; });
          if (dur > mx + 0.5) { toast(`Das Video ist ${Math.round(dur)} Sekunden lang. Erlaubt sind ${mx}.`); return; } }
        toast('Video wird eingefügt …');
        const id = await db.putMedia(files[0]); const url = await db.mediaUrl(id);
        s.data.vid = id; s.data.orig = id; delete s.data.ovset;
        try { const m = await videoThumb(url); s.data.thumb = await db.putMedia(m.blob); s.data.ar = m.ar; } catch (err) {}
        toast('Video eingefügt');
      }
    } catch (err) { toast('Die Datei ließ sich nicht öffnen.'); return; }
    again();
  };
}

/** One place to rearrange the page: move tiles up/down or swap a tile for another kind. */
export function customize(rec, save) {
  let swap = -1;
  const list = () => `${dlgTop('Kacheln anpassen', 'Einfacher geht es direkt auf der Seite: eine Kachel länger gedrückt halten und verschieben, mit ✕ entfernen, mit „+ Weitere Kachel“ hinzufügen.')}
    <ul class="clist">${rec.slots.map((s, i) => `<li><span><b>${esc(T[s.type]?.n || s.type)}</b></span><span class="up"><button type="button" class="btn2 gr" data-up="${i}" ${i ? '' : 'disabled'} aria-label="nach oben">▲</button><button type="button" class="btn2 gr" data-down="${i}" ${i < rec.slots.length-1 ? '' : 'disabled'} aria-label="nach unten">▼</button><button type="button" class="btn2 gr" data-swap="${i}">Austauschen</button></span></li>`).join('')}</ul>
    <div class="foot"><button type="button" class="btn2" data-close>Fertig</button></div>`;
  const dlg = openDlg(list());
  const move = async (i, j) => { rec.slots.splice(j, 0, rec.slots.splice(i, 1)[0]); await save(); dlg.innerHTML = list(); };
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.hasAttribute('data-close')) return closeDlg();
    if (b.dataset.up != null) return move(+b.dataset.up, +b.dataset.up - 1);
    if (b.dataset.down != null) return move(+b.dataset.down, +b.dataset.down + 1);
    if (b.dataset.swap != null) { swap = +b.dataset.swap; dlg.innerHTML = `${dlgTop('Wodurch ersetzen?', 'Die Kachel „' + (T[rec.slots[swap].type]?.n || '') + '“ wird ausgetauscht.')}${typeGrid('')}<div class="foot"><button type="button" class="btn2 gr" data-back>Zurück</button></div>`; return; }
    if (b.hasAttribute('data-back')) { dlg.innerHTML = list(); return; }
    if (b.dataset.type && swap >= 0) { rec.slots[swap] = {type: b.dataset.type, data: {}}; swap = -1; await save(); dlg.innerHTML = list(); toast('Kachel ausgetauscht'); } };
}

export function addTile(rec, save) {
  const dlg = openDlg(`${dlgTop('Welche Kachel soll dazukommen?', 'Mit dem ✕ an einer Kachel entfernen Sie sie wieder. Hier holen Sie sie zurück.')}${typeGrid('')}`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    if (b.dataset.type) { rec.slots.push({type:b.dataset.type, data:{}}); await save(); closeDlg(); toast(T[b.dataset.type].n + ' hinzugefügt'); $('#grid')?.lastElementChild?.scrollIntoView({behavior:'smooth', block:'center'}); } };
}

/* ---------- Video caption studio ---------- */
async function studio(day, rec, i, save) {
  const s = rec.slots[i], src = await db.mediaUrl(s.data.orig || s.data.vid);
  const st = Object.assign({text:0, own:'', pos:'unten', date:true, stickers:['heart'], music:0, keep:true}, s.data.ovset || {});
  let ac = null, stopPrev = null;
  const stopPreview = () => { stopPrev?.(); stopPrev = null; ac?.close().catch(() => {}); ac = null; const pb = $('[data-prev]'); if (pb) pb.textContent = '▶ Probehören'; };
  let ro = null;
  const dlg = openDlg(`${dlgTop('Video beschriften', 'Text, Symbole und Musik antippen – die Vorschau zeigt es sofort.')}
   <div class="stage" style="aspect-ratio:${+s.data.ar||4/3}"><video id="sv" src="${esc(src)}" playsinline controls muted loop></video><canvas id="sc"></canvas></div>
   <h3>Text</h3><div class="ch" data-g="text">${TEXTS.map((t,ti) => `<button type="button" data-v="${ti}">${esc(t)}</button>`).join('')}<button type="button" data-v="-1">Kein Text</button></div>
   <h3><label for="f_vown">Oder eigener Text</label></h3><input type="text" id="f_vown" value="${esc(st.own)}" placeholder="z. B. Grüße vom Ostseestrand" maxlength="80">
   <h3>Wo soll der Text stehen?</h3><div class="ch" data-g="pos"><button type="button" data-v="oben">Oben</button><button type="button" data-v="unten">Unten</button></div>
   <h3>Datum einblenden?</h3><div class="ch" data-g="date"><button type="button" data-v="1">Ja</button><button type="button" data-v="0">Nein</button></div>
   <h3>Symbole (bis zu 3)</h3><div class="ch st" data-g="stickers">${STICK.map(k => `<button type="button" data-v="${k}" aria-label="Symbol">${M[k]||W[k]}</button>`).join('')}</div>
   <h3>Musik (frei von Rechten)</h3><div class="ch" data-g="music"><button type="button" data-v="0">Keine Musik</button>${MEL_GROUPS.map(([g, ids]) => `<h4 class="mgrp">${esc(g)}</h4>${ids.map(mi => `<button type="button" data-v="${mi}">${esc(MEL[mi][0])}</button>`).join('')}`).join('')}</div>
   <div class="up"><button type="button" class="btn2 gr" data-prev>▶ Probehören</button></div>
   <h3>Originalton vom Video</h3><div class="ch" data-g="keep"><button type="button" data-v="1">Behalten</button><button type="button" data-v="0">Stumm</button></div>
   <div id="vbusy" class="hide"><p class="busy">Video wird erstellt … bitte warten.</p><div class="prog"><i id="vbar"></i></div></div>
   <div class="foot"><button type="button" class="btn2 gr" data-close>Abbrechen</button><button type="button" class="btn2" data-make>Fertig – Video erstellen</button></div>`,
   () => { stopPreview(); ro?.disconnect(); });
  const sv = $('#sv'), sc = $('#sc');
  const mark = () => $$('[data-g]', dlg).forEach(gr => { const k = gr.dataset.g; $$('button', gr).forEach(b => { const v = b.dataset.v; let on;
    if (k==='stickers') on = st.stickers.includes(v); else if (k==='date'||k==='keep') on = (v==='1')===!!st[k]; else if (k==='pos') on = v===st.pos; else on = +v===+st[k];
    b.classList.toggle('sel', on); }); });
  const redraw = () => { if (!sc.isConnected) return; const r = sc.getBoundingClientRect(); sc.width = Math.round(r.width*devicePixelRatio)||600; sc.height = Math.round(r.height*devicePixelRatio)||450; drawOverlay(sc, st, day); mark(); };
  sv.onloadedmetadata = () => { if (!s.data.ar && sv.videoHeight) { s.data.ar = sv.videoWidth/sv.videoHeight; sv.parentNode.style.aspectRatio = s.data.ar; } redraw(); };
  ro = new ResizeObserver(redraw); ro.observe(sc); redraw();
  dlg.oninput = e => { if (e.target.id==='f_vown') { st.own = e.target.value; redraw(); } };
  dlg.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) return closeDlg();
    const gr = b.closest('[data-g]');
    if (gr) { const k = gr.dataset.g, v = b.dataset.v;
      if (k==='stickers') st.stickers = st.stickers.includes(v) ? st.stickers.filter(x => x!==v) : st.stickers.concat(v).slice(-3);
      else if (k==='date'||k==='keep') st[k] = v==='1'; else if (k==='pos') st.pos = v;
      else { st[k] = +v; if (k==='text') { st.own = ''; $('#f_vown').value = ''; } if (k==='music') stopPreview(); }
      return redraw(); }
    if (b.hasAttribute('data-prev')) { if (ac) return stopPreview(); if (!st.music) return toast('Bitte zuerst eine Melodie wählen.');
      try { ac = new (window.AudioContext||window.webkitAudioContext)(); stopPrev = playMelody(ac, ac.destination, st.music, ac.currentTime+.05, 15); b.textContent = '■ Stopp'; } catch (err) { toast('Ton lässt sich hier nicht abspielen.'); } return; }
    if (b.hasAttribute('data-make')) {
      stopPreview(); b.disabled = true; let mac = null; try { mac = new (window.AudioContext||window.webkitAudioContext)(); } catch (err) {}
      $('#vbusy').classList.remove('hide'); s.data.ovset = st;
      try { const m = await videoThumb(src, st, day); s.data.thumb = await db.putMedia(m.blob); } catch (err) {}
      try { const blob = await burn(src, st, mac, day, p => { const bar = $('#vbar'); if (bar) bar.style.width = Math.round(p*100) + '%'; });
        s.data.vid = await db.putMedia(blob); await save(); closeDlg(); toast('Fertig! Das Video ist beschriftet.'); }
      catch (err) { await save(); closeDlg(); toast('Dieser Browser kann das Video nicht neu erstellen. Bitte Chrome oder Safari in aktueller Version nutzen.'); }
    }
  };
}
