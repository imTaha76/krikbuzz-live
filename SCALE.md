# Scale and operating limits

[Download the complete project](Krikbuzz-Render.zip) with all source directories, tests, CI configuration, screenshots and verification logs. Extract the ZIP before running the commands. Render builds from [app.tar.gz](app.tar.gz) using the root Dockerfile.

## What ran

In the isolated Linux Docker build, two independent Node processes on ports 3300 and 3301 shared PostgreSQL 15.20 and real Redis 7.0.15. Only 3300 ran timers for simulation and AI. The replica set SIMULATOR_DISABLED=1 and AI_WORKER_DISABLED=1. The build rejects any other worker count. Both accepted 25 WebSockets. All 150 measured live deliveries in the final build met the one-second threshold, with 7 ms p95 and maximum upper bounds. See build evidence (`evidence/current-build.json` in ZIP). Loopback avoids WAN latency. The [public app](https://krikbuzz-live-dbpw.onrender.com/) runs one service instance. No second production instance or paid broker was provisioned.

## Ordering and recovery

The primary locks the match row before advancing state or accepting a prediction. Sequence and prediction uniqueness are enforced in storage. Redis pub/sub distributes notifications. PostgreSQL is the replay authority. Clients use a saved seq. The server pages catch-up in groups of 500 and checks for missing persisted deliveries. It reuses serialized events for fan-out, monitors buffered bytes and removes closed peers. Heartbeats terminate silent clients. REST history freezes the upper sequence and streams 128-row pages with drain handling. Prefer /recent for startup. A full-history request can still consume substantial bandwidth. A transport failure mid-response requires retry from the last complete sequence.

The dedicated worker arrangement is configuration-based. If the primary dies, promote exactly one replacement after fencing the old worker. Automated leader failover was not tested. Redis pub/sub has no durable history for chat or leaderboard events. Refresh their snapshots on recovery. The simulator role controls automatic ticks. Authorized manual admin actions are independent.

## Capacity model

A 30-ball public sample averaged 3,241 JSON bytes per ball including the scorecard. At 100,000 fans and the default 2.5-second interval that implies roughly 324 MB per synchronized delivery and 130 MB/s average before framing, TLS, chat, AI or retransmissions. The one-second burst target alone needs roughly 2.6 Gbit/s aggregate. This is a projection from sample data (`evidence/public.json` in ZIP), not a benchmark at that size.

At that cadence a continuous match adds up to 34,560 delivery rows per day, or 1,036,800 in 30 days. Persisted JSON, indexes, WAL, chat, subscriptions and predictions add storage. Measure relation and index sizes before setting retention. Keep immutable deliveries available for replay, partition by time or fixture and test archive restoration. This release adds worker indexes, removes stale rate attempts, limits recent reads and pages push subscriptions. It does not erase match history.

The short churn test (`evidence/churn.txt` in ZIP) opened and closed 275 local sockets in groups of 25. After forced GC the Node heap rose from 21,001,696 to 21,854,560 bytes and RSS from 135,901,184 to 138,219,520. The sample includes warmup and live deliveries. It cannot rule out slow leaks. A longer stable-load run with heap snapshots and disconnect storms is required before a capacity claim.

## Before 100,000 fans

- Split sockets across measured gateway capacity behind a WebSocket-aware load balancer. Size for a synchronized burst, reconnect waves, file descriptors, slow consumers and instance loss. Benchmark delta events with periodic full snapshots.
- Cache snapshots and leaderboard totals. Repeated aggregation and prediction settlement inside a busy match transaction can dominate latency. Monitor lock time, DB pool wait, event-loop lag, publish lag, replay depth and push backlog.
- Move interactive Gemini budgets and IP limits into shared storage across replicas. The current in-memory budgets reset on restart. Per-user chat attempts already use PostgreSQL. Add durable worker leases, push retries and event outbox recovery before claiming resilient failover.
- Run sustained multi-host load with realistic chat and prediction writes in staging. Collect p99 and worst-case delivery bounds, heap plateaus and missed sequences. Do not extrapolate loopback results to internet clients.

