#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."

export NODE_ENV=production
export BENGIE_HOSTED=1
export BENGIE_DATA=./data

for file in package.json package-lock.json server/index.js dist/index.html; do
  if [ ! -f "$file" ]; then
    echo "Bestand ontbreekt: $file. Pak de volledige BengieBot-zip uit in /home/container." >&2
    exit 1
  fi
done

# Cache the Linux dependencies separately from user data. The stamp is written
# only after npm ci succeeds, so a failed installation is retried on startup.
stamp=node_modules/.bengie-install
signature=$(node -e '
  const [major, minor] = process.versions.node.split(".").map(Number)
  if (major < 24 || (major === 24 && minor < 13)) {
    console.error("BengieBot heeft Node.js 24.13 of hoger nodig.")
    process.exit(1)
  }
  const port = Number(process.env.SERVER_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Wijs in Pterodactyl een primaire poort toe (SERVER_PORT).")
    process.exit(1)
  }
  const fs = require("node:fs")
  const hash = require("node:crypto").createHash("sha256")
  hash.update([process.platform, process.arch, process.versions.modules].join("/"))
  for (const file of ["package.json", "package-lock.json"]) hash.update(fs.readFileSync(file))
  console.log(hash.digest("hex"))
')

if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$signature" ] ||
   ! node -e 'for (const name of ["acme-client", "discord.js", "express", "multer", "zod"]) require.resolve(name); require("sharp")' 2>/dev/null; then
  echo "BengieBot installeert de benodigde pakketten."
  (
    unset DISCORD_TOKEN BENGIE_ADMIN_PASSWORD DISCORD_CLIENT_SECRET BENGIE_DUCKDNS_TOKEN
    npm ci --omit=dev --no-audit --no-fund
  )
  printf '%s\n' "$signature" > "$stamp"
fi

if [ -f updates/BengieBot.zip ]; then
  # Apply with the current dependencies, then let the new release check its own.
  if ! node scripts/update.js --apply || [ -f updates/BengieBot.zip ]; then
    echo "De update is niet afgerond. Controleer de melding hierboven." >&2
    echo "Verwijder via Files het bestand updates/BengieBot.zip en start de server opnieuw." >&2
    exit 1
  fi
  exec sh hosting/start.sh
fi

exec node server/index.js
