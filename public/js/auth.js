/* Sign-in for MeinTag: e-mail and password. New people join only with an invitation (QR code or link)
   that the app's creator makes in the settings. The very first account becomes the creator. */
import {$, esc} from './util.js';

const INVITE_RX = /[#?&]einladung=([A-Za-z0-9]{6,12})/;
/** An invitation code from the opened link, remembered until it has been used. */
export function inviteFromUrl() {
  const m = location.href.match(INVITE_RX);
  if (m) { sessionStorage.setItem('meintagInvite', m[1].toUpperCase()); history.replaceState(null, '', location.pathname + '#heute'); }
  return sessionStorage.getItem('meintagInvite') || '';
}
export const forgetInvite = () => sessionStorage.removeItem('meintagInvite');
export const inviteLink = code => `${location.origin}${location.pathname.replace(/index\.html$/, '')}#einladung=${code}`;

const MSG = {
  invalid_credentials: 'E-Mail oder Passwort stimmt nicht.', email_address_invalid: 'Diese E-Mail-Adresse sieht nicht richtig aus.',
  validation_failed: 'Bitte E-Mail und Passwort prüfen.', weak_password: 'Das Passwort braucht mindestens 6 Zeichen.',
  user_already_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Bitte unten „Anmelden“ wählen.', email_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Bitte unten „Anmelden“ wählen.',
  over_request_rate_limit: 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.', over_email_send_rate_limit: 'Zu viele Versuche. Bitte später noch einmal.',
  email_not_confirmed: 'Die E-Mail-Adresse ist noch nicht bestätigt. Bitte den Link in der E-Mail antippen.',
  invalid_pin: 'Name oder PIN stimmt nicht.', pin_locked: 'Zu viele Versuche. Dieser Zugang ist gesperrt. Bitte eine Stunde warten oder den Ersteller um eine neue PIN bitten.', name_invalid: 'Bitte einen Namen mit mindestens 2 Buchstaben eintragen (nur Buchstaben, Ziffern, Leerzeichen und Bindestrich).',
  invite_invalid: 'Diese Einladung gibt es nicht mehr oder sie wurde schon benutzt. Bitte um eine neue bitten.',
  admin_exists: 'Es gibt schon einen Ersteller. Bitte um eine Einladung bitten.', not_signed_in: 'Bitte zuerst anmelden.',
  admin_email_mismatch: 'Mit dieser E-Mail-Adresse darf das erste Konto nicht angelegt werden.', name_missing: 'Bitte Ihren Namen eintragen.', network: 'Keine Internetverbindung.'
};
/** Returns a short German reason when a PIN is not allowed, otherwise ''. */
export function pinProblem(pin) {
  if (!/^\d{4}$/.test(pin)) return 'Die PIN besteht aus genau 4 Ziffern.';
  if (/^(\d)\1{3}$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin) || ['2580', '1212', '1122', '2000', '1004', '4321', '6969', '1313', '2222'].includes(pin)) return 'Diese PIN ist zu leicht zu erraten (wie 1234 oder 0000). Bitte eine andere wählen.';
  return '';
}
export function authMsg(e) {
  const k = e?.code && MSG[e.code] ? e.code : Object.keys(MSG).find(k => (e?.message || '').includes(k));
  if (k) return MSG[k];
  if (/fetch|network/i.test(e?.message || '')) return 'Keine Internetverbindung.';
  return e?.message || 'Das hat nicht geklappt.';
}

const eye = id => `<button type="button" class="btn2 gr eye" data-eye="${id}" aria-label="Passwort anzeigen">👁</button>`;
const pwField = (label, auto) => `<h3><label for="gPw">${label}</label></h3><div class="pw"><input type="password" id="gPw" autocomplete="${auto}" minlength="6" required>${eye('gPw')}</div>`;

/**
 * Shows the sign-in screen until a member is signed in. Resolves when that is done.
 * h: {user(), signIn(mail, pw), register(mail, pw, name, code), registerAdmin(mail, pw, name), signOut(), readInvite(code)}
 */
