/* Tile types: what each tile asks for and how it looks. Empty fields always fall back to a suggestion for the day. */
import {esc, parseKey, dayNo, season, isXmas} from './util.js';
import {EVENTS, byId, pickDefault, fmtDate, yearsAgo} from './history.js';
import {ico, scene, sepia, plate, vinyl, W, M, pet, filmPic, glass, SPRUECHE, STATUS, LIEDER, GERICHTE, MEMES, WETTER, STIMMUNG, GRUESSE, RAETSEL, GARTEN, TERMINE, BUECHER} from './content.js';

export const ytSearch = (t, a) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(t + ' ' + a);
export const safeYt = u => /^https:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(u || '') ? u : '';

/* Collage layouts: [x, y, w, h] boxes in a 4:3 frame, three per photo count. */
export const LAYOUTS = {
  1:[[[0,0,1,1]]],
  2:[[[0,0,.5,1],[.5,0,.5,1]],[[0,0,1,.5],[0,.5,1,.5]],[[0,0,.65,1],[.65,0,.35,1]]],
  3:[[[0,0,.6,1],[.6,0,.4,.5],[.6,.5,.4,.5]],[[0,0,1,.6],[0,.6,.5,.4],[.5,.6,.5,.4]],[[0,0,1/3,1],[1/3,0,1/3,1],[2/3,0,1/3,1]]],
  4:[[[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]],[[0,0,1,.6],[0,.6,1/3,.4],[1/3,.6,1/3,.4],[2/3,.6,1/3,.4]],[[0,0,.6,1],[.6,0,.4,1/3],[.6,1/3,.4,1/3],[.6,2/3,.4,1/3]]],
  5:[[[0,0,.5,.55],[.5,0,.5,.55],[0,.55,1/3,.45],[1/3,.55,1/3,.45],[2/3,.55,1/3,.45]],[[0,0,.5,1],[.5,0,.25,.5],[.75,0,.25,.5],[.5,.5,.25,.5],[.75,.5,.25,.5]],[[0,0,1,.5],[0,.5,.25,.5],[.25,.5,.25,.5],[.5,.5,.25,.5],[.75,.5,.25,.5]]]
};
export const FRAMES = [['Weiß','#ffffff'],['Schwarz','#111111'],['Designfarbe','var(--acc)'],['Ohne Rand',null]];
export const rects = (L, gap) => { const gx = gap ? .025 : 0, gy = gx*4/3;
  return L.map(([x,y,w,h]) => ({l:(gx + x*(1-gx))*100, t:(gy + y*(1-gy))*100, w:(w*(1-gx) - gx)*100, h:(h*(1-gy) - gy)*100})); };
export const layoutFor = (n, lay) => { const set = LAYOUTS[Math.min(5, n)] || LAYOUTS[1]; return set[lay] || set[0]; };
const collage = (urls, lay, frame) => { const F = FRAMES[frame] || FRAMES[0];
  return `<div class="col" style="background:${F[1]||'transparent'}">${rects(layoutFor(urls.length, lay), !!F[1]).map((r,i)=>`<i style="left:${r.l}%;top:${r.t}%;width:${r.w}%;height:${r.h}%;background-image:url('${esc(urls[i])}')"></i>`).join('')}</div>`; };
const pic = (url, fallback, badge = '') => `<div class="pic" ${url ? `style="background-image:url('${esc(url)}')"` : ''}>${url ? '' : fallback}${badge}</div>`;
export const VIDEO_BADGE = '<span class="vbadge">▶ Video</span>';

const vidBlock = (d, c) => { const src = c.u(d.vid), th = c.u(d.thumb);
  return src && c.live ? `<div class="vwrap" style="aspect-ratio:${+d.ar||4/3}"><video src="${esc(src)}" controls playsinline preload="metadata" ${th?`poster="${esc(th)}"`:''}></video>${VIDEO_BADGE}</div>` : (src || th ? pic(th, filmPic(), VIDEO_BADGE) : ''); };

/** Optional countdown: days from the page's day to an event. */
const countdown = (cd, c) => { if (!cd || !cd.on || !cd.title || !/^\d{4}-\d\d-\d\d$/.test(cd.date||'')) return '';
  const n = Math.round((parseKey(cd.date) - c.date) / 864e5); if (n < 0) return '';
  const txt = n === 0 ? 'Heute ist es soweit!' : n === 1 ? 'Noch 1 Tag' : `Noch ${n} Tage`;
  return `<div class="cdown"><b>⏳ ${txt}</b><span>bis ${esc(cd.title)}</span></div>`; };

