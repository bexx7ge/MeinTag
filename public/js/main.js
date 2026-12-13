/* MeinTag – start, navigation between the four areas, design and text size. */
import {$, $$, toast, todayK, FLAME} from './util.js';
import {LOOKS} from './content.js';
import * as db from './db.js';
import {S, loadSettings, saveSettings, onDaySaved} from './store.js';
import {initPage, renderPage, setDay, setLook} from './page.js';
import {demoSocial, setSocial, social, renderFamily} from './social.js';
import {initCalendar, renderCalendar} from './calendar.js';
import {renderSettings} from './settings.js';
import {renderFriends} from './friends.js';

const SIZES = [['Normal','18px'],['Groß','21px'],['Sehr groß','25px']];
// Clips laufen erst nach dem Antippen, direkt von YouTube (offizieller Einbettungs-Player, nichts wird bei uns gespeichert)
document.addEventListener('click', e => { const b = e.target.closest('[data-yt]'); if (!b) return; e.preventDefault(); e.stopPropagation();
  const f = document.createElement('iframe'); f.className = 'ytf'; f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1&rel=0&playsinline=1`;
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Clip';
  b.replaceWith(f); }, true);
const VIEWS = {heute:'#vHeute', familie:'#vFam', freunde:'#vFr', kalender:'#vCal', einstellungen:'#vSet'};
let swRegP = null;

function applySize() { document.documentElement.style.setProperty('--fs', SIZES[S.size][1]); $('#sizeL').textContent = SIZES[S.size][0]; }
async function applyLook(look) { await setLook(look); $('#app').dataset.look = look; await saveSettings(); }

async function show(view) {
  if (!VIEWS[view]) view = 'heute';
  S.tab = view; saveSettings();
  $$('.view').forEach(v => v.classList.toggle('on', v.matches(VIEWS[view])));
  $$('.nav button').forEach(b => b.classList.toggle('sel', b.dataset.go === view));
  $('#bShare').classList.toggle('hide', view !== 'heute');
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  window.scrollTo(0, 0);
  if (view === 'heute') await renderPage();
  if (view === 'familie') await renderFamily($('#vFam'), todayK());
  if (view === 'freunde') await renderFriends($('#vFr'));
  if (view === 'kalender') await renderCalendar($('#vCal'));
  if (view === 'einstellungen') await renderSettings($('#vSet'), {applyLook, swReg: () => swRegP});
  updateFlame();
}
async function updateFlame() { try { const f = await social.streak(); $('#navFlame').innerHTML = `<span class="flame ${f.s==='off'?'off':''}">${FLAME}</span>`; $('#navFlame').title = `Stern: ${f.n} Tage`; } catch (e) {} }

async function boot() {
  await loadSettings(); applySize(); $('#app').dataset.look = S.look;
  db.persist();
  setSocial(demoSocial(() => S.name));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    swRegP = navigator.serviceWorker.register('sw.js').catch(() => null);
  }
  // Is the MeinTag server there? (Only when the app is opened from the published address.)
  const hello = await fetch('/api/hello', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).catch(() => 'offline');
  if (hello && hello !== 'offline' && hello.app === 'meintag' || (hello === 'offline' && await db.get('kv', 'cloud').catch(() => false))) {
    try { const {connect} = await import('./cloud.js'); const c = await connect(hello, () => S.name, n => { S.name = n; saveSettings(); }); setSocial(c); onDaySaved((day, rec) => { if (rec.published) c.syncDay(day, rec); }); }
    catch (e) { console.warn(e); toast('Der Server ist gerade nicht erreichbar – MeinTag läuft trotzdem.'); }
  }
  initPage();
  initCalendar(day => { setDay(day); show('heute'); });
  $$('.nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));
  $('#bLook').addEventListener('click', async () => { const i = LOOKS.findIndex(l => l[0] === S.look), n = LOOKS[(i+1) % LOOKS.length]; await applyLook(n[0]); toast('Design: ' + n[1]); });
  $('#bSize').addEventListener('click', () => { S.size = (S.size+1) % SIZES.length; applySize(); saveSettings(); });
  $('#ov').addEventListener('click', e => { if (e.target.id === 'ov') import('./util.js').then(u => u.closeDlg()); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') import('./util.js').then(u => u.closeDlg()); });
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  if (!S.setupDone && new Date().getMonth() === 11) { S.look = 'weihnachten'; }
  S.setupDone = true;
  await show(location.hash.slice(1) || 'heute');
}
boot();
