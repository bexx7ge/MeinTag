/* Photos, collages, video thumbnails, video captions with music, and short video recordings. */
import {TRACKS, renderTrack} from './music.js';
import {$, esc, toast, openDlg, closeDlg, dlgTop, canvasBlob, loadImg, parseKey} from './util.js';
import {M, W} from './content.js';
import {rects, layoutFor, FRAMES} from './tiles.js';

/** Shrinks a photo to at most `max` px and returns a JPEG blob. */
export function shrink(file, max = 1280) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = async () => { const r = Math.min(1, max/Math.max(img.width, img.height)); const cv = document.createElement('canvas');
      cv.width = Math.round(img.width*r); cv.height = Math.round(img.height*r); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); ok(await canvasBlob(cv, 'image/jpeg', .85)); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('Bild')); }; img.src = url;
  });
}

export async function collageCanvas(urls, lay, frame, accent = '#0050b3') {
  const Wd = 1600, Ht = 1200, cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d');
  const F = FRAMES[frame] || FRAMES[0]; let col = F[1]; if (col && col.startsWith('var')) col = accent;
  g.fillStyle = col || '#ffffff'; g.fillRect(0, 0, Wd, Ht);
  const rs = rects(layoutFor(urls.length, lay), !!F[1]);
  for (let i = 0; i < rs.length && i < urls.length; i++) { const r = rs[i]; const im = await loadImg(urls[i]); drawCover(g, im, r.l/100*Wd, r.t/100*Ht, r.w/100*Wd, r.h/100*Ht); }
  return cv;
}
export function drawCover(g, im, x, y, w, h) {
  const iw = im.videoWidth || im.width, ih = im.videoHeight || im.height, s = Math.max(w/iw, h/ih), sw = w/s, sh = h/s;
  g.drawImage(im, (iw-sw)/2, (ih-sh)/2, sw, sh, x, y, w, h);
}

/** Grabs a frame (with optional caption overlay) as a JPEG thumbnail. */
export function videoThumb(src, st, day) {
  return new Promise((ok, fail) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
    const t = setTimeout(() => fail(new Error('timeout')), 10000);
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2)/3); };
    v.onseeked = async () => { v.onseeked = null; clearTimeout(t);
      const r = Math.min(1, 900/Math.max(v.videoWidth, v.videoHeight)); const cv = document.createElement('canvas');
      cv.width = Math.round(v.videoWidth*r); cv.height = Math.round(v.videoHeight*r); const g = cv.getContext('2d'); g.drawImage(v, 0, 0, cv.width, cv.height);
      if (st) { const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; await drawOverlay(o, st, day); g.drawImage(o, 0, 0); }
      ok({blob: await canvasBlob(cv, 'image/jpeg', .82), ar: (v.videoWidth/v.videoHeight) || 4/3, dur: v.duration}); };
    v.onerror = () => { clearTimeout(t); fail(new Error('video')); };
  });
}
export function videoDuration(src) {
  return new Promise(ok => { const v = document.createElement('video'); v.preload = 'metadata'; v.src = src;
    v.onloadedmetadata = () => { if (v.duration === Infinity) { v.currentTime = 1e9; v.ontimeupdate = () => { v.ontimeupdate = null; ok(v.duration); }; } else ok(v.duration); };
    v.onerror = () => ok(NaN); });
}

