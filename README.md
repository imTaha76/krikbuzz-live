# Krikbuzz Live

[Open Arena](https://krikbuzz-live-dbpw.onrender.com/) · [Verification](Verification.md) · [Scaling](SCALE.md) · [Latest isolated build evidence](https://krikbuzz-live-dbpw.onrender.com/verification.json)

[Live Arena](https://krikbuzz-live-dbpw.onrender.com/) is the homepage for the always-live demo. [Diagnostics](https://krikbuzz-live-dbpw.onrender.com/diagnostics) shows instance metrics and an eight-second replay test. See the [walkthrough and architecture diagram](ARCHITECTURE.md). The countdown is an estimate. Server-side locking decides acceptance.

[Real matches](https://krikbuzz-live-dbpw.onrender.com/matches) displays real cricket fixtures, scores and match status from the public [ESPN scoreboard](https://www.espn.com/cricket/scores). GET /api/live shares a 20-second server cache. Visible tabs check every 25 seconds. Feed availability, coverage and latency depend on ESPN. This is an unofficial integration with no delivery guarantee. For a production launch confirm redistribution rights and arrange a supported feed. Set LIVE_CHECK=1 alongside BROWSER_TEST=1 for the optional online browser test.

[Demo arena](https://krikbuzz-live-dbpw.onrender.com/?demo) runs a continuously simulated India vs Australia T20 fixture. Rosters, scoring rules and delivery probabilities are demo inputs. The server computes the scores, player figures, predictions and highlights. There is no official match schedule. Ask about the current fixture, score, target, top scorer or run rate. Unsupported facts are refused.

## Fan features

- Disconnect briefly while the Arena is open, then reconnect. What did I miss? counts runs including extras, wickets, fours and sixes separately for each innings. A server-selected AI commentary line highlights a recovered delivery. Gemini can rank candidates but can only return an index. Without provider capacity a wicket or the highest-scoring delivery takes priority. All missed balls replay. The card keeps the most recent 100.
- The win estimate compares 1,200 reproducible simulations of the remainder of play. It uses the same distribution as the demo engine and an independent random stream seeded by sequence. A draw is shown separately. Estimates apply only to the demo and can round to zero. Expand the estimate for details and Fall of wickets for each stand.
- Partnership runs include extras and balls count legal deliveries. The connected count measures open tabs on the serving process, including repeat connections by one person.
- My predictions shows exact-hit accuracy and consecutive exact picks among settled entries in the latest 20 picks. Adjacent buckets still earn three points.
- Open Diagnostics from the footer to demonstrate replay without interrupting the simulator. The real fixtures page is read-only. Wicket and boundary celebrations are confined to live play and respect reduced motion.

## Start locally

Use Node 22, npm and Docker Compose. Copy .env.example to .env and replace JWT_SECRET with a fresh random value of at least 32 characters. Keep local credentials private. Leave ADMIN_EMAIL and ADMIN_PASSWORD empty unless creating a separate new admin. An existing account is never promoted by startup. No provider key is required.

```sh
docker compose --profile scale up --build
```

Open http://localhost:3000 and http://localhost:3001 for the replica. Compose runs migrations. For a single app omit the scale profile. For native development run the following after setting .env and starting only the databases.

```sh
docker compose up -d postgres redis
npm ci
npm run db:generate
npm run db:migrate
npm run build
npm start
```

Use HTTPS away from localhost. The Render startup command is /bin/sh start.sh. The source ZIP uses a normal Docker build context. Render builds from the source tree. The verification stage creates disposable loopback PostgreSQL and Redis services and copies only the test report into the runtime from that stage.

## Verification commands

Use a clean shell without production variables. The local harness creates a disposable database, a fan and a separate test admin. Never point contract tests at a shared deployment. On Windows set CHROMIUM_PATH to the Chrome executable and use PowerShell environment syntax. On Linux use an unprivileged user for local PostgreSQL.

```sh
npm ci
npm run db:generate
npm run build
npm test
node tests/recaps.js
npm audit
npx playwright install chromium
BROWSER_TEST=1 npm run test:local
node tests/local.js --churn
docker build --no-cache --progress=plain -t krikbuzz-check .
```

The last command runs tests/gate.sh with real Redis 7 and PostgreSQL 15, two Node processes, the contract suite and the 25 + 25 client benchmark. Inspect /verification.json on a running image. tests/load.js is read-only and accepts BASE_URL plus optional SECOND_URL. Run only against authorized hosts.

## REST and sockets

All routes below start with /api. Send JSON and Authorization Bearer tokens on protected routes.

| Method and path | Contract |
|---|---|
| POST auth/signup, auth/login | name, email, password for signup. Email and password for login. Returns token and user. |
| GET matches, matches/:id, matches/:id/recent | List, snapshot, recent 30 balls and latest two recaps |
| GET matches/:id/balls?since=N | Ordered balls after a nonnegative integer through the request snapshot |
| GET or POST matches/:id/predictions | Authenticated history or submit innings, over and bucket 0-5, 6-10 or 11+. Conflict returns 409. |
| GET matches/:id/leaderboard | Ranked fan totals |
| GET or POST matches/:id/chat | History or authenticated text. Abuse 422, rate limit 429. |
| POST matches/:id/ask | question returns answer, source and asOfSeq |
| POST matches/:id/simulate | Admin only. Advances one delivery. |
| GET admin/ai | Admin only. Current process AI budget and cooldown |
| GET diagnostics, matches/demo/trends | Instance metrics, forecasts, partnerships, dismissals and over totals |
| GET matches/demo/recap?since=N&through=M | Highlight from the exclusive lower and inclusive upper sequence bounds, up to 100 deliveries |
| GET health, clock, push/key | Service status, clock sample and public push key |
| POST or DELETE push/subscribe | Authenticated browser subscription or endpoint removal |
| POST push/receipt | Short-lived display acknowledgement |

Connect to /ws?matchId=demo&since=N with the last applied sequence. Apply missing balls in order, then watch for ready and live events. Refresh the snapshot after reconnect for non-ball state.

## AI and notifications

Set GEMINI_API_KEY on the server only if using an existing project. GEMINI_MODEL defaults to gemini-3.1-flash-lite. GEMINI_RPM and GEMINI_RPD default to 8 and 100 per process. Adjust downward to the available [project quota](https://aistudio.google.com/docs/rate-limits). These are application limits, never a billing control. Commentary gets a capped share of requests. At most two provider calls run together. Duplicate requests share a pending result. During cooldown work falls back locally without blocking ball publication.

A daily quota signal waits until at least midnight Pacific. Minute or token limits honor retry hints with exponential backoff and jitter. Ambiguous responses remain unknown. Check Render logs for Gemini cooldown and compare the model and project in AI Studio. No automatic paid tier switch. Local word trigrams generate commentary, a classifier and rules screen chat, supported questions use stored facts, and TextRank ranks recap facts. Gemini can phrase validated answers, write commentary, moderate chat and select recap facts. Chat text may be sent to Gemini when enabled.

For push use a stable VAPID key pair and contact subject in server settings. Sign in, enable the bell and allow notifications. For device and offline checks see Verification.md.




## Free-tier operation and database cutover

On-demand simulation is the default. A match request or open match socket keeps play active. After 45 seconds without viewers or match requests the worker stops generating deliveries and polling PostgreSQL. Closing a hidden Arena socket after one minute reduces idle activity. Redis forwards audience presence from replicas. Return to resume from the stored sequence. Offline and background notifications require an active match. The health endpoint never wakes the simulator. SIMULATOR_ALWAYS_ON=1 restores continuous play on infrastructure with sufficient capacity.

Use a separate empty Neon Free database and the direct TLS URL. Do not paste credentials into the repository or logs. The Render start command must be /bin/sh start.sh. With the original DATABASE_URL still set, deploy MIGRATION_PAUSE=1 alone and wait for the old service to drain. Confirm /api/health returns maintenance true. During this brief window fans see a maintenance response. Then set NEON_DATABASE_URL in Render secrets, leaving the pause flag in place. The launcher migrates the target schema and copies all eight application tables from a read-only consistent snapshot into one transaction. It checks row counts and per-table digests before committing. A completed marker prevents reimport. A failed initial copy leaves the source intact. Restore the original configuration before accepting writes if the cutover fails.

After verification, replace DATABASE_URL with the same Neon URL and remove both temporary variables in one deploy. Keep the original database as a fallback until satisfied. Do not roll back to a stale copy after accepting new writes without reconciling the changes. Run node tests/transfer.js for an isolated transfer rehearsal on a developer workstation. Never use production URLs for local tests.

Neon Free has finite compute, transfer and storage. Check usage on the provider dashboard. Render Free can sleep and take time to wake. There is no uptime guarantee.
