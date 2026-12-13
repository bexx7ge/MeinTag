/* Settings: name, design, text size, family connection, notifications, installing, backup. */
import {$, $$, esc, toast, saveFile} from './util.js';
import {LOOKS} from './content.js';
import * as db from './db.js';
import {S, saveSettings} from './store.js';
import {social} from './social.js';

let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function renderSettings(root, {applyLook, swReg}) {
  const cloud = social?.mode === 'cloud';
  const contacts = cloud ? await social.contacts().catch(() => []) : [];
  const prefs = cloud ? await social.pushPrefs().catch(() => ({})) : {};
  const push = prefs.push || {};
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  root.innerHTML = `
  <div class="set"><h2><label for="sName">Ihr Name</label></h2><p>Erscheint oben auf Ihrer Seite und bei Ihrer Familie.</p><input type="text" id="sName" value="${esc(S.name)}" placeholder="z. B. Ilse" maxlength="30"></div>
  <div class="set"><h2>Design</h2><div class="sw">${LOOKS.map(([k,n,c]) => `<button type="button" data-look="${k}" class="${k===S.look?'sel':''}"><div class="s1" style="background:linear-gradient(90deg,${c[0]} 0 50%,${c[1]} 50% 80%,${c[2]} 80%)"></div><div class="s2">${esc(n)}</div></button>`).join('')}</div></div>
  <div class="set"><h2>Familie verbinden</h2>${cloud ? `
    <p>Ihr Einladungscode – geben Sie ihn Ihrer Familie:</p><p><span class="code">${esc(social.code())}</span> <button type="button" class="btn2 gr" data-copy>Code kopieren</button></p>
    <h3><label for="sCode">Code von Familie oder Freunden eintragen</label></h3>
    <input type="text" id="sCode" placeholder="z. B. K7M2QX" maxlength="8" autocapitalize="characters" autocomplete="off">
    <h3><label for="sRel">Wer ist das? (optional)</label></h3><input type="text" id="sRel" placeholder="z. B. Tochter, Enkel, Nachbarin" maxlength="30">
    <div class="up"><button type="button" class="btn2" data-add>Verbinden</button></div>
    <h3>Verbunden mit</h3>${contacts.length ? `<ul class="clist">${contacts.map(c => `<li><span><b>${esc(c.name)}</b>${c.rel ? ' · ' + esc(c.rel) : ''}</span><button type="button" class="btn2 gr" data-rm="${esc(c.id)}">Trennen</button></li>`).join('')}</ul>` : '<p>Noch niemand.</p>'}`
    : `<p>Die Familien-Verbindung ist auf diesem Gerät noch nicht eingerichtet. Bis dahin zeigt der Bereich „Familie“ eine Beispiel-Familie. Die Einrichtung macht einmalig die Person, die MeinTag betreut (Anleitung: docs/EINRICHTUNG.md).</p>`}</div>
  <div class="set"><h2>Benachrichtigungen</h2>${cloud ? `
    <p>${perm === 'granted' ? 'Benachrichtigungen sind erlaubt.' : 'Damit Sie sofort sehen, wenn jemand reagiert, braucht MeinTag Ihre Erlaubnis.'}</p>
    ${isIOS() && !standalone() ? '<p class="warn">Auf dem iPhone gehen Benachrichtigungen erst, wenn MeinTag zum Home-Bildschirm hinzugefügt ist (siehe unten).</p>' : ''}
    <div class="up"><button type="button" class="btn2" data-push>${perm === 'granted' ? 'Benachrichtigungen erneut einschalten' : 'Benachrichtigungen einschalten'}</button></div>
    <div class="ch" data-prefs>${[['pages','Neue Seiten der Familie'],['likes','Herzen, Smileys und Kommentare'],['videos','Video-Antworten'],['reminder','Morgens an meine Seite erinnern'],['streak','Warnen, bevor eine Flamme ausgeht']].map(([k,l]) => `<button type="button" data-pref="${k}" class="${push[k] !== false ? 'sel' : ''}">${push[k] !== false ? '✓ ' : ''}${l}</button>`).join('')}
    <button type="button" data-quiet class="${prefs.quiet !== false ? 'sel' : ''}">${prefs.quiet !== false ? '✓ ' : ''}Nachtruhe 21 bis 8 Uhr</button></div>`
    : '<p>Benachrichtigungen gibt es, sobald die Familien-Verbindung eingerichtet ist.</p>'}</div>
  <div class="set"><h2>MeinTag auf den Home-Bildschirm</h2>${standalone() ? '<p class="ok">MeinTag ist installiert.</p>' : isIOS()
    ? '<ol class="steps"><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Unten auf das <b>Teilen-Symbol</b> tippen (Quadrat mit Pfeil nach oben).</li><li><b>„Zum Home-Bildschirm“</b> wählen und „Hinzufügen“ tippen.</li></ol>'
    : `<p>Dann öffnet sich MeinTag wie eine App, auch ohne Internet.</p><div class="up"><button type="button" class="btn2" data-install>Jetzt installieren</button></div><p class="soft">Falls der Knopf nichts tut: im Browser-Menü (⋮) „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.</p>`}</div>
  <div class="set"><h2>Sicherung</h2><p>Ihre Seiten, Fotos und Videos sind auf diesem Gerät gespeichert. Laden Sie ab und zu eine Sicherung herunter.</p>
    <div class="up"><button type="button" class="btn2" data-backup>Sicherung herunterladen</button><label class="btn2 gr">Sicherung einspielen<input type="file" accept=".json,application/json" data-restore></label></div></div>
  <p class="note">MeinTag · Version 1.0 · Ihre Daten bleiben auf diesem Gerät${cloud ? ' und werden nur mit verbundener Familie geteilt' : ''}.</p>`;

  root.oninput = e => { if (e.target.id === 'sName') { S.name = e.target.value.trim().slice(0, 30); clearTimeout(root._t); root._t = setTimeout(async () => { await saveSettings(); if (cloud) social.saveProfile(); }, 500); } };
  root.onchange = async e => { if (!e.target.hasAttribute('data-restore')) return; const f = e.target.files?.[0]; if (!f) return;
    try { const n = await restore(f); toast(`${n} Seiten eingespielt`); } catch (err) { toast('Diese Datei ist keine MeinTag-Sicherung.'); } };
  root.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.look) { await applyLook(b.dataset.look); $$('.sw button', root).forEach(x => x.classList.toggle('sel', x === b)); toast('Design geändert'); }
    if (b.hasAttribute('data-copy')) { try { await navigator.clipboard.writeText(social.code()); toast('Code kopiert'); } catch (err) { toast('Bitte den Code abschreiben: ' + social.code()); } }
    if (b.hasAttribute('data-add')) { const code = $('#sCode').value; if (!code.trim()) return toast('Bitte zuerst einen Code eintragen.');
      try { const name = await social.addContact(code, $('#sRel').value.trim()); toast(`Verbunden mit ${name}`); renderSettings(root, {applyLook, swReg}); } catch (err) { toast(err.message || 'Verbinden hat nicht geklappt.'); } }
    if (b.dataset.rm) { await social.removeContact(b.dataset.rm); toast('Getrennt'); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-push')) { try { await social.enablePush(await swReg()); toast('Benachrichtigungen sind eingeschaltet'); renderSettings(root, {applyLook, swReg}); } catch (err) { toast(err.message || 'Das hat nicht geklappt.'); } }
    if (b.dataset.pref) { push[b.dataset.pref] = push[b.dataset.pref] === false; await social.setPushPrefs({push}); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-quiet')) { await social.setPushPrefs({quiet: prefs.quiet === false, quietFrom: 21, quietTo: 8, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'}); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-install')) { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; renderSettings(root, {applyLook, swReg}); } else toast('Bitte im Browser-Menü „App installieren“ wählen.'); }
    if (b.hasAttribute('data-backup')) { toast('Sicherung wird erstellt …'); saveFile(await backup(), `meintag-sicherung-${new Date().toISOString().slice(0,10)}.json`); }
  };
}

const b64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
async function backup() {
  const days = {}; for (const k of await db.keys('days')) days[k] = await db.get('days', k);
  const media = {}; for (const k of await db.keys('media')) { const b = await db.get('media', k); if (b) media[k] = await b64(b); }
  return new Blob([JSON.stringify({app:'MeinTag', v:1, settings:{...S}, days, media})], {type:'application/json'});
}
async function restore(file) {
  const j = JSON.parse(await file.text()); if (j.app !== 'MeinTag') throw new Error('kein Backup');
  for (const [k, d] of Object.entries(j.media || {})) { const blob = await (await fetch(d)).blob(); await db.put('media', k, blob); }
  for (const [k, v] of Object.entries(j.days || {})) await db.put('days', k, v);
  return Object.keys(j.days || {}).length;
}