/* ---------- Captions on videos ---------- */
export const TEXTS = ['Schaut mal!','Grüße aus dem Garten!','Guten Morgen!','Frohe Weihnachten!','Alles Gute!','Das war ein schöner Tag!'];
export const STICK = ['heart','star','cake','cup','cloud','moon','sofa','clock','sonnig','schnee'];
const stickSvg = k => (M[k]||W[k]).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" ');
const STIMG = {};
const stickImg = k => STIMG[k] || (STIMG[k] = loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(stickSvg(k))));
/* Public-domain melodies as [midi note, beats], tempo in bpm. */
export const MEL = [
  ['Keine Musik', null, 0],
  ['Ode an die Freude (Beethoven)', [[64,1],[64,1],[65,1],[67,1],[67,1],[65,1],[64,1],[62,1],[60,1],[60,1],[62,1],[64,1],[64,1.5],[62,.5],[62,2],[64,1],[64,1],[65,1],[67,1],[67,1],[65,1],[64,1],[62,1],[60,1],[60,1],[62,1],[64,1],[62,1.5],[60,.5],[60,2]], 112],
  ['Alle meine Entchen', [[60,1],[62,1],[64,1],[65,1],[67,2],[67,2],[69,1],[69,1],[69,1],[69,1],[67,4],[69,1],[69,1],[69,1],[69,1],[67,4],[65,1],[65,1],[65,1],[65,1],[64,2],[64,2],[62,1],[62,1],[62,1],[62,1],[60,4]], 150],
  ['Hänschen klein', [[67,1],[64,1],[64,2],[65,1],[62,1],[62,2],[60,1],[62,1],[64,1],[65,1],[67,1],[67,1],[67,2],[67,1],[64,1],[64,2],[65,1],[62,1],[62,2],[60,1],[64,1],[67,1],[67,1],[60,4]], 140],
  ['Bruder Jakob', [[60,1],[62,1],[64,1],[60,1],[60,1],[62,1],[64,1],[60,1],[64,1],[65,1],[67,2],[64,1],[65,1],[67,2],[67,.5],[69,.5],[67,.5],[65,.5],[64,1],[60,1],[67,.5],[69,.5],[67,.5],[65,.5],[64,1],[60,1],[60,1],[55,1],[60,2],[60,1],[55,1],[60,2]], 120],
  ['O Tannenbaum', [[62,1],[67,.75],[67,.25],[67,1.5],[69,.5],[71,.75],[71,.25],[71,1.5],[71,.5],[69,.5],[71,.5],[72,1],[66,1],[69,1],[67,2]], 90],
  ['Morgen kommt der Weihnachtsmann', [[60,1],[60,1],[67,1],[67,1],[69,1],[69,1],[67,2],[65,1],[65,1],[64,1],[64,1],[62,1],[62,1],[60,2],[67,1],[67,1],[65,1],[65,1],[64,1],[64,1],[62,2],[67,1],[67,1],[65,1],[65,1],[64,1],[64,1],[62,2],[60,1],[60,1],[67,1],[67,1],[69,1],[69,1],[67,2],[65,1],[65,1],[64,1],[64,1],[62,1],[62,1],[60,2]], 130],
  ['Für Elise (Anfang, Beethoven)', [[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1.5],[60,.5],[64,.5],[69,.5],[71,1.5],[64,.5],[68,.5],[71,.5],[72,1.5],[64,.5],[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1.5],[60,.5],[64,.5],[69,.5],[71,1.5],[64,.5],[72,.5],[71,.5],[69,2]], 130]
];
// Stücke, die MeinTag selbst erzeugt (Pop, Rock, Schlager …), werden hinten angehängt: [Name, null, 0, Kennung]
TRACKS.forEach(t => MEL.push([t.n, null, 0, t.id]));
/** How the music is grouped in the pickers (indices into MEL). */
export const MEL_GROUPS = (() => { const g = [['Kinderlieder', [2, 3, 4]], ['Weihnachten', [5, 6]], ['Klassik', [1, 7]]];
  for (const name of ['Pop', 'Rock und Oldies', 'Schlager', 'Entspannt', 'Weihnachten']) { const ids = MEL.map((m, i) => m[3] && TRACKS.find(t => t.id === m[3]).g === name ? i : -1).filter(i => i >= 0);
    const ex = g.find(x => x[0] === name); if (ex) ex[1].push(...ids); else g.push([name, ids]); }
  return g; })();
