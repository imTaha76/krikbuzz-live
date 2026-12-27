# Krikbuzz Live Â· architecture and walkthrough

## Three-minute walkthrough

1. Open [Live Arena](https://krikbuzz-live-dbpw.onrender.com/). Watch the sequence advance, the latest delivery appear and the AI line arrive separately. Point out the run and wicket bars and the cumulative scoring comparison. The simulator alternates innings and fixtures under the same match ID.
2. Sign up as a fan. Lock the next over and view My predictions. The clock estimates time from remaining legal balls and the configured interval. Extras, an early innings end and manual deliveries change that estimate. The server accepts only the current window under a database lock.
3. Open two tabs. Send a friendly chat and ask for the top scorer. Compare the answer with the scorecard. Ask for tomorrow's weather to demonstrate the refusal. The model labels identify which path served the response.
4. Use the footer to reach [Diagnostics](https://krikbuzz-live-dbpw.onrender.com/diagnostics) choose Test reconnection. Keep another tab open to show uninterrupted play. The test pauses this browser socket for eight seconds, then counts consecutive replayed balls before ready. Expand View missed deliveries and match the highlighted sequence to a real ball. The dashboard latency is a midpoint estimate. Use tests/load.js for measured upper bounds.
5. Open the win estimate and Fall of wickets. Show an innings recap, then sign in and choose Enable & test push in the footer. Allow notifications on a compatible device. Use the microphone for an English question. Load Scorecard online before switching the browser offline and refreshing. Install app appears only if the browser offers installation.
6. [Real matches](https://krikbuzz-live-dbpw.onrender.com/matches) is an additional read-only scoreboard. Its slower external refresh is independent of the judged simulator.

## Data and delivery

```text
React Arena -- REST + bearer token --> Express --> Neon PostgreSQL
                                                      ^
Primary simulator -- lock match and commit ball ------+
    |
    +--> WebSocket hub --> live balls and replay --> React Arena
    |        |
    |        +--> Redis 7 (optional) --> replica hub --> other fans
    |
    +--> Web Push on wickets

Commentary and recap worker
    1. Read committed deliveries from PostgreSQL.
    2. Generate commentary or highlights with Gemini or local models.
    3. Save the result and publish it through the WebSocket hub.
```

PostgreSQL is authoritative. A ball and updated match state commit together. The socket registers before replay, buffers concurrent arrivals and drains through the high-water mark with sequence deduplication. A gap causes the client to reconnect from its last consecutive sequence. Redis provides fan-out across processes. History remains available without Redis.

Supported questions map to computed facts. The model may phrase an answer within validation limits. Unsupported questions are refused. Commentary uses delivery facts and validates generated text. The async worker can fall back to local generation. Moderation applies rules and the local classifier before the provider. On startup the AI worker runs two non-publishing checks when configured. The negative probe directly tests the provider verdict because local screening would intercept it. It uses the same provider prompt as chat. No user messages are included in diagnostics.

At 100,000 fans the synchronized socket burst and per-viewer reads become expensive first. Aggregate trend queries are shared for 1.2 seconds per process. The current browser still requests data on live sequence changes. Move those deltas into the event stream at scale. See [capacity and failure modes](SCALE.md).

## Deployment and limits

Node 22, Express, Prisma and PostgreSQL power the app. The repository Dockerfile runs the integration gate in an isolated Linux stage. Use /bin/sh start.sh on Render. Never put credentials into a build or the repository. Free hosting may sleep when idle. The simulator pauses after 45 seconds without viewers or match requests and resumes when a fan returns. Diagnostics counts open sockets on the responding process, including multiple tabs. One production process is configured. Real Redis verification uses two isolated backends.

