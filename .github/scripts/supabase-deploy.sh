#!/usr/bin/env bash
# Richtet die Supabase-Seite von MeinTag ein: Datenbank, Anmelde-Einstellungen, Push-Schlüssel, Funktionen.
# Läuft in GitHub Actions. Braucht: REF (Projekt-ID), SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD, SITE_URL.
set -euo pipefail
SB="npx --yes supabase@3.6.0 --yes"
API="https://api.supabase.com/v1/projects/$REF"
auth=(-H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json")
q() { node -e 'console.log(JSON.stringify({query: process.argv[1]}))' "$1" | curl -fsS -X POST "$API/database/query" "${auth[@]}" --data @- > /dev/null; }

echo "::group::Datenbank"
$SB link --project-ref "$REF" --password "$SUPABASE_DB_PASSWORD"
$SB db push --remote --password "$SUPABASE_DB_PASSWORD"
echo "::endgroup::"

echo "::group::Anmeldung (E-Mail und Passwort, ohne Bestätigungs-Mail)"
node -e 'const s=process.argv[1]; console.log(JSON.stringify({site_url:s, uri_allow_list:s+"**", mailer_autoconfirm:true, disable_signup:false, external_email_enabled:true, external_anonymous_users_enabled:false, password_min_length:6}))' "$SITE_URL" \
  | curl -fsS -X PATCH "$API/config/auth" "${auth[@]}" --data @- > /dev/null
echo "::endgroup::"

echo "::group::Push-Schlüssel und Funktionen"
if ! $SB secrets list --project-ref "$REF" | grep -q VAPID_PRIVATE_KEY; then
  keys=$(npx --yes web-push@3.6.7 generate-vapid-keys --json)
  pub=$(node -e 'console.log(JSON.parse(process.argv[1]).publicKey)' "$keys")
  priv=$(node -e 'console.log(JSON.parse(process.argv[1]).privateKey)' "$keys")
  echo "::add-mask::$priv"
  $SB secrets set --project-ref "$REF" "VAPID_PUBLIC_KEY=$pub" "VAPID_PRIVATE_KEY=$priv"
  echo "Neue Push-Schlüssel angelegt."
fi
secret=$(openssl rand -hex 24); echo "::add-mask::$secret"
$SB secrets set --project-ref "$REF" "PUSH_SECRET=$secret" "VAPID_SUBJECT=$SITE_URL"
$SB functions deploy push --project-ref "$REF" --no-verify-jwt --use-api
$SB functions deploy admin --project-ref "$REF" --no-verify-jwt --use-api
q "select private.set_push_target('https://$REF.supabase.co/functions/v1/push', '$secret')"
echo "::endgroup::"

echo "::group::App mit Supabase verbinden (config.js)"
key=$(curl -fsS "$API/api-keys?reveal=true" "${auth[@]}" | node -e '
  let s=""; process.stdin.on("data", d => s += d).on("end", () => { const a = JSON.parse(s);
    const k = a.find(x => x.type === "publishable") || a.find(x => x.name === "anon"); if (!k) process.exit(1); console.log(k.api_key); });')
cat > public/config.js <<CFG
/* Automatisch geschrieben beim Veröffentlichen. */
self.APP_CONFIG = { supabaseUrl: "https://$REF.supabase.co", supabaseKey: "$key" };
CFG
echo "::endgroup::"
