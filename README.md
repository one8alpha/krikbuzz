# Krikbuzz Live

**Every Ball. Every Moment. Every Fan.**

Krikbuzz Live is a real-time full-stack cricket match centre featuring a continuously running `demo` match simulator (1 delivery every 3 seconds), WebSocket live updates with gap-free reconnection replay, JWT authentication with role-based access control, over run predictions, auto-scored leaderboards, rate-limited moderated fan chat, asynchronous AI commentary, and a grounded **Ask the Match** assistant.

## Runtime Architecture

This workspace runs a full-stack **Node.js 22 + Express + WebSocket (`ws`) + SQLite (`node:sqlite`) + React + Vite + TypeScript + Tailwind CSS** application because Java/Maven are not installed in this container. It implements every required endpoint, database constraint, index, WebSocket replay contract, Gemini AI integration, and bonus feature with zero mock API responses.

- **Database**: Embedded SQLite (`node:sqlite` `DatabaseSync`) with foreign keys, unique constraints (`UNIQUE(match_id, seq)`, `UNIQUE(match_id, innings_number, over_number, user_id)`), and lookup indexes. Ready to migrate to PostgreSQL (`docker-compose.yml` included for local Postgres + optional Redis Pub/Sub scaling).
- **Real-time**: Native WebSocket endpoint `/ws?matchId=demo&since=0` backed by an abstract `MatchEventBus` interface designed for drop-in Redis Pub/Sub multi-instance broadcasting.
- **AI**: Server-side `@google/genai` SDK (`gemini-helium` via Interactions API) with automatic deterministic fallbacks whenever `GEMINI_API_KEY` is not set.

## Quick Start (Local)

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:3000`.

### Production Build

```bash
npm run build
NODE_ENV=production npm start
```

### Run Automated Tests

```bash
npm test
```

The test suite verifies:
- Health check (`GET /api/health`)
- Auth signup, duplicate email prevention, login, BCrypt hashing, JWT verification, and one-time first-run admin setup
- Admin-only protection (`401`/`403`) on `POST /api/matches/:id/simulate`
- Legal ball counting (wides/no-balls do not increment overs) and score calculation
- Prediction locking, duplicate prevention (`409`), scoring (`10` exact / `3` adjacent / `0` miss), and leaderboard updates
- Chat moderation (`422`) and sliding-window rate limiting (`429` over 5 msgs / 10s)
- Fallback AI commentary & grounded Ask the Match responses
- WebSocket reconnection replay (`?since=N`) with zero duplicates
- 50 concurrent WebSocket clients receiving a live broadcast delivery

## Admin Access

On first run when no admin account exists, open **Sign In → Admin Setup** in the UI (or `POST /api/auth/setup-admin`) to claim the one-time administrator account. Once claimed, the setup route automatically locks itself with HTTP `403`. No default hardcoded admin password is shipped.

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `GEMINI_API_KEY` | Optional Google Gemini API key (uses graceful fallbacks when omitted) | unset |
| `JWT_SECRET` | Optional JWT signing key (uses random in-memory secret when unset) | random |
| `DB_PATH` | SQLite database file path | `./data/krikbuzz.db` |
| `ALLOWED_ORIGIN` | Comma-separated allowed CORS origins | `http://localhost:3000,http://localhost:5173` |
| `PORT` | HTTP and WebSocket server port | `3000` |

## Bonus Features Included

- **Offline PWA Scorecard**: Web App Manifest, Workbox service worker, PNG app icons, install prompt, and offline cached scorecard snapshot.
- **Wicket Alerts**: Instant in-app live wicket banners + optional browser Notification API toggle.
- **Voice Ask the Match**: Microphone speech-to-text input and optional spoken answers via Web Speech API.
- **AI Innings Summary**: Three grounded highlights generated strictly from persisted database statistics.
