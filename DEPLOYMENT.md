# Krikbuzz Live — Deployment Guide

## Option 1: One-Click Publish (Current Platform)

Use the **Publish** action inside AI Studio to host this full-stack application over HTTPS with automatic port routing.

1. Set `GEMINI_API_KEY` in **Settings → Secrets** (optional; graceful fallbacks run without it).
2. Set a strong `JWT_SECRET` in **Settings → Secrets** (generate via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
3. After deploying, open the public URL and visit **Sign In → Admin Setup** once to claim your administrator account (it locks automatically afterwards).

---

## Option 2: Docker / Cloud VM / Render / Railway

### Environment Variables

| Variable | Required | Example |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `PORT` | Optional | `3000` |
| `GEMINI_API_KEY` | Optional | From Google AI Studio Secrets |
| `JWT_SECRET` | Recommended | 64-char hex random string |
| `DB_PATH` | Optional | `/data/krikbuzz.db` (mount a persistent volume!) |
| `ALLOWED_ORIGIN` | Yes (prod) | `https://your-domain.example.com` |
| `SIMULATOR_SEED` | Optional | `42` (omit for varied live matches) |

### Build & Run

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

> Make sure your platform supports WebSocket upgrades (`Upgrade: websocket`) on `/ws` and mounts a persistent disk at the directory referenced by `DB_PATH` so users, predictions, chat, and match history survive restarts.

### Optional PostgreSQL & Redis Local Stack

`docker-compose.yml` is included if you want to spin up local PostgreSQL or Redis for migration/scaling experiments:

```bash
docker compose up -d postgres
# Include Redis Pub/Sub broker:
docker compose --profile scale up -d
```

---

## Post-Deployment Verification Checklist

Replace `BASE_URL` with your deployed HTTPS URL:

```bash
# 1. Health check
curl -s "$BASE_URL/api/health"

# 2. Matches list
curl -s "$BASE_URL/api/matches"

# 3. Live balls since sequence 0
curl -s "$BASE_URL/api/matches/demo/balls?since=0"

# 4. Signup & capture token
curl -s -X POST "$BASE_URL/api/auth/signup" \
  -H "Content-Type: application/json" \
  -d '{"email":"verify@example.com","password":"password123","name":"Verify Fan"}'

# 5. Grounded Ask the Match
curl -s -X POST "$BASE_URL/api/matches/demo/ask" \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the current run rate?"}'

# 6. Leaderboard
curl -s "$BASE_URL/api/matches/demo/leaderboard"

# 7. Confirm admin-only simulation rejects unauthenticated callers (expects 401)
curl -i -s -X POST "$BASE_URL/api/matches/demo/simulate" \
  -H "Content-Type: application/json" \
  -d '{"action":"next_ball"}'
```

For WebSocket verification in the browser console:
```js
const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws?matchId=demo&since=0`);
ws.onmessage = (e) => console.log(JSON.parse(e.data));
```
