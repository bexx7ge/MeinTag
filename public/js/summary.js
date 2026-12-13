/* Summaries of a week, month or year as a poster (JPG) or a booklet (PDF), drawn on canvas. */
import {fmtLong, parseKey, MONTHS, WD, loadImg, canvasBlob} from './util.js';
import {facts} from './tiles.js';
import {scene, filmPic} from './content.js';
import * as db from './db.js';

export const PAL = {
  klassik:{bg:'#ffffff', head:'#111111', card:'#f1f4f8', ink:'#111111', acc:'#0050b3', font:'Atkinson Hyperlegible'},
  siebziger:{bg:'#e9cf98', head:'#3a2210', card:'#fff3d6', ink:'#3a2210', acc:'#c4461a', font:'Shrikhand'},
  achtziger:{bg:'#170a2e', head:'#ffffff', card:'#26104a', ink:'#ffffff', acc:'#ff3ea5', font:'Bungee'},
  industrial:{bg:'#3a3c3f', head:'#ffd200', card:'#d9d9d4', ink:'#151515', acc:'#151515', font:'Oswald'},
  weihnachten:{bg:'#7c0f1f', head:'#ffffff', card:'#fffaf0', ink:'#2a1410', acc:'#1d6b3a', font:'Lobster'},
  maritim:{bg:'#0e3a63', head:'#ffffff', card:'#ffffff', ink:'#0b2742', acc:'#d62839', font:'Bree Serif'},
  blumen:{bg:'#dff0d2', head:'#1d3a12', card:'#ffffff', ink:'#1d3a12', acc:'#c2186b', font:'Pacifico'}
};
const W = 1240, H = 1754, BODY = '"Atkinson Hyperlegible", Arial, sans-serif';
const svgImg = svg => loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" ')));
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x+r, y); g.arcTo(x+w, y, x+w, y+h, r); g.arcTo(x+w, y+h, x, y+h, r); g.arcTo(x, y+h, x, y, r); g.arcTo(x, y, x+w, y, r); g.closePath(); }
function cover(g, im, x, y, w, h, r = 18) { g.save(); rr(g, x, y, w, h, r); g.clip(); const iw = im.width, ih = im.height, s = Math.max(w/iw, h/ih); g.drawImage(im, (iw-w/s)/2, (ih-h/s)/2, w/s, h/s, x, y, w, h); g.restore(); }
function wrap(g, text, x, y, maxW, lh, maxLines = 4) {
  const words = String(text).split(/\s+/); let line = '', n = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { if (n === maxLines-1) { g.fillText(line + ' …', x, y); return y + lh; } g.fillText(line, x, y); y += lh; n++; line = w; } else line = t; }
  if (line) { g.fillText(line, x, y); y += lh; } return y;
}
function badge(g, x, y, s = 1) { g.fillStyle = 'rgba(0,0,0,.72)'; rr(g, x, y, 150*s, 50*s, 12*s); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${28*s}px ${BODY}`; g.textBaseline = 'middle'; g.fillText('▶ Video', x + 16*s, y + 25*s); g.textBaseline = 'alphabetic'; }
const mkCanvas = () => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; };
const titleFont = (p, px) => `${p.font==='Atkinson Hyperlegible' || p.font==='Oswald' ? 700 : 400} ${px}px "${p.font}", ${BODY}`;

/** Picture for a day: first photo, else the video thumbnail (with badge), else null. */
async function dayPic(f) {
  const id = f.photos[0] || f.videoThumb; if (!id) return null;
  try { return {im: await loadImg(await db.mediaUrl(id)), video: !f.photos[0]}; } catch (e) { return null; }
}
const lookOf = (recs, fallback) => { const c = {}; recs.forEach(r => { c[r.look] = (c[r.look]||0) + 1; }); return Object.entries(c).sort((a,b) => b[1]-a[1])[0]?.[0] || fallback; };
const top = arr => { const c = {}; arr.filter(Boolean).forEach(x => { c[x] = (c[x]||0) + 1; }); return Object.entries(c).sort((a,b) => b[1]-a[1])[0]?.[0] || ''; };

/** One poster: kind 'woche' | 'monat' | 'jahr'. recs = day records ({day, slots, look}). */
export async function poster(kind, title, sub, recs, from, to, name, fallbackLook = 'klassik') {
  const look = lookOf(recs, fallbackLook), p = PAL[look] || PAL.klassik, cv = mkCanvas(), g = cv.getContext('2d');
  g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
  g.fillStyle = p.acc; g.fillRect(0, 0, W, 22);
  g.fillStyle = p.head; g.font = titleFont(p, 84); g.fillText(title, 70, 150);
  g.font = `700 36px ${BODY}`; g.fillText(sub, 70, 205);
  const fs = recs.map(r => ({r, f: facts(r)}));
  const nPhotos = fs.reduce((a, x) => a + x.f.photos.length, 0), nVid = fs.filter(x => x.f.video).length;
  // figures
  const stats = [[recs.length, recs.length===1?'Seite':'Seiten'], [nPhotos, nPhotos===1?'Foto':'Fotos'], [nVid, nVid===1?'Video':'Videos']];
  stats.forEach(([n, l], i) => { const x = 70 + i*370; g.fillStyle = p.card; rr(g, x, 245, 340, 130, 20); g.fill();
    g.fillStyle = p.acc; g.font = `700 64px ${BODY}`; g.fillText(String(n), x+28, 330); const nw = g.measureText(String(n)).width; g.fillStyle = p.ink; g.font = `700 30px ${BODY}`; g.fillText(l, x+28 + nw + 14, 330); });
  // grid of days
  const gx = 70, gy = 410, gw = W - 140;
  if (kind === 'woche' || kind === 'monat') {
    const days = []; for (let d = parseKey(from); d <= parseKey(to); d.setDate(d.getDate()+1)) days.push(new Date(d));
    const cols = kind === 'woche' ? 4 : 7, lead = kind === 'monat' ? (days[0].getDay()+6)%7 : 0, rows = Math.ceil((days.length + lead)/cols);
    const cw = (gw - (cols-1)*12)/cols, ch = kind === 'woche' ? 300 : Math.min(150, (800 - (rows-1)*12)/rows);
    if (kind === 'monat') { g.fillStyle = p.head; g.font = `700 26px ${BODY}`; WD.forEach((w, i) => g.fillText(w, gx + i*(cw+12) + 8, gy - 8)); }
    for (let i = 0; i < days.length; i++) {
      const k = `${days[i].getFullYear()}-${String(days[i].getMonth()+1).padStart(2,'0')}-${String(days[i].getDate()).padStart(2,'0')}`;
      const pos = i + lead, x = gx + (pos % cols)*(cw+12), y = gy + 6 + Math.floor(pos/cols)*(ch+12), it = fs.find(z => z.r.day === k);
      g.fillStyle = p.card; rr(g, x, y, cw, ch, 16); g.fill();
      if (it) { const pic = await dayPic(it.f); if (pic) { cover(g, pic.im, x, y, cw, ch, 16); if (pic.video) badge(g, x+10, y+ch-56, kind==='monat' ? .7 : 1); }
        else { g.fillStyle = p.ink; g.font = `700 ${kind==='monat'?20:28}px ${BODY}`; wrap(g, it.f.status || it.f.quote, x+12, y+(kind==='monat'?60:80), cw-24, kind==='monat'?24:34, kind==='monat'?3:5); } }
      g.fillStyle = it ? p.acc : 'rgba(127,127,127,.6)'; rr(g, x+8, y+8, kind==='monat'?46:150, kind==='monat'?36:44, 10); g.fill();
      g.fillStyle = '#fff'; g.font = `700 ${kind==='monat'?24:26}px ${BODY}`; g.fillText(kind==='monat' ? String(days[i].getDate()) : `${WD[(days[i].getDay()+6)%7]} ${days[i].getDate()}.`, x+16, y+(kind==='monat'?34:38));
    }
  } else {
    const cw = (gw - 2*16)/3, ch = 250;
    for (let m = 0; m < 12; m++) { const x = gx + (m%3)*(cw+16), y = gy + Math.floor(m/3)*(ch+16);
      const mr = fs.filter(z => parseKey(z.r.day).getMonth() === m);
      g.fillStyle = p.card; rr(g, x, y, cw, ch, 18); g.fill();
      const withPic = mr.find(z => z.f.photos.length || z.f.videoThumb);
      if (withPic) { const pic = await dayPic(withPic.f); if (pic) { cover(g, pic.im, x, y, cw, ch, 18); g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, x, y+ch-70, cw, 70, 0); g.fill(); } }
      g.fillStyle = withPic ? '#fff' : p.ink; g.font = `700 34px ${BODY}`; g.fillText(MONTHS[m], x+18, y+ch-26);
      g.font = `700 24px ${BODY}`; g.fillText(`${mr.length} ${mr.length===1?'Seite':'Seiten'}`, x+18, y+ (withPic ? ch-80 : 50));
    }
  }
  // highlights
  const song = top(fs.map(x => x.f.song && x.f.song.join(' – '))), dish = top(fs.map(x => x.f.dish)), mood = top(fs.map(x => x.f.mood));
  const quote = fs.map(x => x.f.quote).filter(Boolean).slice(-1)[0] || '';
  const hl = [['Lieblingslied', song], ['Am häufigsten gekocht', dish], ['Meistens', mood ? 'Stimmung: ' + mood : ''], ['Spruch', quote ? `„${quote}“` : '']].filter(x => x[1]);
  let y = H - 120 - hl.length*92; g.fillStyle = p.card; rr(g, 70, y - 60, W-140, hl.length*92 + 40, 22); g.fill();
  hl.forEach(([l, v]) => { g.fillStyle = p.acc; g.font = `700 26px ${BODY}`; g.fillText(l, 100, y); g.fillStyle = p.ink; g.font = `700 32px ${BODY}`; wrap(g, v, 100, y + 40, W-200, 36, 1); y += 92; });
  g.fillStyle = p.head; g.font = `700 24px ${BODY}`; g.fillText(`${name ? name + ' · ' : ''}MeinTag`, 70, H - 40);
  return cv;
}

/** One page per day for the PDF. */
export async function dayCard(r, name) {
  const p = PAL[r.look] || PAL.klassik, f = facts(r), cv = mkCanvas(), g = cv.getContext('2d');
  g.fillStyle = p.bg; g.fillRect(0, 0, W, H); g.fillStyle = p.acc; g.fillRect(0, 0, W, 22);
  g.fillStyle = p.head; g.font = titleFont(p, 64); g.fillText(name ? `${name}s Tag` : 'Mein Tag', 70, 130);
  g.font = `700 36px ${BODY}`; g.fillText(fmtLong(r.day), 70, 185);
  const x = 70, y = 230, w = W-140, h = 760;
  const ids = f.photos.slice(0, 5);
  try {
    if (ids.length) { const ims = await Promise.all(ids.map(async id => loadImg(await db.mediaUrl(id))));
      const n = ims.length, big = n === 1 ? [[0,0,1,1]] : n === 2 ? [[0,0,.5,1],[.5,0,.5,1]] : n === 3 ? [[0,0,.6,1],[.6,0,.4,.5],[.6,.5,.4,.5]] : n === 4 ? [[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]] : [[0,0,.5,.55],[.5,0,.5,.55],[0,.55,1/3,.45],[1/3,.55,1/3,.45],[2/3,.55,1/3,.45]];
      big.forEach(([bx,by,bw,bh], i) => cover(g, ims[i], x + bx*w + 6, y + by*h + 6, bw*w - 12, bh*h - 12, 16)); }
    else if (f.videoThumb) { cover(g, await loadImg(await db.mediaUrl(f.videoThumb)), x, y, w, h, 22); badge(g, x+24, y+h-80, 1.3); }
    else cover(g, await svgImg(scene(({0:'winter',1:'winter',2:'fruehling',3:'fruehling',4:'fruehling',5:'sommer',6:'sommer',7:'sommer',8:'herbst',9:'herbst',10:'herbst',11:'winter'})[parseKey(r.day).getMonth()])), x, y, w, h, 22);
  } catch (e) {}
  let ty = y + h + 50; g.fillStyle = p.card; rr(g, x, ty, w, H - ty - 80, 24); g.fill(); ty += 70;
  const line = (label, text, size = 38, lines = 2) => { if (!text) return; g.fillStyle = p.acc; g.font = `700 26px ${BODY}`; g.fillText(label, x+36, ty); ty += size + 8; g.fillStyle = p.ink; g.font = `700 ${size}px ${BODY}`; ty = wrap(g, text, x+36, ty, w-72, size*1.2, lines) + 18; };
  line('Status', f.status, 48, 2); line('Kalenderspruch', f.quote ? `„${f.quote}“` : '', 34, 3);
  line('Lied des Tages', f.song ? f.song.join(' – ') : '', 32, 1); line('Gekocht', f.dish, 32, 1); line('Stimmung', f.mood, 32, 1);
  g.fillStyle = p.head; g.font = `700 24px ${BODY}`; g.fillText('MeinTag', 70, H - 30);
  return cv;
}

/** Builds a PDF from canvases (A4 portrait). */
export async function pdfFrom(canvases, onProg) {
  const {jsPDF} = window.jspdf; const doc = new jsPDF({unit:'mm', format:'a4', compress:true});
  for (let i = 0; i < canvases.length; i++) { if (i) doc.addPage(); const cv = await canvases[i]();
    doc.addImage(cv.toDataURL('image/jpeg', .85), 'JPEG', 0, 0, 210, 297, undefined, 'FAST'); onProg?.((i+1)/canvases.length); }
  return doc.output('blob');
}
export {canvasBlob};