const PH = c => ({winter:'Winterspaziergang heute', fruehling:'Endlich blüht es wieder', sommer:'Sommer im Garten', herbst:'Goldener Herbst'})[c.season];

export const T = {
 foto:{n:'Fotos des Tages', i:'camera', f:[{k:'imgs',t:'photos',l:'Fotos (bis zu 5)'},{k:'cap',t:'text',l:'Bildunterschrift',def:PH}],
  r:(v,c)=>{ const u = v.imgs.map(c.u).filter(Boolean); return (u.length ? collage(u, v.lay, v.frame) : pic('', scene(c.season))) + `<div class="mid">${esc(v.cap)}</div>`; }},
 status:{n:'Mein Status', i:'smile', f:[{k:'pick',t:'choice',l:'Spruch auswählen',opts:STATUS},{k:'own',t:'text',l:'Oder eigener Text'}],
  r:v=>`<p class="big">${esc(v.own||STATUS[v.pick])}</p>`},
 spruch:{n:'Kalenderspruch', i:'cal', f:[{k:'pick',t:'quote',l:'Spruch des Tages',opts:SPRUECHE,def:c=>(c.seed*37)%SPRUECHE.length},{k:'own',t:'text',l:'Selbst schreiben'}],
  r:(v,c)=>`<div class="row"><svg viewBox="0 0 84 84" aria-hidden="true"><rect x="4" y="10" width="76" height="70" rx="8" fill="#fff" stroke="currentColor" stroke-width="4"/><rect x="4" y="10" width="76" height="22" rx="8" fill="var(--acc)"/><text x="42" y="68" text-anchor="middle" font-size="34" font-weight="700" fill="#111" font-family="Arial">${c.date.getDate()}</text></svg><p class="quote">„${esc(v.own||SPRUECHE[v.pick])}“</p></div>`},
 lied:{n:'Lied des Tages', i:'music', f:[{k:'pick',t:'choice',l:'Lied auswählen',opts:LIEDER.map(x=>x[0]+' – '+x[1]),def:c=>c.xmas?13+c.seed%3:c.seed%13},{k:'url',t:'text',l:'Eigener YouTube-Link (optional, beginnt mit https://)'}],
  r:v=>{ const [t,a] = LIEDER[v.pick]; const u = safeYt(v.url) || ytSearch(t,a); return `<div class="row">${vinyl()}<div><div class="mid">${esc(t)}</div><div class="soft">${esc(a)}</div></div></div><a class="lnk noex" href="${esc(u)}" target="_blank" rel="noopener">▶ Auf YouTube anhören</a>`; }},
 kochen:{n:'Was esse oder koche ich heute?', i:'pot', f:[{k:'pick',t:'choice',none:true,rnd:true,l:'Gericht auswählen',opts:GERICHTE.map(g=>g[0]),def:c=>c.xmas&&c.date.getDate()>=24?10:c.seed%10},{k:'own',t:'text',l:'Oder eigenes Gericht'},{k:'img',t:'photo',l:'Foto vom Essen'}],
  r:(v,c,d)=>(d.pick==null && !d.own && !d.img) ? `<div class="addbig"><span>＋</span>Gericht hinzufügen</div>` : pic(c.u(v.img), plate(GERICHTE[v.pick][1])) + `<div class="mid">${esc(v.own||GERICHTE[v.pick][0])}</div>`},
 meme:{n:'Spruch zum Schmunzeln', i:'smile', f:[{k:'pick',t:'choice',l:'Bild auswählen',opts:MEMES.map(m=>m[0])},{k:'mm',t:'memegen',l:'Eigenes Meme'}],
  r:(v,c)=>v.mm ? pic(c.u(v.mm), '') : `<div class="meme">${M[MEMES[v.pick][1]]}<b>${esc(MEMES[v.pick][0])}</b></div>`},
 wetter:{n:'Wetter und Stimmung', i:'sun', f:[{k:'w',t:'choice',l:'Wetter heute',opts:WETTER.map(x=>x[1]),def:c=>c.season==='winter'?[1,3,4,0][c.seed%4]:[0,1,2,0][c.seed%4]},{k:'m',t:'choice',l:'Meine Stimmung',opts:STIMMUNG}],
  r:v=>`<div class="row">${W[WETTER[v.w][0]]}<div><div class="mid">${esc(WETTER[v.w][1])}</div><div class="big">${esc(STIMMUNG[v.m])}</div></div></div>`},
 video:{n:'Mein Video', i:'film', f:[{k:'vid',t:'video',l:'Video'},{k:'cap',t:'text',l:'Beschreibung',def:()=>'Kurzer Gruß vom Spaziergang'}],
  r:(v,c,d)=>{ const src = c.u(d.vid), th = c.u(d.thumb);
    return (src && c.live ? `<div class="vwrap" style="aspect-ratio:${+d.ar||4/3}"><video src="${esc(src)}" controls playsinline preload="metadata" ${th?`poster="${esc(th)}"`:''}></video>${VIDEO_BADGE}</div>` : pic(th, filmPic(), VIDEO_BADGE)) + `<div class="mid">${esc(v.cap)}</div>`; }},
 ausflug:{n:'Heute unterwegs', i:'pin', f:[{k:'where',t:'place',l:'Wo sind Sie heute? Was unternehmen Sie?',def:()=>'Heute unterwegs'},{k:'imgs',t:'photos',max:3,l:'Fotos (bis zu 3)'},{k:'vid',t:'video',max:10,l:'Kurzes Video (bis zu 10 Sekunden)'},{k:'cd',t:'countdown',l:'Countdown'}],
  r:(v,c,d)=>{ const u = v.imgs.map(c.u).filter(Boolean), vb = vidBlock(d, c);
    return `<div class="big">📍 ${esc(v.where)}</div>` + countdown(v.cd, c) + (u.length ? collage(u, v.lay, v.frame) : '') + vb + (u.length || vb ? '' : pic('', scene(c.season))); }},
 gruss:{n:'Gruß an Familie und Freunde', i:'heart', f:[{k:'to',t:'text',l:'An wen?',def:()=>'Meine Enkel'},{k:'pick',t:'choice',l:'Gruß auswählen',opts:GRUESSE},{k:'own',t:'text',l:'Oder eigener Gruß'}],
  r:v=>`<div class="soft">An: ${esc(v.to)}</div><p class="big">${esc(v.own||GRUESSE[v.pick])}</p>`},
 frueher:{n:'Früher war’s so', i:'old', f:[{k:'img',t:'photo',l:'Altes Foto'},{k:'cap',t:'text',l:'Was ist darauf zu sehen?',def:()=>'Unser erstes Auto, 1968'}],
  r:(v,c)=>`<div class="pol">${pic(c.u(v.img), sepia())}<p>${esc(v.cap)}</p></div>`},
 damals:{n:'Damals: Nachricht des Tages', i:'old', f:[{k:'ev',t:'event',l:'Ereignis'}],
  r:v=>{ const e = v.ev, n = yearsAgo(e, v.evDate); return `<div class="soft">${n > 0 ? `Vor ${n} Jahren` : 'Damals'} · ${fmtDate(e.date)}</div><p class="big">${esc(e.text)}</p><div class="soft">${e.reg === 'D' ? 'Deutschland' : 'Welt'} · ${esc(e.topic)}</div>`; }},
 nachricht:{n:'Meine Nachricht des Tages', i:'news', f:[{k:'nw',t:'news',l:'Nachricht'}],
  r:v=>{ const n = v.nw; if (!n) return `<div class="addbig"><span>＋</span>Nachricht auswählen</div>`;
    return `<p class="big">${esc(n.t)}</p>${n.s ? `<p class="mid">${esc(n.s)}</p>` : ''}<div class="soft">Quelle: tagesschau.de${n.d ? ' · ' + esc(new Date(n.d).toLocaleDateString('de-DE', {day:'numeric', month:'long'})) : ''}</div>${/^https:\/\/(www\.)?tagesschau\.de\//.test(n.u||'') ? `<a class="lnk noex" href="${esc(n.u)}" target="_blank" rel="noopener">Ganzen Artikel lesen</a>` : ''}`; }},
 gemacht:{n:'Heute habe ich hergestellt', i:'tool', f:[{k:'pick',t:'choice',none:true,l:'Wie haben Sie es hergestellt?',opts:['gebastelt','gebacken','genäht','gestrickt','gemalt','repariert','gebaut','gewerkelt']},{k:'what',t:'text',l:'Was genau? (zum Beispiel „einen Adventskranz“)',def:()=>''},{k:'imgs',t:'photos',max:3,l:'Fotos (bis zu 3)'},{k:'note',t:'text',l:'Ein Satz dazu',def:()=>''}],
  r:(v,c,d)=>{ const u = v.imgs.map(c.u).filter(Boolean); if (d.pick==null && !(d.what||'').trim() && !u.length) return `<div class="addbig"><span>＋</span>Heute habe ich hergestellt … hinzufügen</div>`;
    const verb = d.pick==null ? '' : ['gebastelt','gebacken','genäht','gestrickt','gemalt','repariert','gebaut','gewerkelt'][v.pick];
    return `<p class="big">Heute habe ich hergestellt${v.what ? ': ' + esc(v.what) : ''}</p>${verb ? `<div class="soft">(${esc(verb)})</div>` : ''}` + (u.length ? collage(u, v.lay, v.frame) : '') + (v.note ? `<div class="mid">${esc(v.note)}</div>` : ''); }},
 raetsel:{n:'Rätsel des Tages', i:'puzzle', f:[{k:'pick',t:'choice',l:'Rätsel auswählen',opts:RAETSEL.map(r=>r[0])}],
  r:v=>`<p class="mid">${esc(RAETSEL[v.pick][0])}</p><div>Lösung: <span class="flip">${esc(RAETSEL[v.pick][1])}</span></div>`},
 garten:{n:'Gartentipp', i:'leaf', f:[{k:'pick',t:'choice',l:'Tipp auswählen',opts:GARTEN,def:c=>c.date.getMonth()}],
  r:v=>`<p class="mid">${esc(GARTEN[v.pick])}</p>`},
 termin:{n:'Heute steht an', i:'clock', f:[{k:'pick',t:'choice',l:'Vorschlag',opts:TERMINE},{k:'own',t:'text',l:'Oder eigener Termin'}],
  r:v=>`<p class="big">${esc(v.own||TERMINE[v.pick])}</p>`},
 wasser:{n:'Genug getrunken?', i:'drop', f:[{k:'n',t:'choice',l:'Wie viele Gläser Wasser heute?',opts:['1 Glas','2 Gläser','3 Gläser','4 Gläser','5 Gläser','6 Gläser','7 Gläser','8 Gläser'],def:()=>3}],
  r:v=>`<div class="glasses">${Array.from({length:8},(_,i)=>glass(i<=v.n)).join('')}</div><div class="mid">${v.n+1} von 8 Gläsern</div>`},
 lesen:{n:'Lesen, Hören, Schauen', i:'book', f:[{k:'pick',t:'choice',l:'Vorschlag',opts:BUECHER},{k:'own',t:'text',l:'Oder eigener Text'}],
  r:v=>`<p class="mid">${esc(v.own||BUECHER[v.pick])}</p>`},
 tier:{n:'Mein Haustier', i:'paw', f:[{k:'img',t:'photo',l:'Foto vom Tier'},{k:'name',t:'text',l:'Name und ein Satz',def:()=>'Kater Moritz hält Mittagsschlaf'}],
  r:(v,c)=>pic(c.u(v.img), pet()) + `<div class="mid">${esc(v.name)}</div>`}
};
export const DEFAULT10 = ['status','foto','spruch','video','nachricht','lied','kochen','wetter','gruss','damals'];