export function playMelody(ac, dest, idx, start, dur) {
  const m = MEL[idx]; if (m && m[3]) return renderTrack(ac, dest, m[3], start, dur);
  if (!m || !m[1]) return () => {};
  const beat = 60/m[2], oscs = []; let t = start;
  while (t < start + dur) {
    for (const [n, b] of m[1]) { if (t >= start + dur) break;
      const o = ac.createOscillator(), gn = ac.createGain(); o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((n-69)/12);
      const len = b*beat; gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(.22, t+.02); gn.gain.setValueAtTime(.22, t+len*.75); gn.gain.linearRampToValueAtTime(0, t+len*.95);
      o.connect(gn); gn.connect(dest); o.start(t); o.stop(t+len); oscs.push(o); t += len; }
    t += beat;
  }
  return () => oscs.forEach(o => { try { o.stop(); } catch (e) {} });
}
const vText = st => (st.own||'').trim() || (st.text >= 0 ? TEXTS[st.text] : '');
export async function drawOverlay(cv, st, day) {
  const g = cv.getContext('2d'), Wd = cv.width, Ht = cv.height, base = Math.min(Wd, Ht), txt = vText(st);
  const slots = st.pos==='oben' ? [[.78,.72],[.02,.42],[.78,.42]] : [[.78,.04],[.02,.36],[.78,.36]];
  const ims = await Promise.all((st.stickers||[]).slice(0,3).map(k => stickImg(k).catch(() => null)));
  g.clearRect(0, 0, Wd, Ht);
  ims.forEach((im, i) => { if (im) g.drawImage(im, slots[i][0]*Wd, slots[i][1]*Ht, base*.2, base*.2); });
  if (txt) {
    const fs = Math.round(base*.085); g.font = `700 ${fs}px "Atkinson Hyperlegible", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top';
    const lines = []; let ln = '';
    for (const w of txt.split(/\s+/)) { const t = ln ? ln+' '+w : w; if (g.measureText(t).width > Wd*.84 && ln) { lines.push(ln); ln = w; } else ln = t; }
    if (ln) lines.push(ln);
    const lh = fs*1.2, bh = lines.length*lh + fs*.6, y = st.pos==='oben' ? Ht*.05 : Ht - bh - Ht*.05;
    g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(Wd*.05, y, Wd*.9, bh); g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, Wd/2, y + fs*.3 + i*lh));
  }
  if (st.date && day) {
    const fs = Math.round(base*.05); g.font = `700 ${fs}px "Atkinson Hyperlegible", Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
    const d = parseKey(day).toLocaleDateString('de-DE', {weekday:'short', day:'numeric', month:'long'}); const w = g.measureText(d).width + fs;
    const y = st.pos==='oben' ? Ht - fs*1.6 - Ht*.04 : Ht*.04;
    g.fillStyle = 'rgba(255,191,0,.95)'; g.fillRect(Wd*.04, y, w, fs*1.6); g.fillStyle = '#111'; g.fillText(d, Wd*.04 + fs/2, y + fs*.3);
  }
}

/** Re-records the video with captions and music into a new file (max 30 s). */
export async function burn(src, st, ac, day, onProg) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('unsupported');
  const v = document.createElement('video'); v.src = src; v.playsInline = true; v.preload = 'auto';
  await new Promise((ok, fail) => { v.onloadedmetadata = ok; v.onerror = fail; });
  const r = Math.min(1, 720/Math.max(v.videoWidth, v.videoHeight)); const Wd = Math.round(v.videoWidth*r/2)*2, Ht = Math.round(v.videoHeight*r/2)*2;
  const cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; const g = cv.getContext('2d');
  const ov = document.createElement('canvas'); ov.width = Wd; ov.height = Ht; await drawOverlay(ov, st, day);
  const tracks = [...cv.captureStream(30).getVideoTracks()]; let stopMel = () => {};
  const dur = Math.min(30, isFinite(v.duration) ? v.duration : 30);
  if (ac) { const dest = ac.createMediaStreamDestination();
    if (st.keep) { try { ac.createMediaElementSource(v).connect(dest); } catch (e) { v.muted = true; } } else v.muted = true;
    stopMel = playMelody(ac, dest, st.music, ac.currentTime + .15, dur); tracks.push(...dest.stream.getAudioTracks()); }
  else v.muted = true;
  const rec = recorder(new MediaStream(tracks));
  const chunks = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise(ok => { rec.onstop = ok; });
  rec.start(250); await v.play();
  await new Promise(ok => { const step = () => { g.drawImage(v, 0, 0, Wd, Ht); g.drawImage(ov, 0, 0); onProg(Math.min(1, v.currentTime/dur));
    if (v.ended || v.currentTime >= dur) ok(); else requestAnimationFrame(step); }; step(); setTimeout(ok, (dur+5)*1000); });
  v.pause(); stopMel(); rec.stop(); await done; if (ac) ac.close().catch(() => {});
  if (!chunks.length) throw new Error('empty');
  return new Blob(chunks, {type: rec.mimeType || 'video/webm'});
}
function recorder(stream) {
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  return new MediaRecorder(stream, mime ? {mimeType:mime, videoBitsPerSecond:2500000} : undefined);
}

