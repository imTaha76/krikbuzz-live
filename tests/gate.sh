#!/bin/sh
set -eu
export PATH=/usr/lib/postgresql/15/bin:$PATH
export LC_ALL=C
redis-server --version | grep 'v=7\.'
redis-server --bind 127.0.0.1 --port 16379 --dir /tmp --save '' --appendonly no >/tmp/redis-check.log 2>&1 &
pid=$!
export PGDATA=/tmp/krikbuzz-test-db
trap 'kill "$pid" 2>/dev/null || true; pg_ctl stop -m fast -w >/dev/null 2>&1 || true' EXIT
initdb --locale=C -E UTF8 -U krikbuzz --auth=trust >/dev/null
pg_ctl -o "-k /tmp -h 127.0.0.1 -p 55432" -l /tmp/pg-test.log start -w
createdb -h 127.0.0.1 -p 55432 -U krikbuzz krikbuzz
export TEST_REDIS_URL=redis://127.0.0.1:16379
export GEMINI_API_KEY='' VAPID_PRIVATE_KEY='' VAPID_PUBLIC_KEY='' BROWSER_TEST=0
node --test tests/unit.test.js
timeout 150 node tests/local.js --isolated-gate > /tmp/results.log 2>&1 || { tail -110 /tmp/results.log; cat /tmp/redis-check.log; exit 1; }
grep 'starting PostgreSQL' /tmp/pg-test.log >> /tmp/results.log
grep -E 'Broker version|Worker roles|Prediction race|Leaderboard matched|Replica |Cross-instance recap|BENCHMARK|ok 1' /tmp/results.log
node tests/proof.js