/** Context for rendering one day. u(id) turns a media id into a URL. */
export function ctxFor(day, u = () => '', extra = {}) {
  const d = parseKey(day);
  return {day, date:d, seed:dayNo(d), season:season(d), xmas:isXmas(d), u: id => (id ? u(id) : ''), ...extra};
}

/** Fills every field: own input, else the suggestion of the day. */
export function resolve(slot, c, idx) {
  const t = T[slot.type], v = {}, data = slot.data || {};
  t.f.forEach((f, fi) => {
    let x = data[f.k];
    if (f.t==='choice' || f.t==='quote') {
      if (x==null || x==='') x = f.def ? f.def(c) : (c.seed*7 + idx*13 + fi*5) % f.opts.length;
      x = Math.max(0, Math.min(f.opts.length-1, +x||0));
    } else if ((f.t==='text' || f.t==='place')) x = (x||'').trim() || (f.def ? f.def(c) : '');
    else if (f.t==='photos') { x = Array.isArray(x) ? x : []; v.lay = +data.lay||0; v.frame = data.frame==null ? 0 : +data.frame; }
    else if (f.t==='countdown') x = (x && typeof x==='object') ? {on:!!x.on, title:String(x.title||'').slice(0,60), date:String(x.date||'')} : {on:false, title:'', date:''};
    else if (f.t==='memegen') x = typeof x === 'string' ? x : '';
    else if (f.t==='news') x = (x && typeof x==='object' && x.t) ? {t:String(x.t).slice(0,160), s:String(x.s||'').slice(0,300), u:String(x.u||''), d:String(x.d||'').slice(0,25)} : null;
    else if (f.t==='event') { v.evDate = c.date; x = byId(x) || pickDefault(c); }
    v[f.k] = x;
  });
  return v;
}

