/* Settings: name, design, text size, family connection, notifications, installing, backup. */
import {$, $$, esc, toast, saveFile, openDlg, closeDlg, dlgTop, canvasBlob, shareFile} from './util.js';
import {inviteLink, pinProblem} from './auth.js';
import {LOOKS} from './content.js';
import * as db from './db.js';
import {S, saveSettings} from './store.js';
import {social} from './social.js';
import {avatarHTML, pickAvatar} from './avatar.js';
import * as bgm from './bgm.js';

let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function renderSettings(root, {applyLook, swReg}) {
  const cloud = social?.mode === 'cloud';
  const prefs = cloud ? await social.pushPrefs().catch(() => ({})) : {};
  const push = prefs.push || {};
  const admin = cloud ? await social.isAdmin() : false;
  const invites = admin ? await social.invites().catch(() => []) : [];
  const members = admin ? await social.members().catch(() => []) : [];
  const fmtD = t => t instanceof Date ? t.toLocaleDateString('de-DE', {day:'numeric', month:'long'}) : '';
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  root.innerHTML = `
  <div class="set"><h2><label for="sName">Ihr Name</label></h2><p>Erscheint oben auf Ihrer Seite und bei Ihrer Familie und Ihren Freunden.</p><input type="text" id="sName" value="${esc(S.name)}" placeholder="z. B. Ilse" maxlength="30"></div>
  ${cloud && social.avatar ? `<div class="set" id="avSet"><h2>Ihr Profilbild</h2><p>Erscheint bei Ihrer Familie und Ihren Freunden neben Ihrem Namen. Sie können Querformat oder Hochformat wählen.</p>
    <div class="row avrow">${avatarHTML({...social.avatar(), name: S.name}, true)}<span class="up"><button type="button" class="btn2" data-avpick>Profilbild wählen</button>${social.avatar().url ? '<button type="button" class="btn2 gr" data-avdel>Entfernen</button>' : ''}</span></div></div>` : ''}
  <div class="set"><h2>Hintergrundmusik</h2><p>Musik läuft nie von selbst, sondern erst nach Ihrem Tipp auf „Abspielen“. Hier können Sie sie für immer stumm schalten.</p>
    <div class="up"><button type="button" class="btn2 ${bgm.muted() ? 'rd' : 'ok2'}" data-mutemusic aria-pressed="${bgm.muted()}">${bgm.muted() ? '🔇 Musik ist AUS (stumm)' : '🔊 Musik ist erlaubt'}</button></div>
    <p class="soft">Alle Musikstücke erzeugt MeinTag selbst: Pop, Rock, Schlager und weitere Stilrichtungen sind eigene Klänge, die Volks- und Weihnachtslieder sowie Beethoven und Co. sind gemeinfreie Melodien. Es gibt keine Aufnahmen bekannter Hits und keine Lizenzkosten.</p></div>
  <div class="set"><h2>Design</h2><div class="sw">${LOOKS.map(([k,n,c]) => `<button type="button" data-look="${k}" class="${k===S.look?'sel':''}"><div class="s1" style="background:linear-gradient(90deg,${c[0]} 0 50%,${c[1]} 50% 80%,${c[2]} 80%)"></div><div class="s2">${esc(n)}</div></button>`).join('')}</div></div>
  ${admin ? `<div class="set"><h2>Personen zu MeinTag einladen</h2><p>Neue Personen kann <b>nur der Ersteller</b> (Sie) einladen. Jede Einladung gilt für eine Person und 7 Tage. Wer sie annimmt, gehört zur Gruppe: Alle erhalten eine Nachricht, und jeder entscheidet unter „Familie &amp; Freunde“ mit JA oder NEIN, wer die eigenen Seiten sehen darf. Neue Personen stehen für alle außer für Sie zuerst auf NEIN.</p>
    <h3><label for="sInvName">Für wen? (optional)</label></h3><input type="text" id="sInvName" placeholder="z. B. Erika" maxlength="30">
    <label class="ck"><input type="checkbox" id="sInvCi"> Tägliche Frage „Wie geht es Ihnen?“ um 9:00 vorschlagen (die Person muss selbst zustimmen)</label>
    <div class="up"><button type="button" class="btn2" data-invite>Einladung mit QR-Code erstellen</button></div>
    ${invites.length ? `<h3>Ihre Einladungen</h3><ul class="clist">${invites.map(i => `<li><span><b>${esc(i.name || 'Ohne Namen')}</b> · ${i.used ? `angenommen${i.usedName ? ' von ' + esc(i.usedName) : ''}` : (i.expires?.getTime?.() || 0) < Date.now() ? 'abgelaufen' : 'offen bis ' + fmtD(i.expires)}</span>${i.used ? '' : `<span><button type="button" class="btn2 gr" data-showinv="${esc(i.code)}" data-n="${esc(i.name || '')}">QR zeigen</button> <button type="button" class="btn2 gr" data-delinv="${esc(i.code)}">Löschen</button></span>`}</li>`).join('')}</ul>` : ''}</div>` : ''}
  ${admin && members.length > 1 ? `<div class="set"><h2>Mitglieder</h2><p>Hat jemand das Passwort oder die PIN vergessen, oder ist ein Zugang gesperrt? Geben Sie hier ein neues und sagen Sie es der Person.</p>
    <ul class="clist mem">${members.filter(m => m.id !== social.uid).map(m => `<li><span><b>${esc(m.name || 'Ohne Namen')}</b><br><span class="soft">${m.devices ? '🔔 ' + m.devices + (m.devices === 1 ? ' Gerät' : ' Geräte') + ' für Meldungen' + (m.lastPush ? (m.lastPush.status < 300 ? ', letzte Meldung zugestellt' : `, <b>letzte Meldung abgelehnt (Code ${m.lastPush.status})</b>`) : '') : '🔕 kein Gerät für Meldungen'}<br>${m.login_name ? 'Name: ' + esc(m.login_name) + (m.locked ? ' · <b>gesperrt</b>' : '') : ''}${m.login_name && m.email ? ' · ' : ''}${esc(m.email)}</span></span><span>${m.email ? `<button type="button" class="btn2 gr" data-newpw="${esc(m.id)}" data-mail="${esc(m.email)}" data-n="${esc(m.name || '')}">Neues Passwort</button>` : ''}<button type="button" class="btn2 gr" data-ciof="${esc(m.id)}" data-n="${esc(m.name || '')}">Tägliche Frage vorschlagen</button>${m.login_name ? `<button type="button" class="btn2 gr" data-newpin="${esc(m.id)}" data-n="${esc(m.name || '')}" data-login="${esc(m.login_name)}">Neue PIN</button>` : ''}</span></li>`).join('')}</ul></div>` : ''}
  <div class="set"><h2>Benachrichtigungen</h2>${cloud ? `
    <p>${perm === 'granted' ? 'Benachrichtigungen sind erlaubt.' : 'Damit Sie sofort sehen, wenn jemand reagiert, braucht MeinTag Ihre Erlaubnis.'}</p>
    ${isIOS() && !standalone() ? '<p class="warn">Auf dem iPhone gehen Benachrichtigungen erst, wenn MeinTag zum Home-Bildschirm hinzugefügt ist (siehe unten).</p>' : ''}
    <p class="pst" id="pushSt">Einen Moment …</p><div class="up"><button type="button" class="btn2 gr" data-ptest>Test-Meldung an mich senden</button></div>
    <div class="up"><button type="button" class="btn2" data-push>${perm === 'granted' ? 'Benachrichtigungen erneut einschalten' : 'Benachrichtigungen einschalten'}</button></div>
    <div class="ch" data-prefs>${[['pages','Neue Seiten von Familie und Freunden'],['likes','Herzen, Smileys und Kommentare'],['videos','Video-Antworten'],['chat','Neue Plauder-Nachrichten'],['checkin','Tägliche Frage „Wie geht es Ihnen?“ und Antworten'],['reminder','Morgens an meine Seite erinnern'],['streak','Warnen, bevor ein Stern verblasst']].map(([k,l]) => `<button type="button" data-pref="${k}" class="${push[k] !== false ? 'sel' : ''}">${push[k] !== false ? '✓ ' : ''}${l}</button>`).join('')}
    <button type="button" data-quiet class="${prefs.quiet === true ? 'sel' : ''}">${prefs.quiet === true ? '✓ ' : ''}Nachtruhe 21 bis 8 Uhr</button></div>`
    : '<p>Benachrichtigungen gibt es, sobald die Verbindung eingerichtet ist.</p>'}</div>
  ${cloud ? `<div class="set"><h2>Vergangene Tage für andere sichtbar</h2><p>Mit <b>NEIN</b> sehen Familie und Freunde nur Ihre Seite von heute und gestern. Ältere Tage sehen nur Sie selbst im Kalender.</p>
    <div class="up"><button type="button" class="btn2 ${prefs.pastVisible ? 'ok2' : 'rd'}" data-past="${prefs.pastVisible ? 1 : 0}" aria-pressed="${prefs.pastVisible ? 'true' : 'false'}">${prefs.pastVisible ? 'JA' : 'NEIN'}</button></div></div>` : ''}
  <div class="set"><h2>MeinTag auf den Home-Bildschirm</h2>${standalone() ? '<p class="ok">MeinTag ist installiert.</p>' : isIOS()
    ? '<ol class="steps"><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Unten auf das <b>Teilen-Symbol</b> tippen (Quadrat mit Pfeil nach oben).</li><li><b>„Zum Home-Bildschirm“</b> wählen und „Hinzufügen“ tippen.</li></ol>'
    : `<p>Dann öffnet sich MeinTag wie eine App, auch ohne Internet.</p><div class="up"><button type="button" class="btn2" data-install>Jetzt installieren</button></div><p class="soft">Falls der Knopf nichts tut: im Browser-Menü (⋮) „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.</p>`}</div>
  <div class="set"><h2>Sicherung</h2><p>Ihre Seiten, Fotos und Videos sind auf diesem Gerät gespeichert. Laden Sie ab und zu eine Sicherung herunter.</p>
    <div class="up"><button type="button" class="btn2" data-backup>Sicherung herunterladen</button><label class="btn2 gr">Sicherung einspielen<input type="file" accept=".json,application/json" data-restore></label></div></div>
  ${cloud ? '<div class="set" id="ciSet"></div>' : ''}
  ${cloud ? `<div class="set"><h2>Ihr Konto</h2><p>Angemeldet als <b>${esc(social.email() || social.loginName())}</b></p>
    <div class="up">${social.email() ? '<button type="button" class="btn2 gr" data-pwchange>Passwort ändern</button>' : ''}<button type="button" class="btn2 gr" data-signout>Abmelden</button></div>
    <h3>Mein Zugang mit Name und PIN</h3>
    <p>${social.loginName() ? `Ihr Anmeldename ist <b>${esc(social.loginName())}</b>. Auf einem neuen Handy melden Sie sich mit diesem Namen und Ihrer PIN an.` : 'Damit können Sie sich auf einem neuen Handy auch ohne E-Mail anmelden. Ihre bisherige Anmeldung funktioniert weiter wie bisher.'}</p>
    <div class="up"><button type="button" class="btn2" data-setpin>${social.loginName() ? 'PIN ändern' : 'PIN festlegen'}</button></div>
    ${social.isAdminNow() ? '' : `<h3>Konto löschen</h3><p>Löscht Ihr Konto mit allen Seiten, Fotos, Videos und Nachrichten endgültig. Das lässt sich nicht rückgängig machen.</p><div class="up"><button type="button" class="btn2 rd" data-delacc>Mein Konto löschen</button></div>`}</div>` : ''}
  <p class="note">MeinTag · Version 1.1 · Ihre Daten bleiben auf diesem Gerät${cloud ? ' und werden nur mit verbundenen Personen geteilt' : ''}.</p>`;
  if (cloud) import('./checkin.js').then(m => m.renderCheckinSettings($('#ciSet', root)));

  root.oninput = e => { if (e.target.id === 'sName') { S.name = e.target.value.trim().slice(0, 30); clearTimeout(root._t); root._t = setTimeout(async () => { await saveSettings(); if (cloud) social.saveProfile(); }, 500); } };
  root.onchange = async e => { if (!e.target.hasAttribute('data-restore')) return; const f = e.target.files?.[0]; if (!f) return;
    try { const n = await restore(f); toast(`${n} Seiten eingespielt`); } catch (err) { toast('Diese Datei ist keine MeinTag-Sicherung.'); } };
  if (cloud) pushStatus(root, swReg).catch(() => {});
  root.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-past')) { await social.setPushPrefs({pastVisible: b.dataset.past !== '1'}); toast(b.dataset.past !== '1' ? 'Auch ältere Tage sind für andere sichtbar' : 'Andere sehen nur heute und gestern'); return renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-mutemusic')) { await bgm.setMuted(!bgm.muted()); return renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-avpick')) return pickAvatar(async (blob, shape) => { await social.setAvatar(blob, shape); renderSettings(root, {applyLook, swReg}); });
    if (b.hasAttribute('data-avdel')) { await social.clearAvatar(); toast('Profilbild entfernt'); return renderSettings(root, {applyLook, swReg}); }
    if (b.dataset.look) { await applyLook(b.dataset.look); $$('.sw button', root).forEach(x => x.classList.toggle('sel', x === b)); toast('Design geändert'); }
    if (b.hasAttribute('data-ptest')) { b.disabled = true; try { const r = await social.pushTest(); const ok = r.results.filter(x => x.status < 300).length;
        toast(!r.devices ? 'Dieses Konto hat noch kein Gerät für Meldungen. Bitte „Benachrichtigungen einschalten“ tippen.' : ok ? `Test gesendet an ${ok} von ${r.devices} Geräten. Es sollte gleich eine Meldung erscheinen.` : `Der Meldungsdienst hat abgelehnt (Code ${r.results.map(x => x.status).join(', ')}). Bitte „Benachrichtigungen erneut einschalten“ tippen.`); } catch (err) { toast('Das hat nicht geklappt.'); } b.disabled = false; return; }
    if (b.hasAttribute('data-push')) { try { await social.enablePush(await swReg()); toast('Benachrichtigungen sind eingeschaltet'); renderSettings(root, {applyLook, swReg}); } catch (err) { toast(err.message || 'Das hat nicht geklappt.'); } }
    if (b.dataset.pref) { push[b.dataset.pref] = push[b.dataset.pref] === false; await social.setPushPrefs({push}); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-quiet')) { await social.setPushPrefs({quiet: prefs.quiet !== true, quietFrom: 21, quietTo: 8, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'}); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-install')) { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; renderSettings(root, {applyLook, swReg}); } else toast('Bitte im Browser-Menü „App installieren“ wählen.'); }
    if (b.hasAttribute('data-invite')) { b.disabled = true; try { const n = $('#sInvName').value.trim(); const code = await social.createInvite(n, $('#sInvCi')?.checked ? 9 : null); showInvite(code, n); renderSettings(root, {applyLook, swReg}); } catch (err) { b.disabled = false; toast('Die Einladung hat nicht geklappt.'); } }
    if (b.dataset.showinv) showInvite(b.dataset.showinv, b.dataset.n);
    if (b.dataset.delinv) { await social.deleteInvite(b.dataset.delinv); toast('Einladung gelöscht'); renderSettings(root, {applyLook, swReg}); }
    if (b.hasAttribute('data-pwchange')) pwDlg();
    if (b.dataset.ciof) { try { await social.checkinOffer(b.dataset.ciof, 9); toast('Vorschlag ist unterwegs: ' + (b.dataset.n || 'Die Person') + ' sieht ihn beim nächsten Öffnen und muss selbst zustimmen.'); } catch (err) { toast('Das hat nicht geklappt.'); } return; }
    if (b.dataset.newpin) { if (!confirmed(b)) return; try { let pin; do { pin = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000)); } while (pinProblem(pin)); await social.resetMemberPin(b.dataset.newpin, pin);
      openDlg(`${dlgTop('Neue PIN für ' + (b.dataset.n || 'Mitglied'))}<p>Sagen Sie der Person Name und PIN. Eine Sperre ist damit aufgehoben. Die PIN kann nach dem Anmelden unter „Ihr Konto“ geändert werden.</p><p class="center">Name: <b>${esc(b.dataset.login)}</b><br>PIN: <span class="code">${esc(pin)}</span></p><div class="up center"><button type="button" class="btn2" data-close>Fertig</button></div>`).onclick = e2 => { if (e2.target.closest('[data-close]')) closeDlg(); renderSettings(root, {applyLook, swReg}); };
      } catch (err) { toast('Das hat nicht geklappt.'); } }
    if (b.hasAttribute('data-delacc')) { const mail = !!social.email(); const dlg = openDlg(`${dlgTop('Konto wirklich löschen?')}<p><b>Alles wird gelöscht:</b> Ihre Tagesseiten, Fotos, Videos, Plauder-Nachrichten, Ihr Profilbild und Ihre Verbindungen. Das geht nicht rückgängig.</p><p>Zur Sicherheit: ${mail ? 'Bitte Ihr Passwort eingeben.' : 'Bitte Ihre PIN eingeben.'}</p><input type="password" id="sDel" ${mail ? 'autocomplete="current-password"' : 'inputmode="numeric" maxlength="4" autocomplete="off"'} aria-label="${mail ? 'Passwort' : 'PIN'}"><p class="warn gerr" hidden></p><div class="foot"><button type="button" class="btn2 gr" data-close>Nein, behalten</button><button type="button" class="btn2 rd" data-yes>Ja, endgültig löschen</button></div>`);
      dlg.onclick = async e2 => { const x = e2.target.closest('button'); if (!x) return; if (x.hasAttribute('data-close')) return closeDlg();
        if (x.hasAttribute('data-yes')) { const v = $('#sDel', dlg).value, er = $('.gerr', dlg); if (!v) { er.textContent = mail ? 'Bitte Ihr Passwort eingeben.' : 'Bitte Ihre PIN eingeben.'; er.hidden = false; return; }
          x.disabled = true; try { await social.deleteAccount(v); dlg.innerHTML = `${dlgTop('Konto gelöscht')}<p>Ihr Konto und alle Ihre Daten sind gelöscht. Danke fürs Mitmachen!</p><div class="up center"><button type="button" class="btn2" data-bye>Fertig</button></div>`; dlg.onclick = () => location.reload(); }
          catch (err) { x.disabled = false; er.textContent = err.code === 'over_request_rate_limit' ? 'Zu viele Versuche. Bitte später noch einmal.' : err.status === 401 ? (mail ? 'Das Passwort stimmt nicht.' : 'Die PIN stimmt nicht.') : 'Das hat nicht geklappt. Bitte noch einmal versuchen.'; er.hidden = false; } } }; }
    if (b.hasAttribute('data-setpin')) { const dlg = openDlg(`${dlgTop(social.loginName() ? 'PIN ändern' : 'PIN festlegen')}<p>Wählen Sie 4 Ziffern. Nicht erlaubt sind leicht zu erratende PINs wie 1234 oder 0000.</p><input type="password" id="sPin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" aria-label="PIN"><p class="warn gerr" hidden></p><div class="foot"><button type="button" class="btn2 gr" data-close>Abbrechen</button><button type="button" class="btn2" data-ok>Speichern</button></div>`);
      dlg.onclick = async e2 => { const x = e2.target.closest('button'); if (!x) return; if (x.hasAttribute('data-close')) return closeDlg();
        if (x.hasAttribute('data-ok')) { const pin = $('#sPin', dlg).value, bad = pinProblem(pin), er = $('.gerr', dlg); if (bad) { er.textContent = bad; er.hidden = false; return; }
          try { const name = await social.setPin(pin); dlg.innerHTML = `${dlgTop('Gespeichert')}<p><b>Bitte aufschreiben:</b></p><p class="center">Name: <b>${esc(name)}</b><br>PIN: <span class="code">${esc(pin)}</span></p><div class="up center"><button type="button" class="btn2" data-close>Fertig</button></div>`; dlg.onclick = e3 => { if (e3.target.closest('[data-close]')) { closeDlg(); renderSettings(root, {applyLook, swReg}); } }; } catch (err) { er.textContent = 'Das hat nicht geklappt. Bitte noch einmal versuchen.'; er.hidden = false; } } }; }
    if (b.dataset.newpw) { if (!confirmed(b)) return; try { const pw = await social.resetMemberPassword(b.dataset.newpw, b.dataset.mail);
      openDlg(`${dlgTop('Neues Passwort für ' + (b.dataset.n || 'Mitglied'))}<p>Sagen Sie der Person dieses Passwort. Sie kann es nach dem Anmelden unter „Ihr Konto“ ändern.</p><p class="center"><span class="code">${esc(pw)}</span></p><div class="up center"><button type="button" class="btn2" data-close>Fertig</button></div>`).onclick = e2 => { if (e2.target.closest('[data-close]')) closeDlg(); };
      } catch (err) { toast('Das hat nicht geklappt.'); } }
    if (b.hasAttribute('data-signout')) signOutDlg();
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

