// MeinTag – Server auf Cloudflare: Anmeldung, Einladungen, Familie, Reaktionen, Fotos/Videos (R2), Web-Push.
// Die App-Dateien (../public) und diese Schnittstelle (/api/...) laufen unter derselben Adresse.
import { b64u, newVapid, sendPush, sendPushDetail, type Vapid } from "./push";

interface Env { DB: D1Database; MEDIA: R2Bucket; ASSETS: Fetcher; ADMIN_EMAIL?: string }
type Member = { id: string; email: string; name: string; admin: number; code: string; settings: string; streak_count: number; streak_last: string | null; avatar: string | null; avatar_shape: string; login_name: string | null; pin_salt: string | null; pin_hash: string | null; pin_fails: number; pin_locked_until: number; pw_salt: string; pw_hash: string };
type Ctx = { env: Env; req: Request; url: URL; ctx: ExecutionContext; me: Member | null };

const TZ = "Europe/Berlin";
const DAY = 864e5;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_MEDIA = 50 * 1024 * 1024;
const MAX_CHAT_MEDIA = 3 * 1024 * 1024;       // Chat-Fotos und Sprachnachrichten
const CHAT_MEDIA_DAYS = 30;                   // danach werden Chat-Fotos und -Sprachnachrichten gelöscht
const CHAT_TEXT_DAYS = 365;
// Obergrenze für alle Fotos und Videos zusammen. Bleibt unter den 10 GB, die bei Cloudflare R2 im Monat kostenlos sind.
const STORAGE_LIMIT = 8 * 1024 * 1024 * 1024;
const enc = new TextEncoder();

class HttpError extends Error { constructor(public status: number, public code: string) { super(code); } }
const bad = (code: string, status = 400) => new HttpError(status, code);

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

const hex = (b: ArrayBuffer | Uint8Array) => [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const randHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const randCode = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const safeEq = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

function berlin(d = new Date(), tz = TZ) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
const bump = (cnt: number, last: string | null, today: string) => {
  if (last === today) return cnt;
  return last === berlin(new Date(Date.now() - DAY)).day ? cnt + 1 : 1;
};

// ---------- Anmeldung ----------
// Das Passwort wird schon im Browser mit PBKDF2 zu einem 64-stelligen Schlüssel (pw) umgerechnet;
// der Server speichert davon nur einen gesalzenen SHA-256. Das spart Rechenzeit auf dem Server.
const validPw = (pw: unknown): pw is string => typeof pw === "string" && /^[0-9a-f]{64}$/.test(pw);
const cleanEmail = (e: unknown) => { const s = String(e ?? "").trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) || s.length > 120) throw bad("email_address_invalid"); return s; };
const cleanName = (n: unknown) => String(n ?? "").trim().slice(0, 30);

async function hashPw(pw: string) { const salt = randHex(16); return { salt, hash: await sha256(salt + ":" + pw) }; }

async function newSession(c: Ctx, userId: string): Promise<string> {
  const token = randHex(32);
  await c.env.DB.prepare("insert into sessions (token_hash, user_id, expires_at) values (?, ?, ?)").bind(await sha256(token), userId, Date.now() + 365 * DAY).run();
  c.ctx.waitUntil(c.env.DB.prepare("delete from sessions where expires_at < ?").bind(Date.now()).run());
  return `mt=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 86400}${c.url.protocol === "https:" ? "; Secure" : ""}`;
}

async function memberFromCookie(env: Env, req: Request): Promise<Member | null> {
  const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)mt=([0-9a-f]{64})/);
  if (!m) return null;
  return await env.DB.prepare("select m.* from sessions s join members m on m.id = s.user_id where s.token_hash = ? and s.expires_at > ?").bind(await sha256(m[1]), Date.now()).first<Member>();
}

async function throttle(env: Env, email: string, ok?: boolean, limit = 8) {
  const key = "fail:" + email, row = await env.DB.prepare("select value from kv where key = ?").bind(key).first<{ value: string }>();
  const st = row ? JSON.parse(row.value) as { n: number; t: number } : { n: 0, t: 0 };
  if (Date.now() - st.t > 15 * 60e3) { st.n = 0; }
  if (ok === undefined) { if (st.n >= limit) throw bad("over_request_rate_limit", 429); return; }
  const next = ok ? { n: 0, t: Date.now() } : { n: st.n + 1, t: Date.now() };
  await env.DB.prepare("insert into kv (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").bind(key, JSON.stringify(next)).run();
}

const publicMember = (m: Member) => ({ id: m.id, name: m.name, email: /@pin\.invalid$/.test(m.email) ? "" : m.email, loginName: m.login_name || "", admin: !!m.admin, code: m.code, settings: JSON.parse(m.settings || "{}"), streak: { n: m.streak_count, last: m.streak_last }, avatar: m.avatar || "", avatarShape: m.avatar_shape || "q" });

async function uniqueCode(env: Env) {
  for (;;) { const c = randCode(6); if (!(await env.DB.prepare("select 1 from members where code = ?").bind(c).first())) return c; }
}

