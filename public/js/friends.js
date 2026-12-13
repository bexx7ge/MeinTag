/* "Familie & Freunde": everyone I am connected with, who may see my pages, my family code and connecting. */
import {$, esc, toast, todayK} from './util.js';
import {social} from './social.js';

export async function renderFriends(root) {
  const cloud = social?.mode === 'cloud';
  let list = [];
  try { list = cloud ? await social.contacts() : (await social.feed(todayK())).map(p => ({id: p.ownerId || p.name, name: p.name, rel: p.rel || '', hidden: 0})); } catch (e) { list = []; }
  const row = c => `<li><div class="row"><span class="who" aria-hidden="true">${esc((c.name || '?').trim().charAt(0).toUpperCase())}</span><span><b>${esc(c.name)}</b>${c.rel ? ' · ' + esc(c.rel) : ''}${cloud ? '<br><span class="soft">Darf meine Seiten sehen:</span>' : ''}</span></span></div>
    ${cloud ? `<span class="up"><button type="button" class="btn2 ${c.hidden ? 'rd' : 'ok2'}" data-vis="${esc(c.id)}" data-now="${c.hidden ? 0 : 1}" aria-pressed="${c.hidden ? 'false' : 'true'}">${c.hidden ? 'NEIN' : 'JA'}</button><button type="button" class="btn2 gr" data-rm="${esc(c.id)}">Trennen</button></span>` : ''}</li>`;
  root.innerHTML = `
  <div class="set"><h2>Familie &amp; Freunde</h2>
    ${list.length ? `<p>Das sind alle, mit denen Sie verbunden sind (${list.length}).${cloud ? ' Mit <b>JA</b> oder <b>NEIN</b> bestimmen Sie, wer Ihre Seiten sehen darf.' : ''}</p><ul class="clist frl">${list.map(row).join('')}</ul>`
      : '<p>Noch niemand verbunden. Tragen Sie unten den Verbindungs-Code einer Person ein, oder lassen Sie sich einladen.</p>'}
    ${cloud ? '' : '<p class="note">Beispielpersonen: So sieht es aus, sobald MeinTag mit dem Server verbunden ist.</p>'}</div>
  ${cloud ? `<div class="set"><h2>Mit jemandem verbinden</h2>
    <p>Ihr <b>Verbindungs-Code</b>. Wer schon bei MeinTag ist, kann sich damit mit Ihnen verbinden:</p>
    <p><span class="code">${esc(social.code())}</span> <button type="button" class="btn2 gr" data-copy>Code kopieren</button></p>
    <h3><label for="sCode">Code von jemand anderem eintragen</label></h3>
    <input type="text" id="sCode" placeholder="z. B. K7M2QX" maxlength="8" autocapitalize="characters" autocomplete="off">
    <h3><label for="sRel">Wer ist das? (optional)</label></h3><input type="text" id="sRel" placeholder="z. B. Tochter, Enkel, Nachbarin" maxlength="30">
    <div class="up"><button type="button" class="btn2" data-add>Verbinden</button></div>
    <p class="soft">Neue Leute zu MeinTag einladen kann nur der Ersteller (Einstellungen).</p></div>` : ''}`;

  root.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-copy')) { try { await navigator.clipboard.writeText(social.code()); toast('Code kopiert'); } catch (err) { toast('Bitte den Code abschreiben: ' + social.code()); } }
    if (b.hasAttribute('data-add')) { const code = $('#sCode').value; if (!code.trim()) return toast('Bitte zuerst einen Code eintragen.');
      try { const name = await social.addContact(code, $('#sRel').value.trim()); toast(`Verbunden mit ${name}`); renderFriends(root); } catch (err) { toast(err.message || 'Verbinden hat nicht geklappt.'); } }
    if (b.dataset.vis) { const ok = b.dataset.now !== '1'; try { await social.setVisible(b.dataset.vis, ok); toast(ok ? 'Darf Ihre Seiten wieder sehen' : 'Sieht Ihre Seiten nicht mehr'); } catch (err) { toast('Das hat nicht geklappt.'); } renderFriends(root); }
    if (b.dataset.rm) { if (!b.dataset.sure) { b.dataset.sure = '1'; b.dataset.l0 = b.textContent; b.textContent = 'Wirklich trennen?'; setTimeout(() => { delete b.dataset.sure; b.textContent = b.dataset.l0; }, 4000); return; }
      await social.removeContact(b.dataset.rm); toast('Getrennt'); renderFriends(root); }
  };
}
