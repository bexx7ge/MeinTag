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
  invite_invalid: 'Diese Einladung gibt es nicht mehr oder sie wurde schon benutzt. Bitte um eine neue bitten.',
  admin_exists: 'Es gibt schon einen Ersteller. Bitte um eine Einladung bitten.', not_signed_in: 'Bitte zuerst anmelden.'
};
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
 * h: {user(), signIn(mail, pw), signUp(mail, pw, name), signOut(), isMember(), join(code, name), becomeAdmin(name), readInvite(code)}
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

    async function afterSignIn(name) {
      if (await h.isMember()) return finish();
      if (code) { try { await h.join(code, name); return finish(); } catch (e) { code = ''; forgetInvite(); return screens.locked(authMsg(e)); } }
      screens.locked();
    }

    const screens = {
      async login(note = '') {
        if (code && !invite) { invite = await h.readInvite(code).catch(() => null); if (invite) return screens.register(); code = ''; forgetInvite(); }
        card('Anmelden', `${note ? `<p class="ok">${esc(note)}</p>` : '<p>Willkommen! Bitte mit Ihrer E-Mail und Ihrem Passwort anmelden.</p>'}
          <form data-f="login"><h3><label for="gMail">E-Mail</label></h3><input type="email" id="gMail" autocomplete="username" inputmode="email" required>
          ${pwField('Passwort', 'current-password')}
          <div class="up"><button class="btn2" type="submit">Anmelden</button></div></form>
          <p><button type="button" class="lnk" data-go="forgot">Passwort vergessen?</button></p>
          <p><button type="button" class="lnk" data-go="code">Ich habe eine Einladung bekommen</button></p>
          <p class="soft"><button type="button" class="lnk" data-go="admin">Ich habe MeinTag eingerichtet (erstes Konto)</button></p>`);
      },
      register() {
        const by = invite?.by_name ? `${invite.by_name} lädt Sie zu MeinTag ein.` : 'Sie wurden zu MeinTag eingeladen.';
        card('Willkommen bei MeinTag!', `<p><b>${esc(by)}</b> Legen Sie jetzt Ihr Konto an. E-Mail und Passwort brauchen Sie wieder, wenn Sie sich auf einem anderen Gerät anmelden – am besten aufschreiben.</p>
          <form data-f="register"><h3><label for="gName">Ihr Name</label></h3><input type="text" id="gName" value="${esc(invite?.name || '')}" placeholder="z. B. Ilse" maxlength="30" autocomplete="given-name" required>
          <h3><label for="gMail">E-Mail</label></h3><input type="email" id="gMail" autocomplete="username" inputmode="email" required>
          ${pwField('Passwort (mindestens 6 Zeichen)', 'new-password')}
          <div class="up"><button class="btn2" type="submit">Konto anlegen</button></div></form>
          <p><button type="button" class="lnk" data-go="login">Ich habe schon ein Konto – anmelden</button></p>`);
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
      },
      locked(msg = '') {
        card('Noch nicht freigeschaltet', `<p>Sie sind als <b>${esc(h.user()?.email || '')}</b> angemeldet, aber für MeinTag fehlt noch die Einladung. Bitte den Einladungs-Link öffnen oder den Code eintippen.</p>
          <div class="up"><button class="btn2" type="button" data-go="code">Code eintippen</button><button class="btn2 gr" type="button" data-out>Abmelden</button></div>`);
        if (msg) err(msg);
      }
    };

    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || b.type === 'submit') return;
      if (b.dataset.eye) { const i = $('#' + b.dataset.eye, el); i.type = i.type === 'password' ? 'text' : 'password'; return; }
      if (b.dataset.go) { if (b.dataset.go === 'login') { code = ''; invite = null; forgetInvite(); } return screens[b.dataset.go](); }
      if (b.hasAttribute('data-out')) { await h.signOut(); code = ''; forgetInvite(); return screens.login(); }
    });

    el.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target.dataset.f, b = $('button[type=submit]', e.target); err(''); busy(b, true);
      try {
        if (f === 'login') { await h.signIn(val('gMail'), $('#gPw', el).value); return await afterSignIn(''); }
        if (f === 'register') {
          const name = val('gName'); if (!name) throw new Error('Bitte Ihren Namen eintragen.');
          await h.signUp(val('gMail'), $('#gPw', el).value, name); return await afterSignIn(name);
        }
        if (f === 'code') {
          code = val('gCode').toUpperCase().replace(/[^A-Z0-9]/g, '');
          invite = await h.readInvite(code).catch(() => null);
          if (!invite) { code = ''; throw new Error('Diese Einladung gibt es nicht oder sie ist abgelaufen. Bitte um eine neue bitten.'); }
          sessionStorage.setItem('meintagInvite', code);
          return h.user() ? await afterSignIn('') : screens.register();
        }
        if (f === 'admin') {
          const name = val('gName');
          try { await h.signUp(val('gMail'), $('#gPw', el).value, name); }
          catch (x) { if (!/already|exists/.test((x.code || '') + (x.message || ''))) throw x; await h.signIn(val('gMail'), $('#gPw', el).value); }
          if (await h.isMember()) return finish();
          await h.becomeAdmin(name); return finish();
        }
      } catch (x) { err(authMsg(x)); busy(b, false); }
    });

    (async () => { if (h.user()) await afterSignIn(''); else screens.login(); })();
  });
}
