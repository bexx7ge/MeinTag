/* MeinTag – start, navigation between the four areas, design and text size. */
import {$, $$, toast, todayK, FLAME} from './util.js';
import {LOOKS} from './content.js';
import * as db from './db.js';
import {S, loadSettings, saveSettings, onDaySaved} from './store.js';
import {initPage, renderPage, setDay, setLook} from './page.js';
import {demoSocial, setSocial, social, renderFamily, famBadge, rxBadge, rxJump} from './social.js';
import {initCalendar, renderCalendar} from './calendar.js';
import {renderSettings} from './settings.js';
import {renderFriends} from './friends.js';
import {renderChat, chatBadge} from './chat.js';
import {openCheckin, renderBar, maybeOffer, renderFeedCard} from './checkin.js';

const SIZES = [['Normal','18px'],['Groß','21px'],['Sehr groß','25px']];
const VIEWS = {heute:'#vHeute', familie:'#vFam', freunde:'#vFr', chat:'#vChat', kalender:'#vCal', einstellungen:'#vSet'};
let swRegP = null;

function applySize() { document.documentElement.style.setProperty('--fs', SIZES[S.size][1]); $('#sizeL').textContent = SIZES[S.size][0]; }
async function applyLook(look) { await setLook(look); $('#app').dataset.look = look; await saveSettings(); }

async function show(view) {
  const arg = view.split('/')[1] || ''; view = view.split('/')[0];
  if (view === 'wiegehts') { view = 'heute'; setTimeout(openCheckin, 400); }
  if (!VIEWS[view]) view = 'heute';
  S.tab = view === 'chat' ? 'heute' : view; saveSettings();
  $$('.view').forEach(v => v.classList.toggle('on', v.matches(VIEWS[view])));
  $$('.nav button').forEach(b => b.classList.toggle('sel', b.dataset.go === view));
  $('#bShare').classList.toggle('hide', view !== 'heute');
  const hh = '#' + view + (view === 'chat' && arg ? '/' + arg : ''); if (location.hash !== hh) history.replaceState(null, '', hh);
  window.scrollTo(0, 0);
  if (view === 'heute') { await renderPage(); renderBar(); if (/^t\d+$/.test(arg)) setTimeout(() => rxJump(+arg.slice(1)), 1200); }
  if (view === 'familie') { await renderFamily($('#vFam'), todayK(), arg); renderFeedCard($('#vFam')); }
  if (view === 'freunde') await renderFriends($('#vFr'));
  if (view === 'chat') await renderChat($('#vChat'), arg);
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
  const navH = () => document.documentElement.style.setProperty('--navh', ($('.nav')?.offsetHeight || 100) + 'px'); navH(); addEventListener('resize', navH); addEventListener('orientationchange', navH);
  initPage(); chatBadge(); famBadge(); rxBadge(); setTimeout(async () => { try { if (social?.mode === 'cloud' && 'Notification' in window && Notification.permission === 'granted') await social.enablePush(await swRegP); } catch (e) {} }, 6000); setTimeout(maybeOffer, 3000);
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
