import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, WebSocket } from 'ws';
import { createDatabase } from '../server/db.ts';
import { MatchBroadcaster } from '../server/broadcaster.ts';
import { MatchEngine } from '../server/match-engine.ts';
import { createApiApp } from '../server/app.ts';
import {
  calculateRunRate,
  formatOvers,
  getBallsSince,
  getInningsForMatch,
  getMatchById,
  scorePrediction,
} from '../server/cricket-logic.ts';
import { fallbackCommentary, fallbackGroundedAnswer } from '../server/ai.ts';
import { buildVerifiedFacts } from '../server/cricket-logic.ts';
import type { WsBallPayload } from '../server/types.ts';

describe('Krikbuzz Live unit logic', () => {
  it('formats overs and run rate accurately from legal balls', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(75), '12.3');
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(36, 24), 9);
    assert.equal(calculateRunRate(55, 33), 10);
  });

  it('scores predictions accurately (10 exact, 3 adjacent, 0 miss)', () => {
    assert.equal(scorePrediction('0-5', 3), 10);
    assert.equal(scorePrediction('0-5', 8), 3);
    assert.equal(scorePrediction('0-5', 14), 0);

    assert.equal(scorePrediction('6-10', 6), 10);
    assert.equal(scorePrediction('6-10', 10), 10);
    assert.equal(scorePrediction('6-10', 4), 3);
    assert.equal(scorePrediction('6-10', 15), 3);

    assert.equal(scorePrediction('11+', 11), 10);
    assert.equal(scorePrediction('11+', 22), 10);
    assert.equal(scorePrediction('11+', 9), 3);
    assert.equal(scorePrediction('11+', 2), 0);
  });
});

