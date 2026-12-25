# Krikbuzz Live — 20-Minute Technical Walkthrough

Use this guide to explain the architecture, data invariants, real-time guarantees, AI grounding, and scalability trade-offs during an evaluator walkthrough.

---

## 1. High-Level Architecture (2 min)

Krikbuzz Live is a modular full-stack application served from a single HTTP + WebSocket port (`3000`):

- **Frontend (`src/`)**: React 19, Vite, TypeScript, Tailwind CSS v4, Lucide icons, and `vite-plugin-pwa` for offline scorecard caching.
- **API Server (`server/app.ts`)**: Express REST API with Zod validation, scoped CORS, sliding-window rate limiting, JWT/cookie auth, and role-based access control.
- **Real-Time Hub (`server.ts`, `server/broadcaster.ts`)**: Native `ws` WebSocket server mounted at `/ws?matchId=demo&since=0` behind a pluggable `MatchEventBus` interface (in-memory by default, ready for Redis Pub/Sub).
- **Match Simulator (`server/match-engine.ts`)**: Single authoritative interval per match ID (`demo`) producing one realistic delivery every 3 seconds (supports optional deterministic `SIMULATOR_SEED`).
- **Database (`server/db.ts`)**: SQLite (`node:sqlite` `DatabaseSync`, WAL mode) with foreign keys, atomic transactions, unique constraints, and lookup indexes.
- **AI Layer (`server/ai.ts`)**: Server-side `@google/genai` SDK (`gemini-helium` via Interactions API) with automatic deterministic fallbacks when `GEMINI_API_KEY` is unset.

---

## 2. Database Schema & Invariants (2 min)

Defined in `server/db.ts`:

| Table | Key Columns & Constraints | Purpose |
|---|---|---|
| `users` | `id`, `email UNIQUE`, `password_hash`, `name`, `role ('fan' \| 'admin')` | Persistent accounts & RBAC |
| `matches` | `id`, `status`, `overs_limit`, `current_innings_number`, `target_runs`, `result_text` | Match metadata (`demo` seeded on boot) |
| `innings` | `UNIQUE(match_id, innings_number)`, `total_runs`, `wickets`, `legal_balls`, extras | Fast current innings state |
| `balls` | `UNIQUE(match_id, seq)`, `over_number`, `ball_in_over`, `is_legal`, `is_wicket` | Immutable ball-by-ball ledger |
| `commentary` | `ball_id UNIQUE`, `match_id`, `seq`, `text`, `source` | Async persisted AI/fallback lines |
| `predictions` | `UNIQUE(match_id, innings_number, over_number, user_id)`, `bucket`, `points_awarded` | One pick per user/innings/over |
| `chat_messages` | `match_id`, `user_id`, `username`, `text`, `moderation_status` | Persisted approved fan chat |
| `innings_summaries` | `UNIQUE(match_id, innings_number)`, `summary_text`, `highlights_json` | Cached 3-highlight summaries |

**Critical Indexes**: `idx_balls_match_seq`, `idx_balls_match_innings_over`, `idx_commentary_match_seq`, `idx_predictions_lookup`, `idx_predictions_user`, `idx_users_email`, `idx_chat_match_created`.

**Legal Ball Counting (`server/cricket-logic.ts`, `server/match-engine.ts`)**:
- Wides (`extra_type='wide'`) and no-balls (`extra_type='noball'`) set `is_legal = 0` and do **not** increment `legal_balls` or over count.
- Byes and leg-byes increment `legal_balls` and team runs, but are excluded from bowler runs conceded.
- Overs format directly from `legal_balls` (`Math.floor(n/6) + "." + (n%6)`).

---

## 3. Authentication & Security Flow (2 min)

Implemented in `server/auth.ts` and `server/app.ts`:

1. **Passwords**: Hashed with `bcryptjs` (salt rounds `10`). Plaintext passwords are never stored or returned.
2. **JWT Signing**: Uses `process.env.JWT_SECRET` (with a random 32-byte in-memory fallback when unset). Tokens carry `sub`, `email`, `name`, `role` and expire in 7 days.
3. **Dual Transport**:
   - Browser sessions use an `HttpOnly; SameSite=None; Secure; Partitioned` cookie over HTTPS (`SameSite=Lax` on local HTTP) so tokens are never stored in `localStorage`.
   - API clients and tests can also pass `Authorization: Bearer <token>`.
4. **Role-Based Authorization**:
   - `/api/auth/signup` always assigns role `'fan'`.
   - First-run admin setup (`POST /api/auth/setup-admin`) locks itself permanently (`403`) once any admin exists.
   - `POST /api/matches/:id/simulate` uses `requireAdmin` middleware—returns `401` if unauthenticated, `403` for fans.
   - User identity is always taken from `req.user.id` verified on the server, never from request bodies.

---

## 4. Sequence Numbers & Single-Simulator Engine (2 min)

Implemented in `server/match-engine.ts`:

- `startSimulator('demo')` checks `this.timers.has(matchId)` so there is **exactly one simulator loop per match**, never one per connected client.
- Inside `generateDelivery()`, the database transaction opens with `BEGIN IMMEDIATE`, queries `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?`, computes `seq = max_seq + 1`, inserts the ball row, updates innings totals, scores predictions if the over ended, and commits atomically.
- The `UNIQUE(match_id, seq)` constraint guarantees no duplicate sequence numbers even across restarts.
- Optional `SIMULATOR_SEED` enables reproducible sequences for testing via a Mulberry32 PRNG.

