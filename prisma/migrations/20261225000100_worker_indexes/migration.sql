CREATE INDEX IF NOT EXISTS "Ball_pending_created" ON "Ball" ("createdAt") WHERE commentary IS NULL;
CREATE INDEX IF NOT EXISTS "Ball_completed_seq" ON "Ball" ("seq") WHERE score->>'ended'='true';
CREATE INDEX IF NOT EXISTS "ChatAttempt_time" ON "ChatAttempt" ("createdAt");
