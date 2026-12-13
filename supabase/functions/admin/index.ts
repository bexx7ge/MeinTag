// MeinTag – Hilfen nur für den Ersteller: einem Mitglied ein neues Passwort geben
// (falls jemand es vergessen hat; E-Mails zum Zurücksetzen braucht es dann nicht).
import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY") || (() => { try { return Object.values(JSON.parse(env("SUPABASE_SECRET_KEYS")))[0] as string; } catch { return ""; } })();
const db = createClient(env("SUPABASE_URL"), serviceKey(), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CH = "abcdefghjkmnpqrstuvwxyz23456789";
const tempPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CH[b % CH.length]).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(token);
  if (!u?.user) return json({ error: "not_signed_in" }, 401);
  const { data: me } = await db.from("members").select("admin").eq("id", u.user.id).maybeSingle();
  if (!me?.admin) return json({ error: "not_admin" }, 403);
  const { action, user_id } = await req.json().catch(() => ({}));
  if (action === "reset_password" && typeof user_id === "string") {
    const { data: m } = await db.from("members").select("id").eq("id", user_id).maybeSingle();
    if (!m) return json({ error: "unknown_member" }, 404);
    const password = tempPassword();
    const { error } = await db.auth.admin.updateUserById(user_id, { password });
    if (error) return json({ error: error.message }, 500);
    return json({ password });
  }
  return json({ error: "unknown_action" }, 400);
});