export function tileHTML(slot, i, c, editable) {
  const t = T[slot.type]; if (!t) return '';
  const v = resolve(slot, c, i);
  return `<div class="tile" ${editable ? `role="button" tabindex="0" data-i="${i}" aria-label="${esc(t.n)} ändern"` : ''}><div class="th">${ico(t.i)}<span>${esc(t.n)}</span></div>${editable ? `<span class="tools noex"><span class="ed">Ändern</span><button type="button" class="rm" data-rm="${i}" aria-label="${esc(t.n)} entfernen" title="Baustein entfernen">✕</button></span>` : ''}${t.r(v, c, slot.data || {})}</div>`;
}

/** Facts about a day for the calendar and summaries. */
export function facts(rec) {
  const c = ctxFor(rec.day); const out = {photos:[], video:null, videoThumb:null, status:'', quote:'', song:null, dish:'', mood:''};
  (rec.slots||[]).forEach((s, i) => { if (!T[s.type]) return; const v = resolve(s, c, i), d = s.data || {};
    if (s.type==='foto') out.photos.push(...v.imgs);
    if ((s.type==='kochen' || s.type==='frueher' || s.type==='tier') && v.img) out.photos.push(v.img);
    if (s.type==='ausflug') { out.photos.push(...v.imgs); if (d.vid && !out.video) { out.video = d.vid; out.videoThumb = d.thumb; } }
    if (s.type==='video' && d.vid) { out.video = d.vid; out.videoThumb = d.thumb; }
    if (!T[s.type]) return;
    if (s.type==='gemacht') out.photos.push(...v.imgs);
    if (s.type==='meme' && d.mm) out.photos.push(d.mm);
    if (s.type==='status') out.status = v.own || STATUS[v.pick];
    if (s.type==='spruch') out.quote = v.own || SPRUECHE[v.pick];
    if (s.type==='lied') out.song = LIEDER[v.pick];
    if (s.type==='kochen' && (d.pick!=null || d.own)) out.dish = v.own || GERICHTE[v.pick][0];
    if (s.type==='wetter') out.mood = STIMMUNG[v.m];
  });
  return out;
}

