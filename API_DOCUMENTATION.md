# Krikbuzz Live — API Documentation

Base URL (local): `http://localhost:3000`

## Authentication

Authenticated endpoints accept either:
- `HttpOnly` session cookie (`krikbuzz_token`, set automatically on login/signup)
- `Authorization: Bearer <token>` header

### `GET /api/health`
Returns `{ "status": "ok" }`.

### `POST /api/auth/signup`
Creates a `fan` account with BCrypt-hashed password.
```json
{ "email": "fan@example.com", "password": "password123", "name": "Cricket Fan" }
```
Response (`201`): `{ "token": "...", "user": { "id": "...", "email": "...", "name": "...", "role": "fan" } }`

### `POST /api/auth/login`
Authenticates an existing user.
Response (`200`): `{ "token": "...", "user": { ... } }`

### `POST /api/auth/setup-admin`
One-time bootstrap route available only when no admin account exists. Locks permanently (`403`) once claimed.

### `POST /api/auth/logout`
Clears the session cookie.

### `GET /api/auth/me`
Returns `{ user, adminSetupAvailable, geminiEnabled }`.

## Matches & Live Data

### `GET /api/matches`
Returns all matches with current innings snapshot and active viewer count.

### `GET /api/matches/:id/scorecard`
Returns full DB-computed match scorecard: match metadata, innings, current over balls, recent 24 balls with commentary, batting card, bowling card, over summaries, and `nextPredictableOver`.

### `GET /api/matches/:id/balls?since=0`
Returns all deliveries for match `:id` with `seq > since` in strictly ascending sequence order.

### `GET /api/matches/:id/summary?innings=1`
Generates an innings summary and 3 grounded highlights strictly from persisted database statistics.

## Predictions & Leaderboard

### `GET /api/matches/:id/predictions`
Returns `nextPredictableOver` and (when signed in) the user's predictions for the match.

### `POST /api/matches/:id/predictions` *(auth required)*
Submits a run prediction (`"0-5"`, `"6-10"`, or `"11+"`) for the upcoming over.
```json
{ "innings": 1, "over": 2, "bucket": "6-10" }
```
*(Also accepts `inningsNumber` and `overNumber` aliases.)*
- Enforces one prediction per user per innings+over via DB unique constraint (`409`).
- Locks immediately once the first ball of the over is bowled (`409`).
- Auto-scores on over completion: `10` exact, `3` adjacent, `0` miss.

### `GET /api/matches/:id/leaderboard`
Returns ranked predictors with `rank`, `username`, `points`, `correctPredictions`, `totalPredictions`, and `accuracyPercent`.

## Fan Chat

### `GET /api/matches/:id/chat`
Returns the latest 60 approved messages for the match.

### `POST /api/matches/:id/chat` *(auth required)*
```json
{ "text": "What a fantastic shot!" }
```
- Rate limit: max **5 messages per user every 10 seconds** (`429`).
- Moderation: Gemini AI moderation with local abuse filter fallback; rejects abusive content with HTTP `422`.
- Persists message and broadcasts over WebSocket.

## Grounded AI Assistant

### `POST /api/matches/:id/ask`
```json
{ "question": "Who is the top scorer?" }
```
Pipeline: User question → Backend DB statistics query → Verified facts JSON → Gemini (`gemini-helium`) response generation (or deterministic DB fallback when `GEMINI_API_KEY` is absent).

## Admin Simulator

### `POST /api/matches/:id/simulate` *(admin only)*
```json
{ "action": "next_ball" }
```
Allowed actions: `next_ball`, `wicket`, `boundary_four`, `boundary_six`, `wide`, `noball`, `complete_over`, `pause`, `resume`, `reset`.

## WebSocket Endpoint

`ws://localhost:3000/ws?matchId=demo&since=0`

1. Immediately replays all persisted `ball` events with `seq > since` (`replayed: true`).
2. Drains any live events buffered during replay with strict `seq` deduplication.
3. Emits `replay_complete` followed by real-time `ball`, `commentary`, `chat`, `prediction_scored`, `simulator_state`, `match_reset`, and `presence` events.
