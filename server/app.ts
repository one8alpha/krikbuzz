import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import type { SqliteDb } from './db.ts';
import { newId } from './db.ts';
import {
  attachAuth,
  clearAuthCookie,
  hasAnyAdmin,
  hashPassword,
  mapSafeUser,
  requireAdmin,
  requireAuth,
  setAuthCookie,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import {
  buildMatchScorecard,
  buildVerifiedFacts,
  getBallsSince,
  getInningsForMatch,
  getLeaderboard,
  getMatchById,
  mapMatchRow,
  mapPredictionRow,
} from './cricket-logic.ts';
import { answerMatchQuestion, generateInningsSummary, moderateChatMessage } from './ai.ts';
import type { MatchBroadcaster } from './broadcaster.ts';
import type { MatchEngine, SimulateAction } from './match-engine.ts';
import { SlidingWindowRateLimiter } from './rate-limit.ts';
import type { ChatMessageRecord, InningsSummaryRecord, PredictionBucket } from './types.ts';

const signupSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(2).max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const predictionSchema = z.object({
  bucket: z.enum(['0-5', '6-10', '11+']),
  overNumber: z.number().int().min(1).max(50).optional(),
  inningsNumber: z.number().int().min(1).max(2).optional(),
  over: z.number().int().min(1).max(50).optional(),
  innings: z.number().int().min(1).max(2).optional(),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(300),
});

const askSchema = z.object({
  question: z.string().trim().min(2).max(400),
});

const simulateSchema = z.object({
  action: z
    .enum(['next_ball', 'wicket', 'boundary_four', 'boundary_six', 'wide', 'noball', 'complete_over', 'pause', 'resume', 'reset'])
    .default('next_ball'),
});

export interface CreateAppOptions {
  db: SqliteDb;
  broadcaster: MatchBroadcaster;
  engine: MatchEngine;
}

export function createApiApp({ db, broadcaster, engine }: CreateAppOptions): Express {
  const app = express();
  app.set('trust proxy', 1);

  const chatLimiter = new SlidingWindowRateLimiter(5, 10_000);
  const authLimiter = new SlidingWindowRateLimiter(30, 60_000);

  // Scoped CORS (no wildcard with credentials)
  const configuredOrigins = (process.env.ALLOWED_ORIGIN || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use((req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      let sameOrigin = false;
      try {
        sameOrigin = Boolean(host) && new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
      if (sameOrigin || configuredOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(attachAuth(db));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  // Auth status (including whether first-run admin setup is available)
  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    res.json({
      user: req.user ?? null,
      adminSetupAvailable: !hasAnyAdmin(db),
      geminiEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Signup (always creates 'fan' role)
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const limit = authLimiter.check(`auth:${req.ip || 'local'}`);
    if (!limit.allowed) {
      res.status(429).json({ error: 'Too many authentication attempts. Please try again shortly.' });
      return;
    }

    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid name (2+ chars), email, and password (6+ chars).' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = newId();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(parsed.data.password);

    db.prepare(
      `INSERT INTO users (id, email, password_hash, name, role, created_at)
       VALUES (?, ?, ?, ?, 'fan', ?)`,
    ).run(id, email, passwordHash, parsed.data.name, now);

    const user = { id, email, name: parsed.data.name, role: 'fan' as const, createdAt: now };
    const token = signToken(user);
    setAuthCookie(req, res, token);

    res.status(201).json({ token, user });
  });

  // First-run atomic admin claim (locks automatically once an admin exists)
  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    if (hasAnyAdmin(db)) {
      res.status(403).json({ error: 'An administrator account has already been configured.' });
      return;
    }
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid name, email, and password (6+ chars).' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(parsed.data.password);

    let userId: string;
    if (existing) {
      userId = existing.id;
      db.prepare("UPDATE users SET password_hash = ?, name = ?, role = 'admin' WHERE id = ?").run(
        passwordHash,
        parsed.data.name,
        userId,
      );
    } else {
      userId = newId();
      db.prepare(
        `INSERT INTO users (id, email, password_hash, name, role, created_at)
         VALUES (?, ?, ?, ?, 'admin', ?)`,
      ).run(userId, email, passwordHash, parsed.data.name, now);
    }

    const row = db
      .prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown>;
    const user = mapSafeUser(row);
    const token = signToken(user);
    setAuthCookie(req, res, token);
    res.status(201).json({ token, user });
  });

  // Login
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const limit = authLimiter.check(`auth:${req.ip || 'local'}`);
    if (!limit.allowed) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a moment.' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const row = db
      .prepare('SELECT id, email, password_hash, name, role, created_at FROM users WHERE email = ?')
      .get(email) as Record<string, unknown> | undefined;

    if (!row || !verifyPassword(parsed.data.password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = mapSafeUser(row);
    const token = signToken(user);
    setAuthCookie(req, res, token);

    res.json({ token, user });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  // Matches list
  app.get('/api/matches', (_req: Request, res: Response) => {
    const rows = db
      .prepare("SELECT * FROM matches ORDER BY CASE status WHEN 'live' THEN 0 WHEN 'innings_break' THEN 1 WHEN 'upcoming' THEN 2 ELSE 3 END, id ASC")
      .all() as Record<string, unknown>[];

    const matches = rows.map((row) => {
      const m = mapMatchRow(row);
      const innings = getInningsForMatch(db, m.id);
      const currentInnings = innings.find((i) => i.inningsNumber === m.currentInningsNumber) ?? null;
      return {
        ...m,
        currentInnings,
        viewers: broadcaster.getViewerCount(m.id),
      };
    });

    res.json({ matches });
  });

  // Full live scorecard
  app.get('/api/matches/:id/scorecard', (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const scorecard = buildMatchScorecard(db, matchId, engine.isPaused(matchId));
    if (!scorecard) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json(scorecard);
  });

  // Balls since sequence number (for REST sync & reconnect replay)
  app.get('/api/matches/:id/balls', (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const match = getMatchById(db, matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const sinceRaw = Number(req.query.since ?? 0);
    const since = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
    const balls = getBallsSince(db, matchId, since);
    res.json({
      matchId,
      since,
      count: balls.length,
      balls,
    });
  });

  // Predictions listing for current match / user
  app.get('/api/matches/:id/predictions', (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const scorecard = buildMatchScorecard(db, matchId, engine.isPaused(matchId));
    if (!scorecard) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    let userPredictions: ReturnType<typeof mapPredictionRow>[] = [];
    if (req.user) {
      const rows = db
        .prepare(
          `SELECT p.*, u.name AS username
           FROM predictions p
           INNER JOIN users u ON u.id = p.user_id
           WHERE p.match_id = ? AND p.user_id = ?
           ORDER BY p.innings_number DESC, p.over_number DESC`,
        )
        .all(matchId, req.user.id) as Record<string, unknown>[];
      userPredictions = rows.map(mapPredictionRow);
    }

    res.json({
      nextPredictableOver: scorecard.nextPredictableOver,
      predictions: userPredictions,
    });
  });

  // Submit prediction
  app.post('/api/matches/:id/predictions', requireAuth, (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const scorecard = buildMatchScorecard(db, matchId, engine.isPaused(matchId));
    if (!scorecard) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid prediction bucket. Choose 0-5, 6-10, or 11+.' });
      return;
    }

    if (scorecard.match.status === 'completed' || !scorecard.currentInnings) {
      res.status(409).json({ error: 'Match has ended. Predictions are locked.' });
      return;
    }

    const inningsNumber = parsed.data.innings ?? parsed.data.inningsNumber ?? scorecard.nextPredictableOver.inningsNumber;
    const overNumber = parsed.data.over ?? parsed.data.overNumber ?? scorecard.nextPredictableOver.overNumber;

    // Validate prediction lock: cannot predict an over that has already started
    if (inningsNumber !== scorecard.currentInnings.inningsNumber) {
      res.status(409).json({ error: 'Predictions are only open for the current innings.' });
      return;
    }
    if (scorecard.nextPredictableOver.isLocked || overNumber < scorecard.nextPredictableOver.overNumber) {
      res.status(409).json({ error: `Over ${overNumber} has already started and is locked for predictions.` });
      return;
    }
    if (overNumber > scorecard.match.oversLimit) {
      res.status(400).json({ error: `Over ${overNumber} exceeds match limit of ${scorecard.match.oversLimit} overs.` });
      return;
    }

    const id = newId();
    const now = new Date().toISOString();
    try {
      db.prepare(
        `INSERT INTO predictions (id, match_id, innings_number, over_number, user_id, bucket, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      ).run(id, matchId, inningsNumber, overNumber, req.user!.id, parsed.data.bucket as PredictionBucket, now);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: `You already submitted a prediction for Innings ${inningsNumber}, Over ${overNumber}.` });
        return;
      }
      throw err;
    }

    const row = db
      .prepare(
        `SELECT p.*, u.name AS username
         FROM predictions p
         INNER JOIN users u ON u.id = p.user_id
         WHERE p.id = ?`,
      )
      .get(id) as Record<string, unknown>;

    res.status(201).json({ prediction: mapPredictionRow(row) });
  });

  // Leaderboard
  app.get('/api/matches/:id/leaderboard', (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    if (!getMatchById(db, matchId)) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const leaderboard = getLeaderboard(db, matchId);
    res.json({ matchId, leaderboard });
  });

  // Chat history
  app.get('/api/matches/:id/chat', (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    if (!getMatchById(db, matchId)) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT id, match_id, user_id, username, text, created_at
         FROM chat_messages
         WHERE match_id = ? AND moderation_status = 'approved'
         ORDER BY created_at DESC
         LIMIT 60`,
      )
      .all(matchId) as Record<string, unknown>[];

    const messages: ChatMessageRecord[] = rows.reverse().map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      username: String(r.username),
      text: String(r.text),
      createdAt: String(r.created_at),
    }));

    res.json({ matchId, messages });
  });

  // Post chat message (rate limit: 5 per 10 seconds per user + AI moderation returning 422)
  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    if (!getMatchById(db, matchId)) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message must be between 1 and 300 characters.' });
      return;
    }

    const rateKey = `chat:${req.user!.id}`;
    const rate = chatLimiter.check(rateKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
      res.status(429).json({
        error: 'Rate limit exceeded: maximum 5 messages every 10 seconds.',
        retryAfterMs: rate.retryAfterMs,
      });
      return;
    }

    const moderation = await moderateChatMessage(parsed.data.text);
    if (!moderation.allowed) {
      res.status(422).json({
        error: moderation.reason || 'Message rejected by moderation filter.',
        moderationSource: moderation.source,
      });
      return;
    }

    const id = newId();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO chat_messages (id, match_id, user_id, username, text, moderation_status, created_at)
       VALUES (?, ?, ?, ?, ?, 'approved', ?)`,
    ).run(id, matchId, req.user!.id, req.user!.name, parsed.data.text, now);

    const message: ChatMessageRecord = {
      id,
      matchId,
      userId: req.user!.id,
      username: req.user!.name,
      text: parsed.data.text,
      createdAt: now,
    };

    broadcaster.publish(matchId, { type: 'chat', matchId, message });
    res.status(201).json({ message, moderationSource: moderation.source });
  });

  // Grounded Ask the Match AI
  app.post('/api/matches/:id/ask', async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please ask a question (2 to 400 characters).' });
      return;
    }

    const facts = buildVerifiedFacts(db, matchId);
    if (!facts) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const result = await answerMatchQuestion(parsed.data.question, facts);
    res.json({
      matchId,
      question: parsed.data.question,
      answer: result.answer,
      source: result.source,
      factsUsed: result.factsUsed,
    });
  });

  // Bonus: AI Innings Summary with 3 highlights
  app.get('/api/matches/:id/summary', async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const match = getMatchById(db, matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const inningsNumber = req.query.innings ? Number(req.query.innings) : match.currentInningsNumber;
    const facts = buildVerifiedFacts(db, matchId, inningsNumber);
    if (!facts) {
      res.status(404).json({ error: 'Innings not found.' });
      return;
    }

    const generated = await generateInningsSummary(facts);
    const summary: InningsSummaryRecord = {
      matchId,
      inningsNumber,
      summaryText: generated.summaryText,
      highlights: generated.highlights,
      source: generated.source,
      createdAt: new Date().toISOString(),
    };

    db.prepare(
      `INSERT OR REPLACE INTO innings_summaries (id, match_id, innings_number, summary_text, highlights_json, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(newId(), matchId, inningsNumber, summary.summaryText, JSON.stringify(summary.highlights), summary.source, summary.createdAt);

    res.json({ summary });
  });

  // Admin-only simulate endpoint
  app.post('/api/matches/:id/simulate', requireAdmin, (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    if (!getMatchById(db, matchId)) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const parsed = simulateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulation action.' });
      return;
    }

    const outcome = engine.runAction(matchId, parsed.data.action as SimulateAction);
    const scorecard = buildMatchScorecard(db, matchId, engine.isPaused(matchId));
    res.json({ ok: true, action: parsed.data.action, outcome, scorecard });
  });

  return app;
}
