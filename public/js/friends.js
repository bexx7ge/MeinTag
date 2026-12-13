/* "Familie & Freunde": everyone in the group and who may see my pages. */
import {$, esc, toast, todayK} from './util.js';
import {social} from './social.js';
import {avatarHTML} from './avatar.js';

export async function renderFriends(root) {
  const cloud = social?.mode === 'cloud';
  let list = [];
  try { list = cloud ? await social.contacts() : (await social.feed(todayK())).map(p => ({id: p.ownerId || p.name, name: p.name, rel: p.rel || '', hidden: 0})); } catch (e) { list = []; }
  const row = c => `<li><div class="row">${avatarHTML(c)}<span><b>${esc(c.name)}</b>${c.rel ? ' · ' + esc(c.rel) : ''}${cloud ? '<br><span class="soft">Darf meine Seiten sehen:</span>' : ''}</span></span></div>
    ${cloud ? `<span class="up"><button type="button" class="btn2" data-chat="${esc(c.id)}">Schreiben</button><button type="button" class="btn2 ${c.hidden ? 'rd' : 'ok2'}" data-vis="${esc(c.id)}" data-now="${c.hidden ? 0 : 1}" aria-pressed="${c.hidden ? 'false' : 'true'}">${c.hidden ? 'NEIN' : 'JA'}</button></span>` : ''}</li>`;
  root.innerHTML = `
  <div class="set"><h2>Familie &amp; Freunde</h2>
    ${list.length ? `<p>Das sind alle in Ihrer Gruppe (${list.length}).${cloud ? ' Mit <b>JA</b> oder <b>NEIN</b> bestimmen Sie, wer Ihre Seiten sehen darf. Sie können das jederzeit ändern. Neue Personen stehen zuerst auf NEIN.' : ''}</p><ul class="clist frl">${list.map(row).join('')}</ul>`
      : '<p>Noch niemand in der Gruppe. Wer von Ihnen eingeladen wird oder Sie eingeladen hat, erscheint hier automatisch.</p>'}
    ${cloud ? '' : '<p class="note">Beispielpersonen: So sieht es aus, sobald MeinTag mit dem Server verbunden ist.</p>'}</div>`;

  root.onclick = async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.chat) { location.hash = '#chat/' + b.dataset.chat; return; }
    if (b.dataset.vis) { const ok = b.dataset.now !== '1'; try { await social.setVisible(b.dataset.vis, ok); toast(ok ? 'Darf Ihre Seiten wieder sehen' : 'Sieht Ihre Seiten nicht mehr'); } catch (err) { toast('Das hat nicht geklappt.'); } renderFriends(root); }
  };
}
