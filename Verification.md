# Krikbuzz Live · fan experience release

[Live Arena](https://krikbuzz-live-dbpw.onrender.com/) · [Release commit](https://github.com/imTaha76/krikbuzz-live/commit/b3fda1baf38b659595928d5a5a32e4de7b9bab45) · [GitHub CI](https://github.com/imTaha76/krikbuzz-live/actions/runs/51927470484)

| Check | Evidence |
|---|---|
| Public delivery | [50 clients and 150 ordered updates](evidence/fan-live.txt) on a warm Render instance. Maximum upper bound 333 ms, p95 332 ms. Ordered replay passed. |
| Two-instance test | [Build evidence](evidence/fan-redis.json) with 25 sockets per backend, real Redis and shared PostgreSQL. Maximum upper bound 8 ms. This is a separate Linux loopback test. |
| Replay recap | [Chrome offline test](evidence/fan.txt) recovered three balls and displayed their highlight and rows. In [public diagnostics](https://krikbuzz-live-dbpw.onrender.com/diagnostics) sequences 45399–45402 scored 2, 1, 0, 1. Gemini selected the local line for 45399. All four runs matched the recap. |
| Forecast and stands | [15 unit tests](evidence/fan-unit.txt) and the local REST contract suite checked sample totals, win, loss, tie, extras and dismissals. Each estimate uses 1,200 continuations under the simulator rules. |
| Fan features | [Separate local Chrome check](evidence/fan-ui.txt) observed a settled 10-point pick with 100% accuracy and a streak of one, all three live celebrations and a 360 px viewport with no horizontal overflow. [Stand and falls](evidence/outlook.png) · [Mobile](evidence/mobile.png) · [Recap](evidence/recap.png) |
| Scope | Connected tabs are counted per server. Recap details are capped at 100 balls, while socket replay is independent. Estimates and streaks are scoped to the demo. Real fixtures are read-only. Public hosting is one free instance subject to idle sleep. |

## Earlier release evidence

The sections below describe prior builds and retain their measurements for comparison.

## Krikbuzz Live verification · 26 December 2026

## Final deployed checks

[GitHub commit](https://github.com/imTaha76/krikbuzz-live/commit/7b3f2f431323a5efde1d4911423e5ae7eb091b6d) · [Successful Linux CI](https://github.com/imTaha76/krikbuzz-live/actions/runs/51925358628)

- [Public benchmark](evidence/native-live.txt) measured 150 ordered deliveries to 50 clients across three live sequences. Conservative p95 was 339 ms, maximum 382 ms, replay passed. The public diagnostics page independently recovered four missed deliveries after the eight-second pause.
- [Native Docker gate](evidence/native-redis.json) recorded two processes, one simulator, Redis 7.0.15 and PostgreSQL 15.20. All 150 arrivals across 25 + 25 sockets had upper bounds at or below 9 ms. The duplicate race produced one success and eleven conflicts. The replica received chat, commentary, 124 ordered deliveries, a settled leaderboard entry and a persisted recap.
- [Production diagnostics](evidence/native-diagnostics.json) showed the running 2.5-second simulator, single public server, zero pending commentary rows at sampling and Gemini allow/block results from fixed private checks. No abusive chat was published.
- Render runtime logs showed push accepted and service-worker display acknowledgement for wickets 44953 and 44957 on the final deployment. Acknowledgement confirms the browser notification API resolved. Banner visibility depends on OS settings. Speech submission was tested with an injected transcript. Physical microphone recognition and installation on a personal device remain manual.
- The Real matches page returned ten external fixtures during the check. They remain read-only and independent of the simulation. Render can sleep on the free plan. The benchmark covers a warm instance.

## Arena release

The [latest local checks](evidence/arena.txt) cover the restored homepage, current fixture chart totals, lock timer, history, real fixtures, mobile navigation, voice transcript, offline reload and diagnostics. Chrome recovered four deliveries during an eight-second pause. A separate 50-client test measured 150 live arrivals with a 16 ms maximum and 15 ms p95 upper bound. All [13 unit tests](evidence/unit.txt) passed. See [diagnostics screenshot](evidence/diagnostics.png), [mobile](evidence/mobile.png), [desktop](evidence/desktop.png) and [walkthrough](ARCHITECTURE.md). The deployed build publishes its own current results at /verification.json. Physical microphone input and OS push presentation require a device. The startup moderation check sends two fixed prompts privately when a provider key is present.

## Previous production baseline · 25 December 2026

[Public Arena](https://krikbuzz-live-dbpw.onrender.com/) · [Final Linux test record](evidence/current-build.json) · [Local integration log](evidence/final-local.txt) · [Public benchmark](evidence/final-live.txt) · [Test commands](README.md) · [Capacity analysis](SCALE.md)

**Disposition.** Submitted for hackathon evaluation with test evidence and explicit limits. No numerical award is assumed. The free public service runs one backend. Two independent backends ran in an isolated build environment. Production testing used reads, WebSocket connections and match questions. Write tests ran against disposable PostgreSQL with isolated users. The only production schema update in this audit added indexes. No paid services, production role changes, forced live wickets or destructive production tests.

## Mandatory requirements

| ID | Evidence and scope | Remaining limits |
|---|---|---|
| M1 | [Contract suite](tests/contract.test.js) exercised signup ignoring a requested admin role, login, bad password 401, anonymous simulation 401, fan simulation 403 and test admin success. Fan AI diagnostics returned 403. Production code uses bcrypt cost 12, signed 12-hour JWTs and server-side user roles. | No production admin created or tested. |
| M2 | [Unit tests](evidence/unit.txt) include extras, legal overs, wickets, run rate, innings transitions and prediction windows. REST replay checked contiguous seq and legal-ball overs. Final Linux integration asserted complete history past 128 rows. | Simulation uses fixed teams, rosters and event probabilities. Statistics derive from deliveries. No external feed or independent audit of every historical row. |
| M3 | Public final run 50 clients, 150/150 ordered, p95 and max upper bounds 337 ms. Local final max 11 ms. Two-process final max 7 ms. Reconnected from the last sequence, checked two missed deliveries then the next live one. | Short samples from one client host. No worldwide guarantee or 100,000-client result. |
| M4 | Twelve simultaneous submissions yielded one creation and eleven conflicts. A stale window returned 409. Unit tests cover a first-ball wide and bucket scoring. Replica leaderboard matched 10 persisted points, local run matched 3. | Concurrency sample covers duplicate submissions and a separate late attempt. No exhaustive interleaving proof. |
| M5 | Primary chat reached the replica. Empty input 400, anonymous 401, two abusive examples 422 and sixth attempt 429. Five attempts per user per rolling ten seconds include rejected abuse. | Local model and rule path exercised. Gemini moderation implemented, no real provider chat verdict captured. No public chat was posted. Classifiers can misclassify. |
| M6a | [Final API sample](evidence/final-public.json) includes seven Gemini lines in 30 recent deliveries and local generation. Tests cover delivery types and rejection of invalid model text. The worker reads pending rows after persistence, independently of socket delivery. | No claim that every historical ball used Gemini. Pending rows may temporarily lack text. Generation can lag under pressure. |
| M6b | Production Gemini returned S. Gill with 68 runs at seq 33456. Ticket price was refused at 33457. Controlled tests reject altered numbers, unsupported questions and injection wording. Fixture timing distinguishes known starts from unavailable future schedules. | Questions map to supported facts. Unknown wording may be refused. |
| M7 | [Desktop](evidence/desktop.png) 1440×1000 and [mobile](evidence/mobile.png) 390×844 in Chrome. Automated checks cover horizontal fit, Enter, Escape, dialog and current navigation semantics, loading and failed snapshot alert, signup, prediction, chat and questions. Arena styling retained. | Empty states reviewed in source. No full assistive-technology session, WCAG certification or cross-browser matrix. |

## Redis, recaps and bonus features

**G1.** The [final build](https://krikbuzz-live-dbpw.onrender.com/verification.json) ran Redis 7.0.15 and shared PostgreSQL 15.20 on Linux loopback. One simulator and AI worker on 3300, both timers disabled on 3301. The replica observed 124 ordered deliveries during the contract scenario, including admin-driven advancement. The test verified chat, persisted leaderboard totals, commentary and a stored recap through the second socket. A separate 25 + 25 fan test checked ordering, replay across instances and timing. The earlier [8 ms real Redis run](evidence/redis7.json) preceded the history paging patch. No emulated broker contributed to these results.

**G2.** The replica received three distinct TextRank highlights matching the saved recap and final score. [Seeded validation](evidence/recaps.txt) ran 12,021 deliveries across 100 completed innings, checking 300 highlights against scorecard fields. The [public sample](evidence/public.json) shows two Gemini-ranked sets. Gemini selects two distinct indices from stored facts. The score and result occupy slot one. This does not establish historical completeness across worker outages.

**Push.** The user's earlier screenshot confirms native Google Chrome notification delivery for T. Head at AUS 140/3. During this audit Render reported one push service acceptance each for seq 33328, 33346, 33365, 33366 and final release seq 33449. No fresh service worker display receipt appeared in the observed logs. Acceptance alone cannot establish device display. In the subscribed Chrome profile reload Arena, check bell and site permissions, allow OS banners, background the tab and wait for a simulated wicket. Compare the OS notification with the live score and look for Wicket displayed by service worker in logs. A receipt indicates the notification API resolved, not that the user saw it.

**Offline.** The browser test cached the scorecard, disabled browser networking, reloaded and checked table rows. See [offline screenshot](evidence/offline.png). A first online visit is required. Offline data is a saved snapshot.

**Voice.** Chrome exposed speech recognition, notifications and push. An injected English transcript reached the real local question endpoint. For physical validation open the HTTPS site in Chrome, choose Ask AI, tap the microphone, grant microphone access and say “What is the run rate?” Check the transcript and automatic answer against the score at submission. Deny permission and verify typed input still works. Speech support depends on browser, permission, microphone and recognition service. Physical recognition was not tested.

## AI diagnostics

The earlier generic 429 logs lacked quota identifiers. No new production 429 was seen in the sampled release logs. It would be unjustified to attribute the earlier errors to a specific quota. Unit tests used controlled errors for minute, daily and unknown signals, duplicate suppression and cooldown. The 429 in the Linux unit log is synthetic. See [Google quota guidance](https://aistudio.google.com/docs/rate-limits) and [provider code](server/provider.js). Compare the affected model's project counters in AI Studio with the sanitized runtime kind and retryAt. Daily exhaustion waits through Pacific midnight, rate limits honor retry hints with exponential backoff, and unknown causes stay unknown. The scheduler bounds concurrency and reserves interactive capacity. Budgets are process-local, do not meter exact provider tokens and reset on restart. Scorecard answers, refusals, trigram lines and Gemini results carry source metadata. Live chat returns moderationSource, which is not retained in historical chat.

## Engineering evidence

- [Build](evidence/build.txt), [unit](evidence/unit.txt), [integration and Chrome](evidence/final-local.txt), [dependency audit](evidence/audit.json) and [memory samples](evidence/churn.txt). npm audit initially reported five high-severity entries. Updated Zod and Prisma dependency overrides reduced the final reported count to zero. This is a dependency and defensive code review, not a penetration test.
- Reviewed role checks, validation, password handling, push endpoints, sequence ranges, transactional locking, uniqueness, reconnect handoff and slow peers. Fixed missing-user password timing disparity, tightened input handling, indexed worker queries and paged history and push reads. Full JSON history still scales with requested bytes. See SCALE.md for residual risks.
- [Latency method](tests/load.js) intersects six clock sample intervals per host before and after the run. For server sample S between client send A and receive B, the client-minus-server offset lies in [A−S,B−S]. Subtract the smallest observed interval lower bound from receive time minus createdAt. Final public offset bounds were 114 to 375 ms. This assumes stable clocks and comparable DB and server time. Measurements end at WebSocket receipt, excluding browser rendering. An [earlier public run](evidence/live-load.txt) reached 508 ms. Both runs stayed under one second.
- REST coverage follows the supplied requirements and the [route list](README.md). Checks include healthy and missing matches, invalid cursors, authentication, predictions, chat, questions, leaderboard and admin actions. There was no separate machine-readable contract to certify every optional response field. The release gate stops on a failed Linux contract, replica, load or ordering assertion.



