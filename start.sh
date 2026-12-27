set -eu
if [ -n "${NEON_DATABASE_URL:-}" ] || [ "${MIGRATION_PAUSE:-0}" = "1" ]; then
  exec node server/transfer.js
fi
node node_modules/prisma/build/index.js migrate deploy
exec node server/index.js