---

## 5. Race-Free WebSocket Replay-to-Live Handoff (3 min)

Implemented in `server/broadcaster.ts` and `src/hooks/useMatchSocket.ts`:

**The Race Condition**: If a server fetches missed balls from the DB and *then* subscribes the client to live broadcasts, any ball committed between those two steps is silently lost.

**How we prevent it** (`MatchBroadcaster.attachClient`):
1. Immediately register the client in `this.clients.get(matchId)` with `replaying = true` and an empty `buffer[]`.
2. Query and send all persisted balls with `seq > sinceSeq`, advancing `sub.lastSentSeq` as each replayed ball goes out.
3. While replay is running, any incoming live event is appended to `sub.buffer[]` instead of interleaving out of order.
4. Once replay finishes, drain `sub.buffer[]` through `deliverToClient()`, which drops any ball with `seq <= sub.lastSentSeq`.
5. Flip `replaying = false` and emit `{ type: 'replay_complete', lastSeq }`.

On the client (`useMatchSocket.ts`), `seenSeqsRef` provides a second idempotent guard against duplicate processing, and reconnects automatically resume from `lastSeqRef.current`.

---

## 6. Prediction Locking & Scoring (2 min)

Implemented in `server/cricket-logic.ts`, `server/app.ts`, and `server/match-engine.ts`:

- Accepts `{ innings, over, bucket }` (and aliases `inningsNumber`, `overNumber`) on `POST /api/matches/:id/predictions`.
- **Locking**: `computeNextPredictableOver()` returns the next unstarted over. Once the first ball of Over `N` is bowled, requests targeting Over `N` are rejected with HTTP `409`.
- **Duplicate Prevention**: Database `UNIQUE(match_id, innings_number, over_number, user_id)` returns HTTP `409`.
- **Scoring**: When the 6th legal ball of an over (or end of innings) commits, `scorePendingPredictions()` runs inside the same transaction:
  - Exact bucket (`0-5`, `6-10`, `11+`): **10 points**
  - Adjacent bucket: **3 points**
  - Opposite bucket: **0 points**
- A `prediction_scored` event triggers instant leaderboard refresh (`GET /api/matches/:id/leaderboard`).

---

## 7. AI Pipeline: Commentary, Grounding & Moderation (3 min)

Implemented in `server/ai.ts`:

1. **Async Non-Blocking Commentary**:
   - Ball persists → broadcasts immediately to all WebSocket clients → `void this.generateAndSaveCommentaryAsync()` runs off the critical path → persists to `commentary` table → broadcasts `{ type: 'commentary', seq, text, source }`.
   - Prompt receives **only** the delivery JSON (never invents stats or players).
   - Graceful deterministic fallback runs if `GEMINI_API_KEY` is missing or errors.
2. **Grounded Ask the Match** (`POST /api/matches/:id/ask`):
   - Pipeline: Question → `buildVerifiedFacts()` SQL queries (totals, batting card, bowling card, over summaries, extras) → verified JSON injected into Gemini prompt → concise answer.
   - All numeric stats come strictly from SQL/TypeScript calculations. Out-of-scope questions are refused clearly.
3. **Hybrid Chat Moderation** (`POST /api/matches/:id/chat`):
   - Sliding-window rate limit (`server/rate-limit.ts`): max **5 messages per user per 10 seconds** (`429`).
   - Fast local regex filter runs first so obvious abuse is **always** blocked (`422`) even when Gemini is unreachable.
   - If local checks pass and Gemini is configured, contextual JSON moderation runs via `gemini-helium`.

---

## 8. Redis Pub/Sub Design & Scalability Limits (2 min)

- `MatchBroadcaster` depends only on the `MatchEventBus` interface (`publish` / `subscribe`).
- Single-instance deployments use `InMemoryMatchEventBus`.
- To scale horizontally across multiple Node instances, implement a `RedisMatchEventBus` adapter (using `docker-compose.yml` `--profile scale`) that publishes serialized `WsEvent` payloads to `match:{matchId}` channels and invokes subscribed listeners—zero changes needed in `MatchEngine` or REST controllers.
- **Known limits**: SQLite WAL is single-writer (ideal for 1 instance and hundreds of concurrent WebSocket readers). For multi-instance write scaling, swap `server/db.ts` to PostgreSQL with `pg` and advisory/row locks for `MAX(seq)+1`.

---

## 9. Testing Strategy (2 min)

Run `npm test` (`tests/krikbuzz.test.ts`). Tests spin up a real isolated HTTP + WebSocket server backed by in-memory SQLite and verify:

- Overs/run-rate math & 10/3/0 prediction scoring
- Auth signup, duplicate email (`409`), bad login (`401`), one-time admin claim lock (`403`)
- RBAC enforcement on `/simulate` (`401` anonymous, `403` fan)
- `{ innings, over, bucket }` prediction creation, duplicate block (`409`), wide non-legal counting, over lock (`409`), auto-scoring, leaderboard update
- Deterministic seeded simulator reproducibility
- Hybrid chat moderation (`422`) & rate limiting (`429`)
- Grounded Ask the Match & fallback commentary with no API key
- WebSocket reconnection replay (`?since=N`)
- **50 concurrent WebSocket clients** load test verifying `missing=0`, `duplicates=0`, `reconnect=10/10`, and sub-second latency (`avg`/`p95`/`max` printed on stdout).
