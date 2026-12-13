// MeinTag – Benachrichtigungen per Web-Push (ohne Google).
// Aufgerufen von der Datenbank (private.notify) bei neuen Seiten, Reaktionen, Kommentaren,
// Video-Antworten, angenommenen Einladungen und stündlich ("tick") für Erinnerung und Flammen-Warnung.
// GET liefert den öffentlichen VAPID-Schlüssel, den die App zum Anmelden für Push braucht.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY") || (() => { try { return Object.values(JSON.parse(env("SUPABASE_SECRET_KEYS")))[0] as string; } catch { return ""; } })();
const db = createClient(env("SUPABASE_URL"), serviceKey(), { auth: { persistSession: false } });
const PUB = env("VAPID_PUBLIC_KEY"), PRIV = env("VAPID_PRIVATE_KEY");
if (PUB && PRIV) webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:meintag@example.org", PUB, PRIV);
const TZ = "Europe/Berlin";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type Kind = "pages" | "likes" | "videos" | "reminder" | "streak";
const berlin = (d = new Date(), tz = TZ) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
};

async function notify(uid: string, kind: Kind, title: string, body: string, link: string): Promise<number> {
  if (!PUB || !PRIV) return 0;
  const { data: m } = await db.from("members").select("settings").eq("id", uid).maybeSingle();
  const s = (m?.settings ?? {}) as Record<string, any>;
  if ((s.push ?? {})[kind] === false) return 0;
  if (s.quiet !== false) {
    const h = berlin(new Date(), s.timeZone || TZ).hour, from = s.quietFrom ?? 21, to = s.quietTo ?? 8;
    if (from > to ? (h >= from || h < to) : (h >= from && h < to)) return 0;
  }
  const { data: subs } = await db.from("push_subscriptions").select("endpoint, sub").eq("user_id", uid);
  let sent = 0;
  for (const x of subs ?? []) {
    try {
      await webpush.sendNotification(x.sub, JSON.stringify({ title, body, link, tag: kind }), { TTL: 60 * 60 * 12, urgency: "normal" });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subscriptions").delete().eq("endpoint", x.endpoint);
      else console.warn("push failed", e?.statusCode ?? "", e?.body ?? e?.message ?? e);
    }
  }
  return sent;
}

const owner = (pageId: string) => pageId.split("_")[0];

async function handle(type: string, d: Record<string, any>) {
  const who = d.name || "Jemand";
  switch (type) {
    case "reaction": return notify(owner(d.page_id), "likes", `${who} hat auf Ihre Seite reagiert ${d.emoji ?? ""}`.trim(), "Schauen Sie mal, wer an Sie denkt!", "#heute");
    case "comment": return notify(owner(d.page_id), "likes", `${who} hat kommentiert`, d.text || "", "#heute");
    case "video": return notify(owner(d.page_id), "videos", `${who} hat Ihnen eine Video-Antwort geschickt`, "Jetzt ansehen", "#heute");
    case "invite": return notify(d.to, "pages", `${who} ist jetzt bei MeinTag`, "Ihre Einladung wurde angenommen.", "#familie");
    case "page": {
      if (d.day !== berlin().day) return 0; // nur Seiten von heute melden
      const { data: cs } = await db.from("contacts").select("owner_id").eq("other_id", d.owner);
      let n = 0; for (const c of cs ?? []) n += await notify(c.owner_id, "pages", `${who} hat eine neue Tagesseite`, "Schauen Sie mal rein!", "#familie");
      return n;
    }
    case "tick": {
      const { day, hour } = berlin();
      const { data: subs } = await db.from("push_subscriptions").select("user_id");
      const ids = [...new Set((subs ?? []).map((s) => s.user_id as string))];
      let n = 0;
      if (hour === 9) {
        for (const id of ids) {
          const { count } = await db.from("pages").select("id", { count: "exact", head: true }).eq("owner_id", id).eq("day", day);
          if (!count) n += await notify(id, "reminder", "Guten Morgen!", "Ihre Tagesseite für heute wartet schon auf Sie.", "#heute");
        }
      }
      if (hour === 18) {
        const y = new Date(Date.now() - 864e5), yd = berlin(y).day;
        const { data: ms } = await db.from("members").select("id, streak_count, streak_last").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
        for (const m of ms ?? []) if (m.streak_last === yd && m.streak_count >= 2)
          n += await notify(m.id, "streak", `Ihre Flamme brennt seit ${m.streak_count} Tagen`, "Heute noch ein Herz oder einen Kommentar geben, sonst geht sie aus!", "#familie");
      }
      return n;
    }
  }
  return 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") return json({ vapidPublicKey: PUB });
  const secret = env("PUSH_SECRET");
  if (!secret || req.headers.get("x-meintag-secret") !== secret) return json({ error: "forbidden" }, 403);
  const { type, data } = await req.json().catch(() => ({}));
  try { return json({ ok: true, sent: await handle(String(type), data ?? {}) }); }
  catch (e) { console.error(e); return json({ ok: false }, 500); }
});