/* ---------- Short video message (video reply), max `max` seconds ---------- */
/** Opens the recorder. Resolves with {blob, thumb, dur} or null when cancelled. */
export function recordVideo(max = 10, title = 'Video-Antwort aufnehmen') {
  return new Promise(resolve => {
    let stream = null, rec = null, timer = null, result = null, left = max, again = false;
    const stopAll = () => { clearInterval(timer); try { rec?.state === 'recording' && rec.stop(); } catch (e) {} stream?.getTracks().forEach(t => t.stop()); stream = null; };
    const dlg = openDlg(`${dlgTop(title, `Höchstens ${max} Sekunden. Die Aufnahme stoppt von selbst.`)}
      <div class="rec"><video id="rv" playsinline muted autoplay></video><div class="count" id="rc">${max}</div></div>
      <div class="foot" id="rbtns"><button type="button" class="btn2 rd" data-start>● Aufnahme starten</button></div>
      <h3>Oder ein fertiges Video wählen</h3><div class="up"><label>Video aus der Galerie<input type="file" accept="video/*" capture="user" data-file></label></div>`,
      () => { stopAll(); if (!again) resolve(result); });
    const rv = $('#rv'), rc = $('#rc'), btns = $('#rbtns');
    const showDone = async (blob, src) => {
      const dur = await videoDuration(src);
      if (dur > max + .6) { toast(`Das Video ist ${Math.round(dur)} Sekunden lang. Bitte höchstens ${max} Sekunden.`); return; }
      let thumb = null; try { thumb = (await videoThumb(src)).blob; } catch (e) {}
      rv.srcObject = null; rv.src = src; rv.muted = false; rv.controls = true; rc.textContent = '';
      btns.innerHTML = `<button type="button" class="btn2 gr" data-again>Nochmal</button><button type="button" class="btn2" data-send>Senden</button>`;
      dlg._res = {blob, thumb, dur: Math.min(dur || max, max)};
    };
    (async () => { try { stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user', width:{ideal:720}}, audio:true}); rv.srcObject = stream; }
      catch (e) { $('[data-start]', dlg)?.remove(); rc.textContent = ''; rv.replaceWith(Object.assign(document.createElement('p'), {className:'warn', textContent:'Die Kamera lässt sich hier nicht öffnen. Bitte unten ein Video wählen – auf dem Handy öffnet sich dabei die Kamera.'})); } })();
    dlg.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-close')) return closeDlg();
      if (b.hasAttribute('data-start') && stream) {
        const chunks = []; rec = recorder(stream); rec.ondataavailable = ev => { if (ev.data.size) chunks.push(ev.data); };
        rec.onstop = () => { const blob = new Blob(chunks, {type: rec.mimeType || 'video/webm'}); stream?.getTracks().forEach(t => t.stop()); stream = null; showDone(blob, URL.createObjectURL(blob)); };
        rec.start(250); left = max; rc.textContent = left; rc.classList.add('on');
        btns.innerHTML = `<button type="button" class="btn2 rd" data-stop>■ Stopp</button>`;
        timer = setInterval(() => { left--; rc.textContent = left; if (left <= 0) { clearInterval(timer); rec.state === 'recording' && rec.stop(); } }, 1000);
      }
      if (b.hasAttribute('data-stop')) { clearInterval(timer); rec?.state === 'recording' && rec.stop(); rc.classList.remove('on'); }
      if (b.hasAttribute('data-again')) { again = true; closeDlg(); recordVideo(max, title).then(resolve); }
      if (b.hasAttribute('data-send')) { result = dlg._res; closeDlg(); }
    };
    dlg.onchange = e => { const f = e.target.files?.[0]; if (!f) return; stopAll(); $('[data-start]', dlg)?.remove(); showDone(f, URL.createObjectURL(f)); };
  });
}