describe('Krikbuzz Live full-stack integration', () => {
  let server: http.Server;
  let baseUrl: string;
  let wsUrl: string;
  let db: ReturnType<typeof createDatabase>;
  let engine: MatchEngine;
  let broadcaster: MatchBroadcaster;

  let fanToken = '';
  let adminToken = '';

  before(async () => {
    delete process.env.GEMINI_API_KEY; // Force deterministic fallback testing
    db = createDatabase(':memory:');
    broadcaster = new MatchBroadcaster();
    engine = new MatchEngine(db, broadcaster, { intervalMs: 60_000, autoCommentary: false });
    const app = createApiApp({ db, broadcaster, engine });
    server = http.createServer(app);

    const wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (request, socket, head) => {
      const host = request.headers.host || 'localhost';
      const url = new URL(request.url || '/', `http://${host}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request, url);
        });
      }
    });

    wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, url: URL) => {
      const matchId = url.searchParams.get('matchId') || 'demo';
      const since = Number(url.searchParams.get('since') ?? 0);
      broadcaster.attachClient(ws, matchId, since, (lastSeq): WsBallPayload[] => {
        const match = getMatchById(db, matchId)!;
        const inningsList = getInningsForMatch(db, matchId);
        return getBallsSince(db, matchId, lastSeq).map((ball) => ({
          type: 'ball',
          seq: ball.seq,
          matchId,
          inningsNumber: ball.inningsNumber,
          over: ball.overNumber,
          ball: ball.ballInOver,
          runs: ball.totalRuns,
          wicket: ball.isWicket,
          eventLabel: ball.eventLabel,
          data: ball,
          innings: inningsList.find((i) => i.inningsNumber === ball.inningsNumber) ?? inningsList[0],
          match,
        }));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  });

  after(async () => {
    engine.stopAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('returns { status: "ok" } from GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('supports signup, duplicate prevention, login, and first-run admin setup', async () => {
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123', name: 'Test Fan' }),
    });
    assert.equal(signup.status, 201);
    const signupBody = (await signup.json()) as { token: string; user: { role: string } };
    assert.ok(signupBody.token);
    assert.equal(signupBody.user.role, 'fan');
    fanToken = signupBody.token;

    // Duplicate email rejected
    const dup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123', name: 'Dup Fan' }),
    });
    assert.equal(dup.status, 409);

    // Invalid password rejected
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'wrongpassword' }),
    });
    assert.equal(badLogin.status, 401);

    // First-run admin claim succeeds once, then locks
    const adminSetup = await fetch(`${baseUrl}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'password123', name: 'Match Admin' }),
    });
    assert.equal(adminSetup.status, 201);
    const adminBody = (await adminSetup.json()) as { token: string; user: { role: string } };
    assert.equal(adminBody.user.role, 'admin');
    adminToken = adminBody.token;

    const secondClaim = await fetch(`${baseUrl}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'attacker@example.com', password: 'password123', name: 'Attacker' }),
    });
    assert.equal(secondClaim.status, 403);
  });

  it('enforces admin-only access on POST /api/matches/demo/simulate', async () => {
    const anon = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'next_ball' }),
    });
    assert.equal(anon.status, 401);

    const fanRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ action: 'next_ball' }),
    });
    assert.equal(fanRes.status, 403);
  });

  it('prevents duplicate predictions, locks active over, scores on over completion, and updates leaderboard', async () => {
    // Predict Over 1 as '6-10' using exact { innings, over, bucket } contract
    const p1 = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(p1.status, 201);

    // Duplicate prediction rejected via DB unique constraint (also tests inningsNumber/overNumber aliases)
    const dup = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ bucket: '11+', overNumber: 1, inningsNumber: 1 }),
    });
    assert.equal(dup.status, 409);

    // Bowl a wide (illegal ball: must NOT count as legal ball in overs)
    const wide = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'wide' }),
    });
    assert.equal(wide.status, 200);
    const wideData = (await wide.json()) as { scorecard: { currentInnings: { legalBalls: number; totalRuns: number } } };
    assert.equal(wideData.scorecard.currentInnings.legalBalls, 0);
    assert.equal(wideData.scorecard.currentInnings.totalRuns, 1);

    // Bowl a four (1 legal ball, total 5 runs) — Over 1 is now locked!
    const four = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'boundary_four' }),
    });
    assert.equal(four.status, 200);

    // Prediction for Over 1 must now be locked (admin tries)
    const locked = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
    });
    assert.equal(locked.status, 409);

    // Finish Over 1 -> triggers automatic prediction scoring
    const finish = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'complete_over' }),
    });
    assert.equal(finish.status, 200);
    const finishData = (await finish.json()) as { scorecard: { currentInnings: { legalBalls: number; overs: string } } };
    assert.equal(finishData.scorecard.currentInnings.legalBalls, 6);
    assert.equal(finishData.scorecard.currentInnings.overs, '1.0');

    // Leaderboard should now list Test Fan with scored points
    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbBody = (await lbRes.json()) as { leaderboard: { username: string; totalPredictions: number; points: number }[] };
    assert.equal(lbBody.leaderboard.length, 1);
    assert.equal(lbBody.leaderboard[0].username, 'Test Fan');
    assert.equal(lbBody.leaderboard[0].totalPredictions, 1);
  });

  it('produces reproducible sequences when MatchEngine is initialized with a seed', () => {
    const runSeeded = (seed: number) => {
      const memDb = createDatabase(':memory:');
      const b = new MatchBroadcaster();
      const eng = new MatchEngine(memDb, b, { intervalMs: 60_000, autoCommentary: false, seed });
      const labels: string[] = [];
      for (let i = 0; i < 6; i++) {
        const res = eng.runAction('demo', 'next_ball');
        if (res && !Array.isArray(res) && 'eventLabel' in res) labels.push(res.eventLabel);
      }
      memDb.close();
      return labels;
    };
    assert.deepEqual(runSeeded(42), runSeeded(42));
  });

  it('enforces chat moderation (422) and rate limiting (5 messages / 10 seconds)', async () => {
    const abusive = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You are an idiot player' }),
    });
    assert.equal(abusive.status, 422);

    // Send 4 more valid messages (abusive attempt counted in window: total 5 allowed)
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `Great shot number ${i + 1}!` }),
      });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(201));
    assert.ok(statuses.includes(429));
  });

  it('provides grounded fallback commentary and Ask the Match answers without Gemini key', async () => {
    const balls = getBallsSince(db, 'demo', 0);
    assert.ok(balls.length > 0);
    const text = fallbackCommentary(balls[0]);
    assert.ok(text.length > 10);

    const facts = buildVerifiedFacts(db, 'demo')!;
    const answer = fallbackGroundedAnswer('What is the current run rate?', facts);
    assert.ok(answer.includes(String(facts.currentInnings!.runRate)));

    const res = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'How many wickets have fallen?' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { answer: string; source: string };
    assert.equal(body.source, 'fallback');
    assert.ok(body.answer.toLowerCase().includes('wicket'));
  });

  it('replays missed balls on WebSocket reconnection without duplicates', async () => {
    const totalBalls = getBallsSince(db, 'demo', 0).length;
    const since = Math.max(0, totalBalls - 3);
    const expectedSeqs = getBallsSince(db, 'demo', since).map((b) => b.seq);

    const receivedSeqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?matchId=demo&since=${since}`);
      ws.on('message', (data) => {
        const msg = JSON.parse(String(data)) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          receivedSeqs.push(msg.seq);
        }
        if (msg.type === 'replay_complete') {
          ws.close();
          resolve();
        }
      });
      ws.on('error', reject);
    });

    assert.deepEqual(receivedSeqs, expectedSeqs);
  });

  it('broadcasts to 50 concurrent WebSocket clients with latency, duplicate, missing, and reconnect checks', async () => {
    const clientCount = 50;
    const currentLastSeq = getBallsSince(db, 'demo', 0).length;
    const targetSeq = currentLastSeq + 1;
    const sockets: WebSocket[] = [];
    const latenciesMs: number[] = [];
    const seenPerClient = Array.from({ length: clientCount }, () => new Set<number>());
    let duplicateEvents = 0;
    let triggerTime = 0;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        const delivered = seenPerClient.filter((s) => s.has(targetSeq)).length;
        reject(new Error(`Only ${delivered}/${clientCount} clients received live ball ${targetSeq}`));
      }, 5000);

      let opened = 0;
      let receivedCount = 0;
      for (let i = 0; i < clientCount; i++) {
        const ws = new WebSocket(`${wsUrl}?matchId=demo&since=${currentLastSeq}`);
        sockets.push(ws);
        ws.on('message', (data) => {
          const msg = JSON.parse(String(data)) as { type: string; seq?: number };
          if (msg.type === 'replay_complete') {
            opened += 1;
            if (opened === clientCount) {
              triggerTime = performance.now();
              engine.runAction('demo', 'boundary_six');
            }
          }
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            if (seenPerClient[i].has(msg.seq)) {
              duplicateEvents += 1;
              return;
            }
            seenPerClient[i].add(msg.seq);
            if (msg.seq === targetSeq) {
              latenciesMs.push(performance.now() - triggerTime);
              receivedCount += 1;
              if (receivedCount === clientCount) {
                clearTimeout(timeout);
                resolve();
              }
            }
          }
        });
        ws.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      }
    });

    for (const s of sockets) s.close();

    // Measure reconnect replay success for 10 clients dropping behind by 2 balls
    const replaySince = Math.max(0, targetSeq - 2);
    const expectedReplay = getBallsSince(db, 'demo', replaySince).map((b) => b.seq);
    let reconnectSuccess = 0;
    await Promise.all(
      Array.from({ length: 10 }, () =>
        new Promise<void>((resolve, reject) => {
          const got: number[] = [];
          const ws = new WebSocket(`${wsUrl}?matchId=demo&since=${replaySince}`);
          ws.on('message', (data) => {
            const msg = JSON.parse(String(data)) as { type: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') got.push(msg.seq);
            if (msg.type === 'replay_complete') {
              assert.deepEqual(got, expectedReplay);
              reconnectSuccess += 1;
              ws.close();
              resolve();
            }
          });
          ws.on('error', reject);
        }),
      ),
    );

    const missingEvents = clientCount - seenPerClient.filter((s) => s.has(targetSeq)).length;
    latenciesMs.sort((a, b) => a - b);
    const avgMs = latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length;
    const p95Ms = latenciesMs[Math.min(latenciesMs.length - 1, Math.floor(latenciesMs.length * 0.95))];
    const maxMs = latenciesMs[latenciesMs.length - 1];

    console.log(
      `[LoadTest 50 WS clients] avg=${avgMs.toFixed(1)}ms p95=${p95Ms.toFixed(1)}ms max=${maxMs.toFixed(1)}ms missing=${missingEvents} duplicates=${duplicateEvents} reconnect=${reconnectSuccess}/10`,
    );

    assert.equal(missingEvents, 0);
    assert.equal(duplicateEvents, 0);
    assert.equal(reconnectSuccess, 10);
    assert.ok(maxMs < 1000, `Expected max latency < 1000ms, got ${maxMs.toFixed(1)}ms`);
  });
});
