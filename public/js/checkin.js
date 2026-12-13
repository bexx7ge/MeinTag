/* "Wie geht es Ihnen?": a daily question, answered with one tap. Everything is optional and starts switched off.
   Only the people the person ticks themselves receive the answer. */
import {$, esc, toast, openDlg, closeDlg, dlgTop} from './util.js';
import {social} from './social.js';
import {avatarHTML} from './avatar.js';
import {S} from './store.js';

const cloud = () => social?.mode === 'cloud' && social.checkin;
const FACES = [['😊', 'Gut'], ['😐', 'Geht so'], ['😟', 'Nicht so gut']];
const hh = h => String(h).padStart(2, '0') + ':00';

/** The big three-smiley question. */
export async function openCheckin() {
  if (!cloud()) return;
  let st; try { st = await social.checkin(); } catch (e) { return toast('Das hat gerade nicht geklappt.'); }
  const names = await recipients(st.to);
  const to = names.length ? `${names.join(' und ')} ${names.length > 1 ? 'bekommen' : 'bekommt'} Ihre Antwort.` : 'Niemand bekommt Ihre Antwort. Das können Sie in den Einstellungen ändern.';
  const ask = () => `${dlgTop('Wie geht es Ihnen heute?')}<div class="faces">${FACES.map((f, i) => `<button type="button" class="face" data-mood="${i + 1}"><i>${f[0]}</i>${f[1]}</button>`).join('')}</div><p class="soft">${esc(to)}</p>`;
  const thanks = m => `${dlgTop('Danke!')}<p class="center" style="font-size:4em;margin:0">${FACES[m - 1][0]}</p><p class="center"><b>${esc(names.length ? `${names.join(' und ')} ${names.length > 1 ? 'wissen' : 'weiß'} Bescheid.` : 'Niemand bekommt Ihre Antwort.')}</b></p><div class="foot"><button type="button" class="btn2 gr" data-again>Ändern</button><button type="button" class="btn2" data-close>Fertig</button></div>`;
  const dlg = openDlg(st.today ? thanks(st.today) : ask());
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    if (b.hasAttribute('data-again')) { dlg.innerHTML = ask(); return; }
    if (b.dataset.mood) { try { await social.checkinAnswer(+b.dataset.mood); dlg.innerHTML = thanks(+b.dataset.mood); renderBar(); } catch (err) { toast('Das hat nicht geklappt. Bitte noch einmal versuchen.'); } } };
}
async function recipients(ids) { try { const c = await social.contacts(); return ids.map(i => c.find(x => x.id === i)?.name).filter(Boolean); } catch (e) { return []; } }

/** Card on "Meine Seite" while today's question is still open. */
export async function renderBar() {
  const el = $('#ciBar'); if (!el) return; el.innerHTML = '';
  if (!cloud()) return;
  try { const st = await social.checkin(); if (!st.cfg.on || st.today || new Date().getHours() < st.cfg.hour) return;
    el.innerHTML = `<button type="button" class="cibtn">😊 Wie geht es Ihnen heute? <span>Hier antworten</span></button>`; el.onclick = () => openCheckin(); } catch (e) {}
}

