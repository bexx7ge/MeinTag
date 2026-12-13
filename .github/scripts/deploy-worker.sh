#!/usr/bin/env bash
# Richtet MeinTag bei Cloudflare ein und veröffentlicht es (Datenbank, Foto-Speicher, Anwendung, Zeitplan).
# Läuft in GitHub Actions im Ordner worker/. Braucht CLOUDFLARE_API_TOKEN und CLOUDFLARE_ACCOUNT_ID; optional ADMIN_EMAIL.
set -euo pipefail
W="npx wrangler"

echo "::group::Foto- und Video-Speicher (R2)"
if ! $W r2 bucket create meintag-media > /tmp/r2.log 2>&1; then
  cat /tmp/r2.log
  if ! grep -qiE "already exists|10004" /tmp/r2.log; then
    echo "::error::Der Foto-Speicher (R2) konnte nicht angelegt werden. Bitte in Cloudflare unter 'R2 Object Storage' einmal 'R2 aktivieren' wählen (siehe docs/EINRICHTUNG.md, Schritt 3)."; exit 1
  fi
fi
echo "::endgroup::"

echo "::group::Datenbank (D1)"
if ! $W d1 info meintag > /dev/null 2>&1; then $W d1 create meintag; fi
id=$($W d1 info meintag --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.uuid||j.database_id||j.id)})')
echo "Datenbank-ID: $id"
node -e '
  const fs=require("fs"); let t=fs.readFileSync("wrangler.jsonc","utf8");
  if(!t.includes("database_id")) t=t.replace(`"database_name": "meintag",`, `"database_name": "meintag", "database_id": "${process.argv[1]}",`);
  fs.writeFileSync("wrangler.jsonc",t);' "$id"
$W d1 migrations apply meintag --remote
echo "::endgroup::"

echo "::group::Veröffentlichen"
args=()
if [ -n "${ADMIN_EMAIL:-}" ]; then args+=(--var "ADMIN_EMAIL:${ADMIN_EMAIL}"); fi
$W deploy "${args[@]}" 2>&1 | tee /tmp/deploy.log
url=$(grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' /tmp/deploy.log | head -1 || true)
echo "::endgroup::"
if [ -n "$url" ]; then
  echo "MeinTag läuft unter: $url"
  { echo "### MeinTag ist veröffentlicht"; echo; echo "Adresse: **$url**"; } >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
fi