/** Anmeldename: kurz, Buchstaben, Ziffern, Leerzeichen und Bindestrich. Gibt es ihn schon, wird eine Zahl angehängt. */
const cleanLogin = (n: unknown) => { const s = String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 24); if (s.length < 2 || !/^[\p{L}\p{N}][\p{L}\p{N} \-]*$/u.test(s)) throw bad("name_invalid"); return s.charAt(0).toUpperCase() + s.slice(1); };
async function uniqueLogin(env: Env, base: string) {
  for (let i = 1; i < 200; i++) { const cand = i === 1 ? base : `${base}-${i}`;
    if (!(await env.DB.prepare("select 1 from members where lower(login_name) = lower(?)").bind(cand).first())) return cand; }
  throw bad("name_invalid");
}
async function register(c: Ctx, body: any, admin: boolean): Promise<Response> {
  const usePin = !admin && body.pin === true;
  const id = crypto.randomUUID();
  const email = usePin ? `${id}@pin.invalid` : cleanEmail(body.email);
  const login = usePin ? await uniqueLogin(c.env, cleanLogin(body.name)) : null;
  const name = usePin ? login! : cleanName(body.name);
  if (!validPw(body.pw)) throw bad("weak_password");
  if (!name) throw bad("name_missing");
  if (!usePin && await c.env.DB.prepare("select 1 from members where email = ?").bind(email).first()) throw bad("user_already_exists");
  const now = Date.now(), { salt, hash } = await hashPw(body.pw), code = await uniqueCode(c.env);
  const st: D1PreparedStatement[] = [];
  let inv: any = null;
  if (admin) {
    if (await c.env.DB.prepare("select 1 from members limit 1").first()) throw bad("admin_exists");
    if (c.env.ADMIN_EMAIL && c.env.ADMIN_EMAIL.trim().toLowerCase() !== email) throw bad("admin_email_mismatch", 403);
  } else {
    const ic = String(body.invite ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    inv = await c.env.DB.prepare("select * from app_invites where code = ? and used = 0 and expires_at > ?").bind(ic, now).first();
    if (!inv) throw bad("invite_invalid");
  }
  st.push(c.env.DB.prepare("insert into members (id, email, name, admin, code, invite, pw_salt, pw_hash, created_at, login_name, pin_salt, pin_hash) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, email, name, admin ? 1 : 0, code, inv?.code ?? null, usePin ? randHex(16) : salt, usePin ? randHex(32) : hash, now, login, usePin ? salt : null, usePin ? hash : null));
  if (inv) {
    st.push(c.env.DB.prepare("update app_invites set used = 1, used_by = ?, used_name = ?, used_at = ? where code = ? and used = 0").bind(id, name, now, inv.code));
    // Eine Gruppe: die neue Person ist mit allen verbunden. Nur mit dem Einlader sehen sich beide sofort (JA), alle anderen Paare starten mit NEIN.
    st.push(c.env.DB.prepare("insert or ignore into contacts (owner_id, other_id, name, created_at, hidden) select ?, id, name, ?, case when id = ? then 0 else 1 end from members where id <> ?").bind(id, now, inv.by_id, id));
    st.push(c.env.DB.prepare("insert or ignore into contacts (owner_id, other_id, name, created_at, hidden) select id, ?, ?, ?, case when id = ? then 0 else 1 end from members where id <> ?").bind(id, name, now, inv.by_id, id));
  }
  if (inv?.ci_hour) st.push(c.env.DB.prepare("update members set settings = ? where id = ?").bind(JSON.stringify({ checkinOffer: { hour: inv.ci_hour, by: inv.by_id, byName: inv.by_name } }), id));
  await c.env.DB.batch(st);
  const cookie = await newSession(c, id);
  if (inv) c.ctx.waitUntil((async () => {
    await notify(c.env, inv.by_id, "pages", `${name} ist jetzt dabei`, "Ihre Einladung wurde angenommen.", "#freunde");
    const others = (await c.env.DB.prepare("select id from members where id <> ? and id <> ?").bind(id, inv.by_id).all<{ id: string }>()).results;
    for (const o of others) await notify(c.env, o.id, "pages", `${name} ist jetzt dabei`, "Unter „Familie & Freunde“ entscheiden Sie, ob die Person Ihre Tage sehen darf.", "#freunde");
  })());
  const me = await c.env.DB.prepare("select * from members where id = ?").bind(id).first<Member>();
  return json({ me: publicMember(me!) }, 200, { "Set-Cookie": cookie });
}

// ---------- Hilfen ----------
const need = (c: Ctx): Member => { if (!c.me) throw bad("not_signed_in", 401); return c.me; };
const needAdmin = (c: Ctx): Member => { const m = need(c); if (!m.admin) throw bad("not_admin", 403); return m; };
const ownerOf = (pageId: string) => pageId.split("_")[0];
async function canSee(env: Env, me: Member, owner: string) {
  if (me.id === owner) return true;
  const r = await env.DB.prepare("select hidden from contacts where owner_id = ? and other_id = ?").bind(owner, me.id).first<{ hidden: number }>();
  return !!r && !r.hidden; // der Besitzer kann einzelne Personen ausschließen
}
/** Vergangene Tage (älter als gestern) zeigt eine Person anderen nur, wenn sie das erlaubt hat. */
async function dayOpen(env: Env, owner: string, day: string) {
  const y = new Date(berlin().day + "T12:00:00Z"); y.setUTCDate(y.getUTCDate() - 1);
  if (day >= y.toISOString().slice(0, 10)) return true;
  const r = await env.DB.prepare("select settings from members where id = ?").bind(owner).first<{ settings: string }>();
  try { return JSON.parse(r?.settings || "{}").pastVisible === true; } catch { return false; }
}
const bodyJson = async (req: Request) => { try { return (await req.json()) as any; } catch { throw bad("bad_request"); } };
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

// ---------- Sterne-Serien und Benachrichtigungen ----------
async function activity(env: Env, me: Member, pageId: string, kind: "reaction" | "comment" | "video", extra: string, tname = "", tileIdx = -1) {
  const today = berlin().day, owner = ownerOf(pageId), st: D1PreparedStatement[] = [];
  st.push(env.DB.prepare("update members set streak_count = ?, streak_last = ? where id = ?").bind(bump(me.streak_count, me.streak_last, today), today, me.id));
  if (owner !== me.id) {
    const pair = [owner, me.id].sort().join("_");
    const f = await env.DB.prepare("select count, last_day from flames where pair = ?").bind(pair).first<{ count: number; last_day: string }>();
    st.push(env.DB.prepare("insert into flames (pair, count, last_day) values (?, ?, ?) on conflict (pair) do update set count = excluded.count, last_day = excluded.last_day")
      .bind(pair, bump(f?.count ?? 0, f?.last_day ?? null, today), today));
  }
  await env.DB.batch(st);
  if (owner === me.id) return;
  const who = me.name || "Jemand";
  // höchstens eine Meldung pro Person und 10 Minuten – gezählt wird nur, was wirklich zugestellt wurde
  const gk = `pn_${me.id}_${owner}`, lastP = await env.DB.prepare("select value from kv where key = ?").bind(gk).first<{ value: string }>();
  if (lastP && Date.now() - Number(lastP.value) < 600_000) return;
  const mark = async (n: number) => { if (n > 0) await env.DB.prepare("insert into kv (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").bind(gk, String(Date.now())).run(); };
  if (kind === "reaction") await mark(await notify(env, owner, "likes", `${who} hat auf Ihre Seite reagiert ${extra}`.trim(), "Schauen Sie mal, wer an Sie denkt!", "#heute"));
  if (kind === "comment") await mark(await notify(env, owner, "likes", tname ? `${who} hat „${tname}“ kommentiert` : `${who} hat kommentiert`, extra.slice(0, 80), tileIdx >= 0 ? `#heute/t${tileIdx}` : "#heute"));
  if (kind === "video") await mark(await notify(env, owner, "videos", `${who} hat Ihnen eine Video-Antwort geschickt`, "Jetzt ansehen", "#heute"));
}

async function getVapid(env: Env): Promise<Vapid> {
  const row = await env.DB.prepare("select value from kv where key = 'vapid'").first<{ value: string }>();
  if (row) return JSON.parse(row.value);
  const v = await newVapid();
  await env.DB.prepare("insert or ignore into kv (key, value) values ('vapid', ?)").bind(JSON.stringify(v)).run();
  const again = await env.DB.prepare("select value from kv where key = 'vapid'").first<{ value: string }>();
  return JSON.parse(again!.value);
}

const PUSH_SUBJECT = "https://meintag.bgrimm-48c.workers.dev";
type Kind = "pages" | "likes" | "videos" | "reminder" | "streak" | "chat" | "checkin";
async function notify(env: Env, uid: string, kind: Kind, title: string, body: string, link: string): Promise<number> {
  try {
    const m = await env.DB.prepare("select settings from members where id = ?").bind(uid).first<{ settings: string }>();
    if (!m) return 0;
    const s = JSON.parse(m.settings || "{}") as Record<string, any>;
    if ((s.push ?? {})[kind] === false) return 0;
    if (kind !== "chat" && s.quiet === true) { // Nachtruhe nur, wenn die Person sie selbst eingeschaltet hat (Chat-Meldungen kommen immer)
      const h = berlin(new Date(), s.timeZone || TZ).hour, from = s.quietFrom ?? 21, to = s.quietTo ?? 8;
      if (from > to ? h >= from || h < to : h >= from && h < to) return 0;
    }
    const subs = (await env.DB.prepare("select endpoint, sub from push_subscriptions where user_id = ?").bind(uid).all<{ endpoint: string; sub: string }>()).results;
    if (!subs.length) return 0;
    const v = await getVapid(env);
    let sent = 0;
    for (const x of subs) {
      try {
        const { status, text } = await sendPushDetail(JSON.parse(x.sub), { title, body, link, tag: kind }, v, PUSH_SUBJECT);
        await env.DB.prepare("insert into kv (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").bind(`pl_${uid}`, JSON.stringify({ at: Date.now(), kind, status, text: status < 300 ? "" : text })).run();
        if (status === 404 || status === 410) await env.DB.prepare("delete from push_subscriptions where endpoint = ?").bind(x.endpoint).run();
        else if (status < 300) sent++;
        else console.warn("push status", status);
      } catch (e) { console.warn("push failed", String(e)); }
    }
    return sent;
  } catch (e) { console.warn("notify", String(e)); return 0; }
}

/** "Wie geht es Ihnen?": morgens erinnern, abends (nur wenn ausdrücklich eingeschaltet) die gewählten Personen benachrichtigen. */
async function checkinTick(env: Env, day: string, hour: number) {
  try {
    const mem = (await env.DB.prepare("select id, name, settings from members where settings like '%\"checkin\"%'").all<{ id: string; name: string; settings: string }>()).results;
    for (const m of mem) {
      let c: any; try { c = JSON.parse(m.settings || "{}").checkin; } catch { continue; }
      if (!c?.on || (c.pauseUntil && String(c.pauseUntil) >= day)) continue;
      const wantMorning = hour === (c.hour ?? 9), wantNudge = !!c.nudge && hour === (c.nudgeHour ?? 18);
      if (!wantMorning && !wantNudge) continue;
      if (await env.DB.prepare("select 1 from checkins where owner_id = ? and day = ?").bind(m.id, day).first()) continue;
      if (wantMorning) await notify(env, m.id, "checkin", `Guten Morgen, ${m.name}!`, "Wie geht es Ihnen heute? Ein Tipp genügt.", "#wiegehts");
      if (wantNudge) for (const r of (await env.DB.prepare("select other_id from checkin_recipients where owner_id = ?").bind(m.id).all<{ other_id: string }>()).results)
        await notify(env, r.other_id, "checkin", `${m.name} hat heute noch nicht geantwortet`, "Vielleicht kurz anrufen?", "#familie");
    }
  } catch (e) { console.warn("checkinTick", String(e)); }
}

/** Nachts: alte Chat-Medien löschen (spart Speicher), sehr alte Chat-Texte ebenfalls. */
async function chatCleanup(env: Env) {
  try {
    const old = (await env.DB.prepare("select id, media from chat_msgs where media is not null and created_at < ? limit 200").bind(Date.now() - CHAT_MEDIA_DAYS * DAY).all<{ id: number; media: string }>()).results;
    let freed = 0;
    for (const r of old) { const h = await env.MEDIA.head(r.media); if (h) { freed += h.size; await env.MEDIA.delete(r.media); }
      await env.DB.prepare("update chat_msgs set media = null, expired = 1 where id = ?").bind(r.id).run(); }
    if (freed) await env.DB.prepare("update kv set value = cast(max(0, cast(value as integer) - ?) as text) where key = 'media_bytes'").bind(freed).run();
    await env.DB.prepare("delete from chat_msgs where created_at < ? and media is null").bind(Date.now() - CHAT_TEXT_DAYS * DAY).run();
  } catch (e) { console.warn("chatCleanup", String(e)); }
}

/** Stündlich: 9 Uhr Erinnerung an die Tagesseite, 18 Uhr Warnung, dass der Stern verblasst. */
async function tick(env: Env) {
  const { day, hour } = berlin();
  const users = (await env.DB.prepare("select distinct m.id, m.streak_count, m.streak_last from push_subscriptions p join members m on m.id = p.user_id").all<{ id: string; streak_count: number; streak_last: string | null }>()).results;
  if (hour === 3) { await chatCleanup(env); await env.DB.prepare("delete from checkins where day < ?").bind(berlin(new Date(Date.now() - 30 * DAY)).day).run().catch(() => {}); }
  await checkinTick(env, day, hour);
  if (hour === 9) for (const u of users) {
    if (!(await env.DB.prepare("select 1 from pages where owner_id = ? and day = ?").bind(u.id, day).first()))
      await notify(env, u.id, "reminder", "Guten Morgen!", "Ihre Tagesseite für heute wartet schon auf Sie.", "#heute");
  }
  if (hour === 18) {
    const yd = berlin(new Date(Date.now() - DAY)).day;
    for (const u of users) if (u.streak_last === yd && u.streak_count >= 2)
      await notify(env, u.id, "streak", `Ihr Stern leuchtet seit ${u.streak_count} Tagen`, "Heute noch auf eine Seite reagieren, sonst verblasst er!", "#familie");
  }
}

// ---------- Chat ----------
/** Chatten dürfen nur Personen, die sich gegenseitig sehen dürfen (beide JA). */
async function mutual(env: Env, a: string, b: string) {
  const r = await env.DB.prepare("select count(*) as n from contacts where hidden = 0 and ((owner_id = ? and other_id = ?) or (owner_id = ? and other_id = ?))").bind(a, b, b, a).first<{ n: number }>();
  return (r?.n ?? 0) === 2;
}
const chatMsg = (r: any, me: string) => ({ id: r.id, mine: r.from_id === me, kind: r.kind, body: r.body, media: r.media, dur: r.dur, at: r.created_at, read: !!r.read_at, expired: !!r.expired });

async function chatRoute(c: Ctx, p: string, M: string): Promise<Response | null> {
  const { env, req, url } = c; let m: RegExpMatchArray | null;
  if (!p.startsWith("/api/chat")) return null;
  const me = need(c);
  if (p === "/api/chat" && M === "GET") { // Übersicht: alle, mit denen ich chatten darf
    const rows = (await env.DB.prepare(`select c.other_id as id, c.name, m.avatar, m.avatar_shape as shape,
        coalesce(pr.muted,0) as muted, coalesce(pr.blocked,0) as blocked,
        (select count(*) from chat_msgs x where x.from_id = c.other_id and x.to_id = ?1 and x.read_at is null) as unread,
        (select max(id) from chat_msgs x where (x.from_id = c.other_id and x.to_id = ?1) or (x.from_id = ?1 and x.to_id = c.other_id)) as last_id
      from contacts c join members m on m.id = c.other_id
      join contacts back on back.owner_id = c.other_id and back.other_id = ?1 and back.hidden = 0
      left join chat_prefs pr on pr.owner_id = ?1 and pr.other_id = c.other_id
      where c.owner_id = ?1 and c.hidden = 0`).bind(me.id).all<any>()).results;
    const out = [];
    for (const r of rows) { let last = null; if (r.last_id) last = chatMsg(await env.DB.prepare("select * from chat_msgs where id = ?").bind(r.last_id).first<any>(), me.id);
      out.push({ id: r.id, name: r.name, avatar: r.avatar, shape: r.shape, muted: !!r.muted, blocked: !!r.blocked, unread: r.unread, last }); }
    return json({ people: out, unread: out.reduce((n, x) => n + (x.blocked ? 0 : x.unread), 0) });
  }
  if ((m = p.match(/^\/api\/chat\/([0-9a-f-]{36})$/))) {
    const other = m[1];
    if (!(await mutual(env, me.id, other))) throw bad("forbidden", 403);
    if (M === "GET") {
      const after = Math.max(0, Number(url.searchParams.get("after") || 0) || 0);
      const rows = (await env.DB.prepare(after ? "select * from chat_msgs where id > ?3 and ((from_id = ?1 and to_id = ?2) or (from_id = ?2 and to_id = ?1)) order by id limit 100"
        : "select * from (select * from chat_msgs where (from_id = ?1 and to_id = ?2) or (from_id = ?2 and to_id = ?1) order by id desc limit 60) order by id").bind(...(after ? [me.id, other, after] : [me.id, other])).all<any>()).results;
      await env.DB.prepare("update chat_msgs set read_at = ? where to_id = ? and from_id = ? and read_at is null").bind(Date.now(), me.id, other).run();
      const pr = await env.DB.prepare("select muted, blocked from chat_prefs where owner_id = ? and other_id = ?").bind(me.id, other).first<any>();
      const theirs = await env.DB.prepare("select blocked from chat_prefs where owner_id = ? and other_id = ?").bind(other, me.id).first<any>();
      return json({ msgs: rows.map((r) => chatMsg(r, me.id)), muted: !!pr?.muted, blocked: !!pr?.blocked, blockedByOther: !!theirs?.blocked });
    }
    if (M === "POST") {
      const b = await bodyJson(req);
      const kind = b.kind === "voice" ? "voice" : b.kind === "photo" ? "photo" : "text";
      const theirs = await env.DB.prepare("select blocked from chat_prefs where owner_id = ? and other_id = ?").bind(other, me.id).first<any>();
      if (theirs?.blocked) throw bad("chat_blocked", 403);
      const mine = await env.DB.prepare("select blocked from chat_prefs where owner_id = ? and other_id = ?").bind(me.id, other).first<any>();
      if (mine?.blocked) throw bad("you_blocked", 403);
      const recent = await env.DB.prepare("select count(*) as n from chat_msgs where from_id = ? and created_at > ?").bind(me.id, Date.now() - 60000).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 30) throw bad("too_fast", 429);
      let body = "", media: string | null = null, dur = 0;
      if (kind === "text") { body = String(b.body ?? "").trim().slice(0, 1500); if (!body) throw bad("bad_request"); }
      else { media = String(b.media || ""); if (!new RegExp(`^${me.id}/chat/[A-Za-z0-9._-]{1,80}$`).test(media) || !(await env.MEDIA.head(media))) throw bad("bad_request");
        dur = Math.min(60, Math.max(0, Math.round(Number(b.dur) || 0))); body = String(b.body ?? "").trim().slice(0, 300); }
      const now = Date.now();
      const r = await env.DB.prepare("insert into chat_msgs (from_id, to_id, kind, body, media, dur, created_at) values (?, ?, ?, ?, ?, ?, ?)").bind(me.id, other, kind, body, media, dur, now).run();
      // Benachrichtigung (höchstens eine alle 5 Minuten pro Gespräch, stumm geschaltete Personen nie)
      const muted = await env.DB.prepare("select muted from chat_prefs where owner_id = ? and other_id = ?").bind(other, me.id).first<any>();
      const prev = await env.DB.prepare("select count(*) as n from chat_msgs where from_id = ? and to_id = ? and read_at is null and created_at > ? and id <> ?").bind(me.id, other, now - 300000, r.meta.last_row_id).first<{ n: number }>();
      if (!muted?.muted && !(prev?.n)) c.ctx.waitUntil(notify(env, other, "chat", me.name || "Neue Nachricht", kind === "voice" ? "🎤 Sprachnachricht" : kind === "photo" ? "📷 Foto" : body.slice(0, 80), "#chat/" + me.id));
      return json({ id: r.meta.last_row_id });
    }
  }
  if ((m = p.match(/^\/api\/chat\/([0-9a-f-]{36})\/prefs$/)) && M === "PATCH") {
    const b = await bodyJson(req);
    await env.DB.prepare("insert into chat_prefs (owner_id, other_id, muted, blocked) values (?, ?, ?, ?) on conflict (owner_id, other_id) do update set muted = excluded.muted, blocked = excluded.blocked")
      .bind(me.id, m[1], b.muted ? 1 : 0, b.blocked ? 1 : 0).run();
    return json({ ok: true });
  }
  if ((m = p.match(/^\/api\/chat\/msg\/(\d+)$/)) && M === "DELETE") { // eigene Nachricht löschen
    const r = await env.DB.prepare("select media from chat_msgs where id = ? and from_id = ?").bind(Number(m[1]), me.id).first<{ media: string | null }>();
    if (!r) throw bad("not_found", 404);
    if (r.media) { const h = await env.MEDIA.head(r.media); if (h) { await env.MEDIA.delete(r.media); await env.DB.prepare("update kv set value = cast(max(0, cast(value as integer) - ?) as text) where key = 'media_bytes'").bind(h.size).run(); } }
    await env.DB.prepare("delete from chat_msgs where id = ?").bind(Number(m[1])).run();
    return json({ ok: true });
  }
  return null;
}

// ---------- Nachrichten (tagesschau.de, nur Überschrift, Anreißer und Link) ----------
type NewsItem = { t: string; s: string; u: string; d: string; r: string };
/** Höchstens einmal pro Stunde abrufen (Bedingung der tagesschau-API: nicht mehr als 60 Abrufe pro Stunde, nur private, nicht kommerzielle Nutzung). Bei Fehlern bleibt die letzte Liste erhalten. */
async function getNews(env: Env): Promise<{ items: NewsItem[]; at: number }> {
  const row = await env.DB.prepare("select value from kv where key = 'news'").first<{ value: string }>();
  let cached: { items: NewsItem[]; at: number } = { items: [], at: 0 };
  try { if (row) cached = JSON.parse(row.value); } catch { /* leer */ }
  if (cached.items.length && Date.now() - cached.at < 3600_000) return cached;
  try {
    const r = await fetch("https://www.tagesschau.de/api2u/news/", { headers: { "User-Agent": "MeinTag (privat, nicht kommerziell)", Accept: "application/json" }, cf: { cacheTtl: 600 } } as RequestInit);
    if (!r.ok) throw new Error("http " + r.status);
    const j = (await r.json()) as any;
    const clean = (x: unknown, n: number) => String(x ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, n);
    const items: NewsItem[] = (Array.isArray(j?.news) ? j.news : []).filter((n: any) => (n?.type === "story" || n?.type === undefined) && (n?.title || n?.topline)).map((n: any) => ({
      t: clean(n.title || n.topline, 160), s: clean(n.firstSentence, 300), u: String(n.detailsweb || n.shareURL || ""), d: String(n.date || "").slice(0, 25), r: clean(n.ressort, 20),
    })).filter((n: NewsItem) => /^https:\/\/(www\.)?tagesschau\.de\//.test(n.u) && n.t).slice(0, 12);
    if (!items.length) throw new Error("leer");
    cached = { items, at: Date.now() };
    await env.DB.prepare("insert into kv (key, value) values ('news', ?) on conflict (key) do update set value = excluded.value").bind(JSON.stringify(cached)).run();
  } catch (e) { console.warn("news", String(e)); }
  return cached;
}

// ---------- Fotos und Videos (R2) ----------
async function putMedia(c: Ctx, path: string): Promise<Response> {
  const me = need(c);
  if (!/^[0-9a-f-]{36}\/(media|replies|avatar|chat)\/[A-Za-z0-9._-]{1,80}$/.test(path) || path.split("/")[0] !== me.id) throw bad("forbidden", 403);
  const type = (c.req.headers.get("Content-Type") || "").split(";")[0];
  const chat = path.split("/")[1] === "chat";
  if (chat ? !/^(image|audio)\//.test(type) : !/^(image|video)\//.test(type)) throw bad("bad_type");
  const len = Number(c.req.headers.get("Content-Length") || 0);
  if (!len || !c.req.body) throw bad("length_required", 411);
  if (len > (chat ? MAX_CHAT_MEDIA : MAX_MEDIA)) throw bad("too_large", 413);
  const used = Number((await c.env.DB.prepare("select value from kv where key = 'media_bytes'").first<{ value: string }>())?.value ?? 0);
  const old = (await c.env.MEDIA.head(path))?.size ?? 0;
  if (used - old + len > STORAGE_LIMIT) throw bad("storage_full", 507);
  const obj = await c.env.MEDIA.put(path, c.req.body, { httpMetadata: { contentType: type } });
  await c.env.DB.prepare("insert into kv (key, value) values ('media_bytes', ?) on conflict (key) do update set value = cast(max(0, cast(value as integer) + ?) as text)")
    .bind(String(Math.max(0, obj.size - old)), obj.size - old).run();
  return json({ ok: true });
}

async function getMedia(c: Ctx, path: string): Promise<Response> {
  const me = need(c);
  const owner = path.split("/")[0];
  const isAvatar = path.split("/")[1] === "avatar";
  if (!/^[0-9a-f-]{36}$/.test(owner)) throw bad("forbidden", 403);
  if (isAvatar) { // Profilbilder sehen alle, die miteinander verbunden sind
    const k = owner === me.id ? 1 : await c.env.DB.prepare("select 1 from contacts where (owner_id = ? and other_id = ?) or (owner_id = ? and other_id = ?) limit 1").bind(owner, me.id, me.id, owner).first();
    if (!k) throw bad("forbidden", 403);
  } else if (path.split("/")[1] === "chat") { // Chat-Medien sehen nur Absender und Empfänger
    if (owner !== me.id && !(await c.env.DB.prepare("select 1 from chat_msgs where media = ? and to_id = ?").bind(path, me.id).first())) throw bad("forbidden", 403);
  } else if (!(await canSee(c.env, me, owner))) throw bad("forbidden", 403);
  const head = await c.env.MEDIA.head(path);
  if (!head) throw bad("not_found", 404);
  const size = head.size, h = new Headers({ "Content-Type": head.httpMetadata?.contentType || "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400", ETag: head.httpEtag });
  const m = (c.req.headers.get("Range") || "").match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const obj = await c.env.MEDIA.get(path, { range: { offset: start, length: end - start + 1 } });
    if (!obj) throw bad("not_found", 404);
    h.set("Content-Range", `bytes ${start}-${end}/${size}`); h.set("Content-Length", String(end - start + 1));
    return new Response(obj.body, { status: 206, headers: h });
  }
  const obj = await c.env.MEDIA.get(path);
  if (!obj) throw bad("not_found", 404);
  h.set("Content-Length", String(size));
  return new Response(obj.body, { headers: h });
}

// ---------- Schnittstelle ----------
async function route(c: Ctx): Promise<Response> {
  const { env, req, url } = c, p = url.pathname.replace(/\/+$/, ""), M = req.method;
  let m: RegExpMatchArray | null;

  if (p === "/api/hello" && M === "GET") {
    const v = await getVapid(env);
    return json({ app: "meintag", vapidPublicKey: v.publicKey, hasMembers: !!(await env.DB.prepare("select 1 from members limit 1").first()) });
  }
  if ((m = p.match(/^\/api\/invite\/([A-Za-z0-9]{4,16})$/)) && M === "GET") {
    const r = await env.DB.prepare("select by_name, name from app_invites where code = ? and used = 0 and expires_at > ?").bind(m[1].toUpperCase(), Date.now()).first();
    return r ? json(r) : json({ error: "invite_invalid" }, 404);
  }
  if (p === "/api/register" && M === "POST") return register(c, await bodyJson(req), false);
  if (p === "/api/register-pin" && M === "POST") { const b = await bodyJson(req); return register(c, { ...b, pin: true }, false); }
  if (p === "/api/login-pin" && M === "POST") {
    const b = await bodyJson(req), ip = req.headers.get("CF-Connecting-IP") || "x", ipKey = "pinip:" + ip;
    await throttle(env, ipKey, undefined, 30); // höchstens 30 Fehlversuche pro Gerät/Netz in 15 Minuten
    const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 24);
    const u = name && validPw(b.pw) ? await env.DB.prepare("select * from members where lower(login_name) = lower(?)").bind(name).first<Member>() : null;
    if (!u || !u.pin_hash) { await throttle(env, ipKey, false); throw bad("invalid_pin", 401); }
    if (u.pin_locked_until > Date.now()) throw bad("pin_locked", 429);
    if (!safeEq(await sha256(u.pin_salt + ":" + b.pw), u.pin_hash)) {
      const n = u.pin_fails + 1, until = n >= 15 ? 9e15 : n >= 10 ? Date.now() + DAY : n >= 5 && n % 5 === 0 ? Date.now() + 3600e3 : 0;
      await env.DB.prepare("update members set pin_fails = ?, pin_locked_until = ? where id = ?").bind(n, until, u.id).run();
      await throttle(env, ipKey, false); throw bad(until > Date.now() ? "pin_locked" : "invalid_pin", until > Date.now() ? 429 : 401);
    }
    await env.DB.prepare("update members set pin_fails = 0, pin_locked_until = 0 where id = ?").bind(u.id).run();
    return json({ me: publicMember(u) }, 200, { "Set-Cookie": await newSession(c, u.id) });
  }
  if (p === "/api/register-admin" && M === "POST") return register(c, await bodyJson(req), true);
  if (p === "/api/login" && M === "POST") {
    const b = await bodyJson(req), email = cleanEmail(b.email);
    await throttle(env, email);
    const u = validPw(b.pw) ? await env.DB.prepare("select * from members where email = ?").bind(email).first<Member>() : null;
    if (!u || !safeEq(await sha256(u.pw_salt + ":" + b.pw), u.pw_hash)) { await throttle(env, email, false); throw bad("invalid_credentials", 401); }
    await throttle(env, email, true);
    return json({ me: publicMember(u) }, 200, { "Set-Cookie": await newSession(c, u.id) });
  }
  if (p === "/api/logout" && M === "POST") {
    const t = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)mt=([0-9a-f]{64})/);
    if (t) await env.DB.prepare("delete from sessions where token_hash = ?").bind(await sha256(t[1])).run();
    return json({ ok: true }, 200, { "Set-Cookie": "mt=; Path=/; HttpOnly; Max-Age=0" });
  }

  // ab hier nur angemeldet
  if (p === "/api/news" && M === "GET") { need(c); return json(await getNews(env)); }
  if (p === "/api/me" && M === "GET") return json({ me: publicMember(need(c)) });
  if (p === "/api/me" && M === "PATCH") {
    const me = need(c), b = await bodyJson(req), st: D1PreparedStatement[] = [];
    if (typeof b.name === "string") { const n = cleanName(b.name); if (n) { st.push(env.DB.prepare("update members set name = ? where id = ?").bind(n, me.id), env.DB.prepare("update contacts set name = ? where other_id = ?").bind(n, me.id)); } }
    if (b.settings && typeof b.settings === "object") { const s = JSON.stringify({ ...JSON.parse(me.settings || "{}"), ...b.settings }); if (s.length < 4000) st.push(env.DB.prepare("update members set settings = ? where id = ?").bind(s, me.id)); }
    if (typeof b.avatar === "string") {
      const a = b.avatar; if (a && !new RegExp(`^${me.id}/avatar/[A-Za-z0-9._-]{1,80}$`).test(a)) throw bad("bad_request");
      const shape = b.avatarShape === "h" ? "h" : "q";
      st.push(env.DB.prepare("update members set avatar = ?, avatar_shape = ? where id = ?").bind(a || null, shape, me.id));
      if (me.avatar && me.avatar !== a) c.ctx.waitUntil(env.MEDIA.delete(me.avatar));
    }
    if (st.length) await env.DB.batch(st);
    return json({ me: publicMember((await env.DB.prepare("select * from members where id = ?").bind(me.id).first<Member>())!) });
  }
  if (p === "/api/me" && M === "DELETE") { // eigenes Konto löschen: Seiten, Fotos, Nachrichten, Kontakte, Anmeldungen
    const me = need(c), b = await bodyJson(req);
    if (me.admin) throw bad("admin_cannot_delete", 403); // der Ersteller hält die App zusammen
    await throttle(env, "del:" + me.id, undefined, 5);
    const viaMail = !/@pin\.invalid$/.test(me.email);
    const ok = validPw(b.pw) && (viaMail ? safeEq(await sha256(me.pw_salt + ":" + b.pw), me.pw_hash) : !!me.pin_hash && safeEq(await sha256(me.pin_salt + ":" + b.pw), me.pin_hash));
    if (!ok) { await throttle(env, "del:" + me.id, false); throw bad("invalid_credentials", 401); }
    let freed = 0, cursor: string | undefined;
    do { const l = await env.MEDIA.list({ prefix: me.id + "/", cursor, limit: 500 }); for (const o of l.objects) freed += o.size;
      if (l.objects.length) await env.MEDIA.delete(l.objects.map((o) => o.key)); cursor = l.truncated ? l.cursor : undefined; } while (cursor);
    if (freed) await env.DB.prepare("update kv set value = cast(max(0, cast(value as integer) - ?) as text) where key = 'media_bytes'").bind(freed).run();
    await env.DB.batch([env.DB.prepare("delete from sessions where user_id = ?").bind(me.id), env.DB.prepare("delete from push_subscriptions where user_id = ?").bind(me.id), env.DB.prepare("delete from members where id = ?").bind(me.id)]);
    return json({ ok: true }, 200, { "Set-Cookie": "mt=; Path=/; HttpOnly; Max-Age=0" });
  }
  if (p === "/api/checkin" && M === "GET") {
    const me = need(c), st = JSON.parse(me.settings || "{}");
    const to = (await env.DB.prepare("select other_id from checkin_recipients where owner_id = ?").bind(me.id).all<{ other_id: string }>()).results.map((r) => r.other_id);
    const t = await env.DB.prepare("select mood from checkins where owner_id = ? and day = ?").bind(me.id, berlin().day).first<{ mood: number }>();
    return json({ cfg: { on: false, hour: 9, nudge: false, nudgeHour: 18, pauseUntil: "", ...(st.checkin || {}) }, to, today: t?.mood ?? 0, offer: st.checkinOffer || null });
  }
  if (p === "/api/checkin" && M === "PUT") {
    const me = need(c), b = await bodyJson(req), st = JSON.parse(me.settings || "{}");
    const cur = { on: false, hour: 9, nudge: false, nudgeHour: 18, pauseUntil: "", ...(st.checkin || {}) };
    if (typeof b.on === "boolean") cur.on = b.on;
    if (Number.isInteger(b.hour) && b.hour >= 5 && b.hour <= 22) cur.hour = b.hour;
    if (typeof b.nudge === "boolean") cur.nudge = b.nudge;
    if (Number.isInteger(b.nudgeHour) && b.nudgeHour >= 12 && b.nudgeHour <= 22) cur.nudgeHour = b.nudgeHour;
    if (typeof b.pauseUntil === "string" && (b.pauseUntil === "" || isDay(b.pauseUntil))) cur.pauseUntil = b.pauseUntil;
    let to: string[] | null = null;
    if (Array.isArray(b.to)) { const want: string[] = [...new Set<string>(b.to.map((x: unknown) => String(x)))].filter((x) => /^[0-9a-f-]{36}$/.test(x) && x !== me.id).slice(0, 30); to = [];
      if (want.length) { const ph = want.map(() => "?").join(","); to = (await env.DB.prepare(`select id from members where id in (${ph})`).bind(...want).all<{ id: string }>()).results.map((r) => r.id); } }
    const stmts: D1PreparedStatement[] = [];
    if (to) { stmts.push(env.DB.prepare("delete from checkin_recipients where owner_id = ?").bind(me.id)); for (const o of to) stmts.push(env.DB.prepare("insert into checkin_recipients (owner_id, other_id) values (?, ?)").bind(me.id, o)); }
    const have = to ? to.length : Number((await env.DB.prepare("select count(*) as n from checkin_recipients where owner_id = ?").bind(me.id).first<{ n: number }>())?.n ?? 0);
    if (!cur.on || !have) cur.nudge = false; // Nachfrage nur mit eingeschalteter Frage und ausgewählten Personen
    st.checkin = cur; stmts.push(env.DB.prepare("update members set settings = ? where id = ?").bind(JSON.stringify(st), me.id));
    await env.DB.batch(stmts);
    return json({ cfg: cur });
  }
  if (p === "/api/checkin/answer" && M === "POST") {
    const me = need(c), b = await bodyJson(req), mood = Number(b.mood); if (![1, 2, 3].includes(mood)) throw bad("bad_request");
    const day = berlin().day, old = await env.DB.prepare("select mood from checkins where owner_id = ? and day = ?").bind(me.id, day).first<{ mood: number }>();
    await env.DB.prepare("insert into checkins (owner_id, day, mood, created_at) values (?, ?, ?, ?) on conflict (owner_id, day) do update set mood = excluded.mood, created_at = excluded.created_at").bind(me.id, day, mood, Date.now()).run();
    if (old?.mood !== mood) c.ctx.waitUntil((async () => {
      const label = mood === 1 ? "Heute gut 😊" : mood === 2 ? "Heute geht so 😐" : "Heute nicht so gut 😟";
      for (const r of (await env.DB.prepare("select other_id from checkin_recipients where owner_id = ?").bind(me.id).all<{ other_id: string }>()).results)
        await notify(env, r.other_id, "checkin", `${me.name}: ${label}`, "", "#familie");
    })());
    return json({ ok: true, to: Number((await env.DB.prepare("select count(*) as n from checkin_recipients where owner_id = ?").bind(me.id).first<{ n: number }>())?.n ?? 0) });
  }
  if (p === "/api/checkin/feed" && M === "GET") {
    const me = need(c);
    return json((await env.DB.prepare("select m.id, m.name, m.avatar, m.avatar_shape as shape, k.mood, k.created_at from checkin_recipients r join members m on m.id = r.owner_id join checkins k on k.owner_id = r.owner_id and k.day = ? where r.other_id = ? order by k.created_at desc").bind(berlin().day, me.id).all()).results);
  }
  if ((m = p.match(/^\/api\/members\/([0-9a-f-]{36})\/checkin-offer$/)) && M === "POST") { // Ersteller bereitet die Frage vor, die Person muss selbst zustimmen
    const me = needAdmin(c), b = await bodyJson(req), hour = Number.isInteger(b.hour) && b.hour >= 5 && b.hour <= 22 ? b.hour : 9;
    const r = await env.DB.prepare("select settings from members where id = ?").bind(m[1]).first<{ settings: string }>(); if (!r) throw bad("unknown_member", 404);
    const st = JSON.parse(r.settings || "{}"); if (st.checkin?.on) return json({ ok: true, already: true });
    st.checkinOffer = { hour, by: me.id, byName: me.name };
    await env.DB.prepare("update members set settings = ? where id = ?").bind(JSON.stringify(st), m[1]).run();
    return json({ ok: true });
  }
  if (p === "/api/pin" && M === "POST") { // eigene PIN festlegen oder ändern (Anmeldename = mein Name, falls noch keiner da ist)
    const me = need(c), b = await bodyJson(req); if (!validPw(b.pw)) throw bad("weak_password");
    const login = me.login_name || await uniqueLogin(env, cleanLogin(me.name)), { salt, hash } = await hashPw(b.pw);
    await env.DB.prepare("update members set login_name = ?, pin_salt = ?, pin_hash = ?, pin_fails = 0, pin_locked_until = 0 where id = ?").bind(login, salt, hash, me.id).run();
    return json({ me: publicMember((await env.DB.prepare("select * from members where id = ?").bind(me.id).first<Member>())!) });
  }
  if (p === "/api/password" && M === "POST") {
    const me = need(c), b = await bodyJson(req); if (!validPw(b.pw)) throw bad("weak_password");
    const { salt, hash } = await hashPw(b.pw);
    await env.DB.prepare("update members set pw_salt = ?, pw_hash = ? where id = ?").bind(salt, hash, me.id).run();
    return json({ ok: true });
  }

  { const cr = await chatRoute(c, p, M); if (cr) return cr; }
  if (p === "/api/contacts" && M === "GET") {
    const me = need(c);
    return json((await env.DB.prepare("select c.other_id as id, c.name, c.rel, c.hidden, m.avatar, m.avatar_shape as shape from contacts c join members m on m.id = c.other_id where c.owner_id = ? order by c.created_at").bind(me.id).all()).results);
  }
  if ((m = p.match(/^\/api\/contacts\/([0-9a-f-]{36})$/)) && M === "PATCH") {
    const me = need(c), b = await bodyJson(req);
    await env.DB.prepare("update contacts set hidden = ? where owner_id = ? and other_id = ?").bind(b.hidden ? 1 : 0, me.id, m[1]).run();
    return json({ ok: true });
  }



  if (p === "/api/invites" && M === "GET") {
    const me = needAdmin(c);
    return json((await env.DB.prepare("select code, name, used, used_name, expires_at from app_invites where by_id = ? order by created_at desc").bind(me.id).all()).results);
  }
  if (p === "/api/invites" && M === "POST") {
    const me = needAdmin(c), b = await bodyJson(req), now = Date.now();
    let code = ""; do { code = randCode(8); } while (await env.DB.prepare("select 1 from app_invites where code = ?").bind(code).first());
    await env.DB.prepare("insert into app_invites (code, by_id, by_name, name, created_at, expires_at, ci_hour) values (?, ?, ?, ?, ?, ?, ?)").bind(code, me.id, me.name, cleanName(b.name), now, now + 7 * DAY, Number.isInteger(b.checkin) && b.checkin >= 5 && b.checkin <= 22 ? b.checkin : null).run();
    return json({ code });
  }
  if ((m = p.match(/^\/api\/invites\/([A-Z0-9]{8})$/)) && M === "DELETE") {
    const me = needAdmin(c); await env.DB.prepare("delete from app_invites where code = ? and by_id = ?").bind(m[1], me.id).run(); return json({ ok: true });
  }
  if (p === "/api/push/test" && M === "POST") { // Test-Meldung an die eigenen Geräte, mit genauem Ergebnis
    const me = need(c), subs = (await env.DB.prepare("select endpoint, sub from push_subscriptions where user_id = ?").bind(me.id).all<{ endpoint: string; sub: string }>()).results;
    const v = await getVapid(env), out: any[] = [];
    for (const x of subs) { try { const r = await sendPushDetail(JSON.parse(x.sub), { title: "Test von MeinTag", body: "Wenn Sie das lesen, kommen Meldungen an.", link: "#heute", tag: "test" }, v, PUSH_SUBJECT);
      if (r.status === 404 || r.status === 410) await env.DB.prepare("delete from push_subscriptions where endpoint = ?").bind(x.endpoint).run();
      out.push({ host: new URL(x.endpoint).host, status: r.status, text: r.text }); } catch (e) { out.push({ host: "?", status: 0, text: String(e).slice(0, 120) }); } }
    return json({ devices: subs.length, results: out });
  }
  if (p === "/api/push/status" && M === "GET") { const me = need(c); return json({ devices: (await env.DB.prepare("select count(*) n from push_subscriptions where user_id = ?").bind(me.id).first<{ n: number }>())?.n ?? 0 }); }
  if (p === "/api/members" && M === "GET") {
    needAdmin(c); const pc = new Map<string, number>(), pl = new Map<string, any>();
    for (const r of (await env.DB.prepare("select user_id, count(*) n from push_subscriptions group by user_id").all<{ user_id: string; n: number }>()).results) pc.set(r.user_id, r.n);
    for (const r of (await env.DB.prepare("select key, value from kv where key like 'pl_%'").all<{ key: string; value: string }>()).results) { try { pl.set(r.key.slice(3), JSON.parse(r.value)); } catch { /* ignore */ } }
    return json((await env.DB.prepare("select id, name, email, login_name, (pin_locked_until > ?) as locked, created_at from members order by created_at").bind(Date.now()).all()).results.map((r: any) => ({ ...r, devices: pc.get(r.id) ?? 0, lastPush: pl.get(r.id) ?? null, email: /@pin\.invalid$/.test(r.email) ? "" : r.email })));
  }
  if ((m = p.match(/^\/api\/members\/([0-9a-f-]{36})\/pin$/)) && M === "POST") { // Ersteller vergibt eine neue PIN (hebt auch eine Sperre auf)
    needAdmin(c); const b = await bodyJson(req); if (!validPw(b.pw)) throw bad("weak_password");
    if (!(await env.DB.prepare("select 1 from members where id = ? and login_name is not null").bind(m[1]).first())) throw bad("no_login_name", 404);
    const { salt, hash } = await hashPw(b.pw);
    await env.DB.batch([env.DB.prepare("update members set pin_salt = ?, pin_hash = ?, pin_fails = 0, pin_locked_until = 0 where id = ?").bind(salt, hash, m[1]), env.DB.prepare("delete from sessions where user_id = ?").bind(m[1])]);
    return json({ ok: true });
  }
  if ((m = p.match(/^\/api\/members\/([0-9a-f-]{36})\/password$/)) && M === "POST") {
    needAdmin(c); const b = await bodyJson(req); if (!validPw(b.pw)) throw bad("weak_password");
    if (!(await env.DB.prepare("select 1 from members where id = ?").bind(m[1]).first())) throw bad("unknown_member", 404);
    const { salt, hash } = await hashPw(b.pw);
    await env.DB.batch([env.DB.prepare("update members set pw_salt = ?, pw_hash = ? where id = ?").bind(salt, hash, m[1]), env.DB.prepare("delete from sessions where user_id = ?").bind(m[1])]);
    return json({ ok: true });
  }

  if ((m = p.match(/^\/api\/pages\/(\d{4}-\d{2}-\d{2})$/)) && M === "PUT") {
    const me = need(c), b = await bodyJson(req), day = m[1], id = `${me.id}_${day}`;
    { // Ein Tag ist bis 10 Uhr am Folgetag änderbar, danach bleibt er so wie er ist
      const now = berlin(), next = new Date(day + "T12:00:00Z"); next.setUTCDate(next.getUTCDate() + 1);
      const nd = next.toISOString().slice(0, 10);
      if (now.day > nd || (now.day === nd && now.hour >= 10)) throw bad("day_locked", 403); }
    const slots = JSON.stringify(b.slots ?? []), media = JSON.stringify(b.media ?? {});
    if (slots.length > 400_000 || media.length > 100_000) throw bad("too_large", 413);
    const existed = await env.DB.prepare("select 1 from pages where id = ?").bind(id).first();
    await env.DB.prepare("insert into pages (id, owner_id, owner_name, day, look, slots, media, updated_at, bgm, shape) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (id) do update set shape = excluded.shape, bgm = excluded.bgm, owner_name = excluded.owner_name, look = excluded.look, slots = excluded.slots, media = excluded.media, updated_at = excluded.updated_at")
      .bind(id, me.id, me.name, day, String(b.look ?? "klassik").slice(0, 20), slots, media, Date.now(), Math.max(0, Math.min(99, Math.floor(Number(b.bgm) || 0))), /^[a-z0-9-]{1,24}$/.test(String(b.shape ?? "")) ? String(b.shape) : "").run();
    if (!existed && day === berlin().day) c.ctx.waitUntil((async () => {
      const cs = (await env.DB.prepare("select other_id from contacts where owner_id = ? and hidden = 0").bind(me.id).all<{ other_id: string }>()).results;
      for (const x of cs) await notify(env, x.other_id, "pages", `${me.name || "Jemand"} hat eine neue Tagesseite`, "Schauen Sie mal rein!", "#familie/" + me.id);
    })());
    return json({ ok: true });
  }
  if (p === "/api/feed" && M === "GET") {
    const me = need(c), day = url.searchParams.get("day") || ""; if (!isDay(day)) throw bad("bad_request");
    const cs = (await env.DB.prepare("select c.other_id, c.name, c.rel, m.avatar, m.avatar_shape from contacts c join members m on m.id = c.other_id where c.owner_id = ? order by c.created_at").bind(me.id).all<{ other_id: string; name: string; rel: string; avatar: string | null; avatar_shape: string }>()).results;
    const out = [];
    for (const x of cs) {
      // Seite nur zeigen, wenn die andere Person mich nicht ausgeschlossen hat
      const vis = await env.DB.prepare("select hidden from contacts where owner_id = ? and other_id = ?").bind(x.other_id, me.id).first<{ hidden: number }>();
      const past = !(await dayOpen(env, x.other_id, day));
      const pg = vis && !vis.hidden && !past ? await env.DB.prepare("select owner_name, look, slots, media, bgm, shape from pages where id = ?").bind(`${x.other_id}_${day}`).first<any>() : null;
      const fl = await env.DB.prepare("select count, last_day from flames where pair = ?").bind([me.id, x.other_id].sort().join("_")).first<any>();
      out.push({ ownerId: x.other_id, name: x.name, rel: x.rel, pastHidden: past, avatar: x.avatar || "", shape: x.avatar_shape, flame: fl ? { count: fl.count, last_day: fl.last_day } : null,
        page: pg ? { owner_name: pg.owner_name, bgm: pg.bgm, look: pg.look, shape: pg.shape || "", slots: JSON.parse(pg.slots), media: JSON.parse(pg.media) } : null });
    }
    return json(out);
  }

  if ((m = p.match(/^\/api\/pages\/([0-9a-f-]{36}_\d{4}-\d{2}-\d{2})\/(reactions|reaction|comments|videos)$/))) {
    const me = need(c), pageId = m[1], what = m[2];
    if (!(await canSee(env, me, ownerOf(pageId)))) throw bad("forbidden", 403);
    if (ownerOf(pageId) !== me.id && !(await dayOpen(env, ownerOf(pageId), pageId.slice(37)))) throw bad("forbidden", 403);
    if (what === "reactions" && M === "GET") {
      const [rx, cm, vd] = await Promise.all([
        env.DB.prepare("select author, name, emoji from reactions where page_id = ? order by at").bind(pageId).all<any>(),
        env.DB.prepare("select id, author, name, text, tile from comments where page_id = ? order by at").bind(pageId).all<any>(),
        env.DB.prepare("select author, name, path, thumb_path, dur from videos where page_id = ? order by at").bind(pageId).all<any>()]);
      return json({ reactions: rx.results, comments: cm.results, videos: vd.results });
    }
    if (!(await env.DB.prepare("select 1 from pages where id = ?").bind(pageId).first())) throw bad("no_page", 404);
    if (what === "reaction" && M === "PUT") {
      const b = await bodyJson(req), emoji = String(b.emoji ?? "").slice(0, 16); if (!emoji) throw bad("bad_request");
      const had = await env.DB.prepare("select 1 from reactions where page_id = ? and author = ?").bind(pageId, me.id).first();
      await env.DB.prepare("insert into reactions (page_id, author, name, emoji, at) values (?, ?, ?, ?, ?) on conflict (page_id, author) do update set emoji = excluded.emoji, name = excluded.name").bind(pageId, me.id, me.name, emoji, Date.now()).run();
      if (!had) await activity(env, me, pageId, "reaction", emoji);
      return json({ ok: true });
    }
    if (what === "reaction" && M === "DELETE") { await env.DB.prepare("delete from reactions where page_id = ? and author = ?").bind(pageId, me.id).run(); return json({ ok: true }); }
    if (what === "comments" && M === "POST") {
      const b = await bodyJson(req), text = String(b.text ?? "").trim().slice(0, 500); if (!text) throw bad("bad_request");
      const tile = Number.isInteger(b.tile) && b.tile >= 0 && b.tile < 60 ? b.tile : null;
      const r = await env.DB.prepare("insert into comments (page_id, author, name, text, tile, at) values (?, ?, ?, ?, ?, ?)").bind(pageId, me.id, me.name, text, tile, Date.now()).run();
      await activity(env, me, pageId, "comment", text, tile == null ? "" : String(b.tname ?? "").slice(0, 60), tile ?? -1); return json({ ok: true, id: r.meta.last_row_id });
    }
    if (what === "comments" && M === "DELETE") {
      const id = Number(url.searchParams.get("id")); if (!id) throw bad("bad_request");
      await env.DB.prepare("delete from comments where id = ? and author = ? and page_id = ?").bind(id, me.id, pageId).run(); return json({ ok: true });
    }
    if (what === "videos" && M === "POST") {
      const b = await bodyJson(req), path = String(b.path ?? ""), thumb = String(b.thumb ?? "");
      const dur = Math.min(10, Math.max(0, Number(b.dur) || 0));
      if (path.split("/")[0] !== me.id || (thumb && thumb.split("/")[0] !== me.id)) throw bad("forbidden", 403);
      await env.DB.prepare("insert into videos (page_id, author, name, path, thumb_path, dur, at) values (?, ?, ?, ?, ?, ?, ?)").bind(pageId, me.id, me.name, path, thumb, dur, Date.now()).run();
      await activity(env, me, pageId, "video", ""); return json({ ok: true });
    }
  }

  if (p === "/api/push" && M === "POST") {
    const me = need(c), b = await bodyJson(req), s = b.subscription;
    if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth || !/^https:\/\//.test(s.endpoint)) throw bad("bad_request");
    await env.DB.prepare("insert into push_subscriptions (endpoint, user_id, sub, created_at) values (?, ?, ?, ?) on conflict (endpoint) do update set user_id = excluded.user_id, sub = excluded.sub")
      .bind(s.endpoint, me.id, JSON.stringify({ endpoint: s.endpoint, keys: s.keys }), Date.now()).run();
    return json({ ok: true });
  }
  if ((m = p.match(/^\/api\/media\/(.+)$/))) {
    if (M === "PUT") return putMedia(c, m[1]);
    if (M === "GET" || M === "HEAD") return getMedia(c, m[1]);
  }
  throw bad("not_found", 404);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      const me = await memberFromCookie(env, req);
      return await route({ env, req, url, ctx, me });
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code }, e.status);
      console.error(e); return json({ error: "server_error" }, 500);
    }
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) { ctx.waitUntil(tick(env)); },
} satisfies ExportedHandler<Env>;
