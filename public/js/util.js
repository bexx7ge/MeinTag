/* Small helpers shared by all views. */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* Dates: a day is "YYYY-MM-DD" in local time. */
export const key = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const parseKey = k => { const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d); };
export const todayK = () => key(new Date());
export const shiftK = (k, n) => { const d = parseKey(k); d.setDate(d.getDate()+n); return key(d); };
export const dayNo = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const season = d => { const m = d.getMonth(); return m===11||m<2 ? 'winter' : m<5 ? 'fruehling' : m<8 ? 'sommer' : 'herbst'; };
export const isXmas = d => d.getMonth()===11 && d.getDate()<=26;
export const fmtLong = k => parseKey(k).toLocaleDateString('de-DE', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
export const fmtShort = k => parseKey(k).toLocaleDateString('de-DE', {weekday:'short', day:'numeric', month:'short'});
export const MONTHS = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
export const WD = ['Mo','Di','Mi','Do','Fr','Sa','So'];
/** Monday of the week that holds day k. */
export const weekStart = k => { const d = parseKey(k); const wd = (d.getDay()+6)%7; d.setDate(d.getDate()-wd); return key(d); };
export const weekNo = k => { const d = parseKey(k); d.setDate(d.getDate() + 3 - (d.getDay()+6)%7); const w1 = new Date(d.getFullYear(),0,4); return 1 + Math.round(((d - w1)/864e5 - 3 + (w1.getDay()+6)%7)/7); };

export const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2 6.3 20.3l1.2-6.4L2.8 9.5l6.4-.8z" fill="#f5b400" stroke="#c98a00" stroke-width="1.2" stroke-linejoin="round"/></svg>'; // der Stern der Serie

export function toast(t) {
  const e = $('#toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3000);
}

/* One bottom-sheet dialog for the whole app. */
let lastFocus = null, onClose = null;
export function openDlg(html, closeCb) {
  const ov = $('#ov'), dlg = $('#dlg');
  if (ov.classList.contains('on') && onClose) { const f = onClose; onClose = null; f(); }
  lastFocus = document.activeElement; dlg.innerHTML = html; ov.classList.add('on'); onClose = closeCb || null;
  dlg.onclick = dlg.oninput = dlg.onchange = dlg.onsubmit = null;
  dlg.scrollTop = 0;
  setTimeout(() => dlg.querySelector('button,input,a')?.focus(), 30);
  return dlg;
}
export function closeDlg() {
  const ov = $('#ov'); if (!ov.classList.contains('on')) return;
  ov.classList.remove('on'); $('#dlg').innerHTML = '';
  if (onClose) { const f = onClose; onClose = null; f(); }
  lastFocus?.focus?.();
}
export const dlgTop = (title, sub = '') => `<div class="top"><div><h2>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div><button type="button" class="x" data-close aria-label="Schließen">✕</button></div>`;

/* Saving and sharing files: share sheet on phones, download elsewhere. */
let downloads = null;
try { window.claude?.use?.('downloads')?.then(x => { downloads = x; }).catch(() => {}); } catch (e) {}
export async function shareFile(blob, name, title = 'Tagesseite') {
  try {
    const f = new File([blob], name, {type: blob.type});
    if (navigator.canShare?.({files:[f]})) { await navigator.share({files:[f], title}); return true; }
  } catch (err) { if (err?.name === 'AbortError') return true; }
  return false;
}
export async function saveFile(blob, name) {
  if (!blob) { toast('Die Datei ist nicht mehr da – bitte neu erstellen.'); return; }
  if (downloads) {
    try { await downloads.save({filename:name, data:blob}); toast('Gespeichert'); return; }
    catch (err) { try { await downloads.save({filename:name, data:new Uint8Array(await blob.arrayBuffer()), mimeType:blob.type}); toast('Gespeichert'); return; } catch (e2) {} }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('Wird gespeichert …');
}
export const canvasBlob = (cv, type = 'image/jpeg', q = .9) => new Promise(ok => cv.toBlob(ok, type, q));
export const loadImg = src => new Promise((ok, fail) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = fail; im.src = src; });
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** A day can be changed until 10:00 (Berlin) on the next morning; then it stays as it is. */
export function dayState(day) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  const bd = `${p.year}-${p.month}-${p.day}`, next = shiftK(day, 1);
  const locked = bd > next || (bd === next && Number(p.hour) >= 10);
  return {locked, grace: !locked && day < bd};
}