/* Invitation with QR code: to show on screen, send by WhatsApp or save as a picture. */
async function showInvite(code, name) {
  const {default: qrcode} = await import('../vendor/qrcode.mjs');
  const link = inviteLink(code), qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  const text = `${name ? 'Hallo ' + name + ', ' : ''}ich lade dich zu MeinTag ein! Ein Tipp auf diesen Link, Name und eine PIN wählen, und du bist dabei: ${link}`;
  const dlg = openDlg(`${dlgTop('Einladung' + (name ? ' für ' + name : ''), 'Gilt 7 Tage, für eine Person')}
    <div class="qr">${qr.createSvgTag({cellSize: 8, margin: 2, scalable: true})}</div>
    <p class="center">Code: <span class="code">${esc(code)}</span></p>
    <p class="soft center">QR-Code mit der Handy-Kamera scannen lassen – oder den Link schicken.</p>
    <div class="up center"><a class="btn2" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Per WhatsApp schicken</a>
      <button type="button" class="btn2 gr" data-share>Teilen</button><button type="button" class="btn2 gr" data-copy>Link kopieren</button><button type="button" class="btn2 gr" data-img>QR-Code als Bild</button></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) closeDlg();
    if (b.hasAttribute('data-share')) { try { await navigator.share({title: 'Einladung zu MeinTag', text}); } catch (err) { if (err?.name !== 'AbortError') { try { await navigator.clipboard.writeText(text); toast('Text mit Link kopiert'); } catch (e2) { toast(link); } } } }
    if (b.hasAttribute('data-img')) { const blob = await inviteCard(qr, code, name); if (!(await shareFile(blob, `meintag-einladung-${code}.png`, 'Einladung zu MeinTag'))) saveFile(blob, `meintag-einladung-${code}.png`); }
  };
}
async function inviteCard(qr, code, name) {
  const n = qr.getModuleCount(), cell = 12, pad = 60, W = n * cell + pad * 2, H = W + 230, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#111'; g.textAlign = 'center';
  g.font = 'bold 44px "Atkinson Hyperlegible", sans-serif'; g.fillText('MeinTag', W / 2, 62);
  g.font = '26px "Atkinson Hyperlegible", sans-serif'; g.fillText(name ? `Einladung für ${name}` : 'Einladung', W / 2, 104);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(pad + c * cell, 130 + r * cell, cell, cell);
  g.font = 'bold 34px monospace'; g.fillText(code, W / 2, 130 + n * cell + 60);
  g.font = '22px "Atkinson Hyperlegible", sans-serif'; g.fillText('Mit der Handy-Kamera scannen · gilt 30 Tage', W / 2, 130 + n * cell + 100);
  return canvasBlob(cv, 'image/png');
}
function signOutDlg() {
  const dlg = openDlg(`${dlgTop('Abmelden?')}<p>Zum Wiederkommen brauchen Sie Ihre E-Mail und Ihr Passwort.</p>
    <p>Ihre Seiten bleiben auf diesem Gerät gespeichert. Geben Sie das Gerät weiter, löschen Sie sie lieber (vorher eine Sicherung herunterladen).</p>
    <div class="up"><button type="button" class="btn2" data-out>Abmelden</button><button type="button" class="btn2 rd" data-wipe>Abmelden und Seiten auf diesem Gerät löschen</button><button type="button" class="btn2 gr" data-close>Abbrechen</button></div>`);
  dlg.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) return closeDlg();
    if (b.hasAttribute('data-out') || b.hasAttribute('data-wipe')) { b.disabled = true; await social.signOut(b.hasAttribute('data-wipe')); location.replace(location.pathname + '#heute'); location.reload(); }
  };
}

/* Second tap confirms (no browser pop-ups). */
function confirmed(b) {
  if (b.dataset.sure) return true;
  b.dataset.sure = '1'; b.dataset.l0 = b.textContent; b.textContent = 'Wirklich? Nochmal tippen';
  setTimeout(() => { delete b.dataset.sure; b.textContent = b.dataset.l0; }, 4000); return false;
}
function pwDlg() {
  const dlg = openDlg(`${dlgTop('Passwort ändern')}<form data-pw><h3><label for="nPw">Neues Passwort (mindestens 6 Zeichen)</label></h3>
    <div class="pw set-pw"><input type="password" id="nPw" autocomplete="new-password" minlength="6" required><button type="button" class="btn2 gr eye" data-eye aria-label="Passwort anzeigen">👁</button></div>
    <div class="up"><button type="submit" class="btn2">Speichern</button><button type="button" class="btn2 gr" data-close>Abbrechen</button></div></form>`);
  dlg.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-close')) closeDlg();
    if (b.hasAttribute('data-eye')) { const i = $('#nPw'); i.type = i.type === 'password' ? 'text' : 'password'; } };
  dlg.onsubmit = async e => { e.preventDefault(); const pw = $('#nPw').value; if (pw.length < 6) return toast('Mindestens 6 Zeichen, bitte.');
    try { await social.changePassword(pw); closeDlg(); toast('Neues Passwort gespeichert'); } catch (err) { toast(/different|same/i.test(err.message) ? 'Das ist schon Ihr Passwort.' : 'Das hat nicht geklappt.'); } };
}

/** Plain-language state of notifications on this device, with the next step. */
async function pushStatus(root, swReg) {
  const el = root.querySelector('#pushSt'); if (!el) return;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let msg, ok = false;
  if (!('PushManager' in window) || !('Notification' in window)) msg = ios ? '⚠ So können hier keine Meldungen ankommen. Öffnen Sie MeinTag in Safari, tippen Sie unten auf „Teilen“, dann „Zum Home-Bildschirm“, und starten Sie die App von dort.' : '⚠ Dieser Browser kann keine Meldungen anzeigen.';
  else if (Notification.permission === 'denied') msg = ios ? '⚠ Meldungen sind für MeinTag gesperrt. Öffnen Sie die iPhone-Einstellungen, dann „Mitteilungen“, dann „MeinTag“, und schalten Sie „Mitteilungen erlauben“ ein. Danach hier erneut einschalten.' : '⚠ Meldungen sind für MeinTag gesperrt. Erlauben Sie sie in den Einstellungen Ihres Browsers für diese Seite.';
  else if (Notification.permission === 'default') msg = 'Noch nicht eingeschaltet. Tippen Sie unten auf „Benachrichtigungen einschalten“ und dann auf „Erlauben“.';
  else {
    let sub = null; try { const r = await (swReg ? swReg() : null); sub = await r?.pushManager.getSubscription(); } catch (e) { /* ignore */ }
    let n = 0; try { n = (await social.pushStatus()).devices; } catch (e) { /* ignore */ }
    if (sub && n) { msg = '✓ Dieses Gerät ist für Meldungen angemeldet.'; ok = true; }
    else msg = '⚠ Meldungen sind erlaubt, aber dieses Gerät ist noch nicht angemeldet. Tippen Sie unten auf „Benachrichtigungen erneut einschalten“.';
  }
  el.className = 'pst' + (ok ? ' ok' : ''); el.textContent = msg;
}