/** A suggestion prepared by a relative: it only becomes active when the person says yes. */
export async function maybeOffer() {
  if (!cloud()) return;
  let st; try { st = await social.checkin(); } catch (e) { return; }
  if (!st.offer || st.cfg.on) return;
  const o = st.offer, dlg = openDlg(`${dlgTop('Möchten Sie jeden Tag erinnert werden?')}<p><b>${esc(o.byName || 'Jemand')}</b> schlägt vor: Jeden Tag um <b>${hh(o.hour)}</b> kommt eine Meldung „Wie geht es Ihnen?“. Sie tippen auf Gut, Geht so oder Nicht so gut. <b>${esc(o.byName || 'Die Person')}</b> bekommt Ihre Antwort. Sonst niemand.</p><p class="soft">Sie können das jederzeit in den Einstellungen ändern oder ausschalten.</p><div class="foot"><button type="button" class="btn2 gr" data-no>Nein danke</button><button type="button" class="btn2" data-yes>Ja, gerne</button></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) return closeDlg();
    try { if (b.hasAttribute('data-yes')) { await social.checkinSet({on: true, hour: o.hour, to: [o.by]}); toast('Eingeschaltet. Details finden Sie in den Einstellungen.'); } await social.setPushPrefs({checkinOffer: null}); } catch (err) { toast('Das hat nicht geklappt.'); }
    closeDlg(); renderBar(); };
}

/** "Wie geht es …?" in the stars view: only people who chose me and answered today. */
export async function renderFeedCard(root) {
  if (!cloud()) return; let list = []; try { list = await social.checkinFeed(); } catch (e) { return; }
  if (!list.length) return;
  const el = document.createElement('div'); el.className = 'set cifeed';
  el.innerHTML = `<h2>Wie geht es …?</h2><ul class="clist">${list.map(p => `<li><div class="row">${avatarHTML({avatar: social.chatUrl(p.avatar), shape: p.shape, name: p.name})}<span><b>${esc(p.name)}</b></span></div><span class="cface" title="${FACES[p.mood - 1][1]}">${FACES[p.mood - 1][0]}</span></li>`).join('')}</ul>`;
  root.prepend(el);
}

/** Settings block. */
export async function renderCheckinSettings(el) {
  if (!el || !cloud()) return;
  let st, people = []; try { [st, people] = [await social.checkin(), await social.contacts()]; } catch (e) { el.innerHTML = ''; return; }
  const c = st.cfg, to = new Set(st.to), save = async b => { try { await social.checkinSet(b); } catch (e) { toast('Das hat nicht geklappt.'); } return renderCheckinSettings(el); };
  el.innerHTML = `<h2>Tägliche Frage „Wie geht es Ihnen?“</h2><p>Sie bekommen jeden Tag eine Meldung und sagen mit einem Tipp, wie es Ihnen geht. Das ist freiwillig.</p>
    <div class="up"><button type="button" class="btn2 ${c.on ? 'ok2' : 'gr'}" data-ci-on="${c.on ? 0 : 1}">${c.on ? '✓ An' : 'Aus – einschalten'}</button></div>
    ${c.on ? `<h3>Um wie viel Uhr?</h3><div class="up center"><button type="button" class="btn2 gr" data-ci-h="-1" aria-label="Eine Stunde früher">−</button><span class="bigtime">${hh(c.hour)}</span><button type="button" class="btn2 gr" data-ci-h="1" aria-label="Eine Stunde später">+</button></div>
    <h3>Wer bekommt meine Antwort?</h3><p class="soft">Nur die Personen, die Sie abhaken. Sonst niemand, auch nicht der Ersteller.</p>
    <div class="ch">${people.map(p => `<button type="button" data-ci-to="${esc(p.id)}" class="${to.has(p.id) ? 'sel' : ''}">${to.has(p.id) ? '✓ ' : ''}${esc(p.name)}</button>`).join('') || '<p class="soft">Noch niemand in der Gruppe.</p>'}</div>
    <h3>Bescheid sagen, wenn ich nicht antworte</h3><p class="soft">Wenn Sie bis ${hh(c.nudgeHour)} nicht geantwortet haben, bekommen die abgehakten Personen eine freundliche Meldung („… hat heute noch nicht geantwortet. Vielleicht kurz anrufen?“). Das ist <b>${c.nudge ? 'eingeschaltet' : 'ausgeschaltet'}</b>.</p>
    <div class="up"><button type="button" class="btn2 ${c.nudge ? 'ok2' : 'gr'}" data-ci-nudge="${c.nudge ? 0 : 1}" ${!to.size ? 'disabled' : ''}>${c.nudge ? '✓ An' : 'Einschalten'}</button></div>${!to.size ? '<p class="soft">Dafür wählen Sie oben mindestens eine Person.</p>' : ''}
    <h3>Pause</h3><p class="soft">Ich bin verreist bis (dann kommt keine Frage und keine Nachfrage):</p><div class="up"><input type="date" id="ciPause" value="${esc(c.pauseUntil || '')}" min="${new Date().toISOString().slice(0, 10)}"><button type="button" class="btn2 gr" data-ci-pause>Speichern</button></div>` : ''}`;
  el.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ciOn != null) { if (b.dataset.ciOn === '1') { const dlg = openDlg(`${dlgTop('Jeden Tag erinnert werden?')}<p>Sie bekommen jeden Tag um ${hh(c.hour)} eine Meldung „Wie geht es Ihnen?“. Wer Ihre Antwort bekommt, legen Sie gleich fest. Standardmäßig bekommt sie niemand.</p><div class="foot"><button type="button" class="btn2 gr" data-close>Nein</button><button type="button" class="btn2" data-yes>Ja, einschalten</button></div>`);
        dlg.onclick = async e2 => { const x = e2.target.closest('button'); if (!x) return; closeDlg(); if (x.hasAttribute('data-yes')) await save({on: true}); }; return; } return save({on: false}); }
    if (b.dataset.ciH) return save({hour: Math.min(22, Math.max(5, c.hour + +b.dataset.ciH))});
    if (b.dataset.ciTo) { to.has(b.dataset.ciTo) ? to.delete(b.dataset.ciTo) : to.add(b.dataset.ciTo); return save({to: [...to]}); }
    if (b.dataset.ciNudge != null) { if (b.dataset.ciNudge === '0') return save({nudge: false});
      const names = people.filter(p => to.has(p.id)).map(p => p.name);
      const dlg = openDlg(`${dlgTop('Bescheid sagen einschalten?')}<p><b>Das passiert dann:</b> Wenn Sie bis ${hh(c.nudgeHour)} nicht geantwortet haben, bekommen <b>${esc(names.join(' und '))}</b> die Meldung „${esc(S.name || 'Ihre Person')} hat heute noch nicht geantwortet. Vielleicht kurz anrufen?“. Sonst niemand.</p><p class="soft">Sie können das jederzeit wieder ausschalten. Mit „Pause“ wird nicht nachgefragt.</p><div class="foot"><button type="button" class="btn2 gr" data-close>Nein</button><button type="button" class="btn2" data-yes>Ja, einverstanden</button></div>`);
      dlg.onclick = async e2 => { const x = e2.target.closest('button'); if (!x) return; closeDlg(); if (x.hasAttribute('data-yes')) await save({nudge: true}); }; return; }
    if (b.hasAttribute('data-ci-pause')) return save({pauseUntil: $('#ciPause', el).value || ''}); };
}