export function gate(h) {
  const el = document.createElement('div'); el.className = 'gate'; el.id = 'gate';
  document.body.appendChild(el); document.body.classList.add('gated');
  let code = inviteFromUrl(), invite = null;
  return new Promise(done => {
    const finish = () => { el.remove(); document.body.classList.remove('gated'); forgetInvite(); done(); };
    const busy = (b, on) => { if (b) { b.disabled = on; b.dataset.l = b.dataset.l || b.textContent; b.textContent = on ? 'Einen Moment …' : b.dataset.l; } };
    const err = t => { const e = $('.gerr', el); if (e) { e.textContent = t; e.hidden = !t; } };
    const card = (title, body) => { el.innerHTML = `<div class="gin"><div class="glogo">MeinTag</div><div class="set"><h2>${esc(title)}</h2>${body}<p class="warn gerr" hidden></p></div></div>`; el.scrollTop = 0; setTimeout(() => $('input', el)?.focus(), 30); };
    const val = id => ($('#' + id, el)?.value || '').trim();

    const screens = {
      async login(note = '') {
        if (code && !invite) { invite = await h.readInvite(code).catch(() => null); if (invite) return screens.register(); code = ''; forgetInvite(); }
        card('Anmelden', `${note ? `<p class="ok">${esc(note)}</p>` : '<p>Willkommen! Wie möchten Sie sich anmelden?</p>'}
          <div class="up"><button type="button" class="btn2" data-go="loginPin">Mit Name und PIN</button></div>
          <div class="up"><button type="button" class="btn2 gr" data-go="loginMail">Mit E-Mail und Passwort</button></div>
          <p><button type="button" class="lnk" data-go="code">Ich habe eine Einladung bekommen</button></p>
          <p class="soft"><button type="button" class="lnk" data-go="admin">Ich habe MeinTag eingerichtet (erstes Konto)</button></p>`);
      },
      loginPin() {
        card('Anmelden mit Name und PIN', `<p>Geben Sie Ihren Namen und Ihre PIN ein. Groß und klein ist egal.</p>
          <form data-f="loginPin"><h3><label for="gLogin">Ihr Name</label></h3><input type="text" id="gLogin" autocomplete="username" maxlength="24" required>
          <h3><label for="gPin">PIN (4 Ziffern)</label></h3><div class="pw"><input type="password" id="gPin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="current-password" required>${eye('gPin')}</div>
          <div class="up"><button class="btn2" type="submit">Anmelden</button></div></form>
          <p><button type="button" class="lnk" data-go="forgotPin">PIN vergessen?</button></p>
          <p><button type="button" class="lnk" data-go="login">Zurück</button></p>`);
      },
      forgotPin() {
        card('PIN vergessen', `<p>Kein Problem! Fragen Sie die Person, die Sie zu MeinTag eingeladen hat. Sie kann Ihnen in MeinTag unter <b>Einstellungen → Mitglieder</b> eine neue PIN geben.</p>
          <div class="up"><button class="btn2" type="button" data-go="loginPin">Zurück</button></div>`);
      },
      loginMail() {
        card('Anmelden mit E-Mail', `<form data-f="login"><h3><label for="gMail">E-Mail</label></h3><input type="email" id="gMail" autocomplete="username" inputmode="email" required>
          ${pwField('Passwort', 'current-password')}
          <div class="up"><button class="btn2" type="submit">Anmelden</button></div></form>
          <p><button type="button" class="lnk" data-go="forgot">Passwort vergessen?</button></p>
          <p><button type="button" class="lnk" data-go="login">Zurück</button></p>`);
      },
      register() {
        const by = invite?.by_name ? `${invite.by_name} lädt Sie zu MeinTag ein.` : 'Sie wurden zu MeinTag eingeladen.';
        card('Willkommen bei MeinTag!', `<p><b>${esc(by)}</b> Wie sollen die anderen Sie nennen? Dazu wählen Sie eine PIN aus 4 Ziffern. Name und PIN brauchen Sie wieder, wenn Sie sich auf einem anderen Handy anmelden.</p>
          <form data-f="registerPin"><h3><label for="gName">Ihr Name (kurz, z. B. Oma-Karin)</label></h3><input type="text" id="gName" value="${esc(invite?.name || '')}" placeholder="z. B. Ilse" maxlength="24" autocomplete="nickname" required>
          <h3><label for="gPin">Ihre PIN (4 Ziffern)</label></h3><div class="pw"><input type="password" id="gPin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" required>${eye('gPin')}</div>
          <p class="soft">Nicht erlaubt sind leicht zu erratende PINs wie 1234 oder 0000.</p>
          <div class="up"><button class="btn2" type="submit">Los geht’s</button></div></form>
          <p><button type="button" class="lnk" data-go="registerMail">Lieber mit E-Mail und Passwort anmelden</button></p>
          <p><button type="button" class="lnk" data-go="login">Ich habe schon ein Konto – anmelden</button></p>`);
      },
      access(name, pin, asked) {
        const changed = asked && asked.toLowerCase() !== name.toLowerCase();
        card('Ihr Zugang', `${changed ? `<p class="warn">„${esc(asked)}“ gab es schon. Bei uns heißen Sie deshalb <b>${esc(name)}</b>.</p>` : ''}
          <p><b>Bitte aufschreiben oder ein Foto machen.</b> Mit diesen beiden Angaben kommen Sie auch auf einem neuen Handy wieder in Ihr MeinTag.</p>
          <p class="acc" style="text-align:center;line-height:1.7;font-size:1.3em">Name: <b>${esc(name)}</b><br>PIN: <b>${esc(pin)}</b></p>
          <p class="soft">Auf dem iPhone: Wenn Sie MeinTag danach auf den Home-Bildschirm legen, fragt die App einmal nach Name und PIN.</p>
          <label class="ck"><input type="checkbox" id="gSaved"> Ich habe das gesichert</label>
          <div class="up"><button class="btn2" type="button" data-ok disabled>Weiter</button></div>`);
        $('#gSaved', el).onchange = e => { $('[data-ok]', el).disabled = !e.target.checked; };
      },
      registerMail() {
        const by = invite?.by_name ? `${invite.by_name} lädt Sie zu MeinTag ein.` : 'Sie wurden zu MeinTag eingeladen.';
        card('Konto mit E-Mail anlegen', `<p><b>${esc(by)}</b> E-Mail und Passwort brauchen Sie wieder, wenn Sie sich auf einem anderen Gerät anmelden – am besten aufschreiben.</p>
          <form data-f="register"><h3><label for="gName">Ihr Name</label></h3><input type="text" id="gName" value="${esc(invite?.name || '')}" placeholder="z. B. Ilse" maxlength="30" autocomplete="given-name" required>
          <h3><label for="gMail">E-Mail</label></h3><input type="email" id="gMail" autocomplete="username" inputmode="email" required>
          ${pwField('Passwort (mindestens 6 Zeichen)', 'new-password')}
          <div class="up"><button class="btn2" type="submit">Konto anlegen</button></div></form>
          <p><button type="button" class="lnk" data-go="register">Lieber mit Name und PIN</button></p>`);
      },
      code() {
        card('Einladung', `<p>Tippen Sie den Code aus Ihrer Einladung ein. Er steht unter dem QR-Code.</p>
          <form data-f="code"><h3><label for="gCode">Einladungscode</label></h3><input type="text" id="gCode" class="bigcode" placeholder="z. B. K7M2QXAB" maxlength="12" autocapitalize="characters" autocomplete="off" required>
          <div class="up"><button class="btn2" type="submit">Weiter</button></div></form>
          <p><button type="button" class="lnk" data-go="login">Zurück zur Anmeldung</button></p>`);
      },
      forgot() {
        card('Passwort vergessen', `<p>Kein Problem! Fragen Sie die Person, die Sie zu MeinTag eingeladen hat. Sie kann Ihnen in MeinTag unter <b>Einstellungen → Mitglieder</b> ein neues Passwort geben.</p>
          <p>Mit dem neuen Passwort anmelden und es danach unter <b>Einstellungen → Ihr Konto</b> ändern.</p>
          <div class="up"><button class="btn2" type="button" data-go="login">Zurück zur Anmeldung</button></div>`);
      },
      admin() {
        card('Erstes Konto (Ersteller)', `<p>Nur für die Person, die MeinTag eingerichtet hat. Das allererste Konto wird der Ersteller und darf andere einladen.</p>
          <form data-f="admin"><h3><label for="gName">Ihr Name</label></h3><input type="text" id="gName" maxlength="30" required>
          <h3><label for="gMail">E-Mail</label></h3><input type="email" id="gMail" autocomplete="username" inputmode="email" required>
          ${pwField('Passwort (mindestens 6 Zeichen)', 'new-password')}
          <div class="up"><button class="btn2" type="submit">Konto anlegen</button></div></form>
          <p><button type="button" class="lnk" data-go="login">Zurück zur Anmeldung</button></p>`);
      }
    };

    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || b.type === 'submit') return;
      if (b.hasAttribute('data-ok')) return finish();
      if (b.dataset.eye) { const i = $('#' + b.dataset.eye, el); i.type = i.type === 'password' ? 'text' : 'password'; return; }
      if (b.dataset.go) { if (b.dataset.go === 'login') { code = ''; invite = null; forgetInvite(); } return screens[b.dataset.go](); }
    });

    el.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target.dataset.f, b = $('button[type=submit]', e.target); err(''); busy(b, true);
      try {
        if (f === 'login') { await h.signIn(val('gMail'), $('#gPw', el).value); return finish(); }
        if (f === 'loginPin') { await h.signInPin(val('gLogin'), val('gPin')); return finish(); }
        if (f === 'registerPin') {
          const asked = val('gName'), pin = val('gPin'); if (!asked) throw new Error('Bitte Ihren Namen eintragen.');
          const bad = pinProblem(pin); if (bad) throw new Error(bad);
          const name = await h.registerPin(asked, pin, code); return screens.access(name, pin, asked);
        }
        if (f === 'register') {
          const name = val('gName'); if (!name) throw new Error('Bitte Ihren Namen eintragen.');
          await h.register(val('gMail'), $('#gPw', el).value, name, code); return finish();
        }
        if (f === 'code') {
          code = val('gCode').toUpperCase().replace(/[^A-Z0-9]/g, '');
          invite = await h.readInvite(code).catch(() => null);
          if (!invite) { code = ''; throw new Error('Diese Einladung gibt es nicht oder sie ist abgelaufen. Bitte um eine neue bitten.'); }
          sessionStorage.setItem('meintagInvite', code);
          return screens.register();
        }
        if (f === 'admin') {
          const name = val('gName'); if (!name) throw new Error('Bitte Ihren Namen eintragen.');
          await h.registerAdmin(val('gMail'), $('#gPw', el).value, name); return finish();
        }
      } catch (x) { err(authMsg(x)); busy(b, false); }
    });

    screens.login();
  });
}