/** Short preview of one tile for small fields and the A4 sheet: {text, img}. */
export function previewOf(slot, c, i) {
  const d = slot.data || {}; let text = '', img = '';
  try { const v = resolve(slot, c, i), ty = slot.type;
    if (ty === 'foto' || ty === 'ausflug' || ty === 'gemacht') img = (v.imgs && v.imgs[0]) || '';
    if (ty === 'kochen') { img = v.img || ''; if (d.pick != null || d.own) text = v.own || GERICHTE[v.pick][0]; }
    if (ty === 'status') text = v.own || STATUS[v.pick];
    if (ty === 'spruch') text = v.own || SPRUECHE[v.pick];
    if (ty === 'lied') { const l = LIEDER[v.pick]; text = l ? l.join(' – ') : ''; }
    if (ty === 'wetter') text = STIMMUNG[v.m] || '';
    if (ty === 'gruss') text = v.own || GRUESSE[v.pick] || '';
    if (ty === 'damals' && v.ev) text = v.ev.text;
    if (ty === 'meme' && d.mm) img = d.mm;
    if (ty === 'tier' || ty === 'frueher') img = v.img || img;
  } catch (e) { /* nur Name zeigen */ }
  return {text: String(text || ''), img: typeof img === 'string' ? img : ''};
}
