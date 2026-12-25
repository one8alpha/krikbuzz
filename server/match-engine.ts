import type { SqliteDb } from './db.ts';
import { newId } from './db.ts';
import {
  TEAM_ROSTERS,
  buildMatchScorecard,
  formatEventLabel,
  getBucketForRuns,
  getInningsForMatch,
  getMatchById,
  mapBallRow,
  scorePrediction,
} from './cricket-logic.ts';
import { generateBallCommentary } from './ai.ts';
import type { MatchBroadcaster } from './broadcaster.ts';
import type { BallEventRecord, ExtraType, PredictionBucket } from './types.ts';

export type SimulateAction =
  | 'next_ball'
  | 'wicket'
  | 'boundary_four'
  | 'boundary_six'
  | 'wide'
  | 'noball'
  | 'complete_over'
  | 'pause'
  | 'resume'
  | 'reset';

interface DeliverySpec {
  runsOffBat: number;
  extraRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
}

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'caught behind', 'run out'];

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollDelivery(rng: () => number): DeliverySpec {
  const r = rng();
  if (r < 0.28) return { runsOffBat: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.56) return { runsOffBat: 1, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.68) return { runsOffBat: 2, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.71) return { runsOffBat: 3, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.81) return { runsOffBat: 4, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.87) return { runsOffBat: 6, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.90) return { runsOffBat: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null };
  if (r < 0.925) return { runsOffBat: 1, extraRuns: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null };
  if (r < 0.94) return { runsOffBat: 0, extraRuns: 1, extraType: 'bye', isLegal: true, isWicket: false, wicketType: null };
  if (r < 0.955) return { runsOffBat: 0, extraRuns: 1, extraType: 'legbye', isLegal: true, isWicket: false, wicketType: null };
  const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
  return { runsOffBat: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: true, wicketType };
}

function forcedDeliverySpec(action: SimulateAction, rng: () => number): DeliverySpec {
  switch (action) {
    case 'wicket':
      return { runsOffBat: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: true, wicketType: 'caught' };
    case 'boundary_four':
      return { runsOffBat: 4, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
    case 'boundary_six':
      return { runsOffBat: 6, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null };
    case 'wide':
      return { runsOffBat: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null };
    case 'noball':
      return { runsOffBat: 1, extraRuns: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null };
    default:
      return rollDelivery(rng);
  }
}

export class MatchEngine {
  private readonly db: SqliteDb;
  private readonly broadcaster: MatchBroadcaster;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly resetTimers = new Map<string, NodeJS.Timeout>();
  private readonly pausedMatches = new Set<string>();
  private readonly activeDeliveries = new Set<string>();
  private readonly intervalMs: number;
  private readonly autoCommentary: boolean;
  private readonly rng: () => number;

  constructor(
    db: SqliteDb,
    broadcaster: MatchBroadcaster,
    options?: { intervalMs?: number; autoCommentary?: boolean; seed?: number },
  ) {
    this.db = db;
    this.broadcaster = broadcaster;
    this.intervalMs = options?.intervalMs ?? 3000;
    this.autoCommentary = options?.autoCommentary ?? true;
    const envSeed = process.env.SIMULATOR_SEED?.trim();
    const numericSeed =
      options?.seed !== undefined ? options.seed : envSeed ? Number.parseInt(envSeed, 10) : Number.NaN;
    this.rng = Number.isFinite(numericSeed) ? createSeededRng(numericSeed) : Math.random;
  }

  isPaused(matchId: string): boolean {
    return this.pausedMatches.has(matchId);
  }

  startSimulator(matchId: string): void {
    // Guarantee exactly ONE simulator loop per matchId
    if (this.timers.has(matchId)) return;

    const timer = setInterval(() => {
      if (this.pausedMatches.has(matchId)) return;
      try {
        this.tickMatch(matchId);
      } catch (err) {
        console.error(`[MatchEngine] Error simulating ${matchId}:`, err);
      }
    }, this.intervalMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    this.timers.set(matchId, timer);
  }

  stopSimulator(matchId: string): void {
    const t = this.timers.get(matchId);
    if (t) {
      clearInterval(t);
      this.timers.delete(matchId);
    }
    const r = this.resetTimers.get(matchId);
    if (r) {
      clearTimeout(r);
      this.resetTimers.delete(matchId);
    }
  }

  stopAll(): void {
    for (const id of [...this.timers.keys()]) {
      this.stopSimulator(id);
    }
  }

  /**
   * Executes one admin simulation action or manual trigger.
   */
  runAction(matchId: string, action: SimulateAction): BallEventRecord | BallEventRecord[] | { status: string; paused?: boolean } {
    if (action === 'pause') {
      this.pausedMatches.add(matchId);
      this.broadcaster.publish(matchId, { type: 'simulator_state', matchId, paused: true });
      return { status: 'paused', paused: true };
    }
    if (action === 'resume') {
      this.pausedMatches.delete(matchId);
      this.broadcaster.publish(matchId, { type: 'simulator_state', matchId, paused: false });
      return { status: 'resumed', paused: false };
    }
    if (action === 'reset') {
      this.resetMatch(matchId);
      return { status: 'reset', paused: this.pausedMatches.has(matchId) };
    }
    if (action === 'complete_over') {
      const generated: BallEventRecord[] = [];
      for (let i = 0; i < 6; i++) {
        const match = getMatchById(this.db, matchId);
        if (!match || match.status === 'completed') break;
        const innings = getInningsForMatch(this.db, matchId).find((inn) => inn.inningsNumber === match.currentInningsNumber);
        if (!innings) break;
        if (i > 0 && innings.legalBalls % 6 === 0) break;
        const ball = this.generateDelivery(matchId);
        if (ball) generated.push(ball);
      }
      return generated;
    }

    const ball = this.generateDelivery(matchId, forcedDeliverySpec(action, this.rng));
    return ball ?? { status: 'match_completed' };
  }

  private tickMatch(matchId: string): void {
    const match = getMatchById(this.db, matchId);
    if (!match) return;

    if (match.status === 'completed') {
      // Keep the demo match running continuously: schedule a single auto-reset after 12 seconds
      if (matchId === 'demo' && !this.resetTimers.has(matchId)) {
        const resetTimer = setTimeout(() => {
          this.resetTimers.delete(matchId);
          this.resetMatch('demo');
        }, 12000);
        if (typeof resetTimer.unref === 'function') resetTimer.unref();
        this.resetTimers.set(matchId, resetTimer);
      }
      return;
    }

    if (match.status === 'innings_break') {
      this.startSecondInnings(matchId);
      return;
    }

    this.generateDelivery(matchId);
  }

  generateDelivery(matchId: string, overrideSpec?: DeliverySpec): BallEventRecord | null {
    if (this.activeDeliveries.has(matchId)) return null;
    this.activeDeliveries.add(matchId);

    try {
      const match = getMatchById(this.db, matchId);
      if (!match) return null;

      if (match.status === 'completed') return null;
      if (match.status === 'innings_break') {
        this.startSecondInnings(matchId);
      }

      const freshMatch = getMatchById(this.db, matchId)!;
      const inningsRow = this.db
        .prepare('SELECT * FROM innings WHERE match_id = ? AND innings_number = ?')
        .get(matchId, freshMatch.currentInningsNumber) as Record<string, unknown> | undefined;

      if (!inningsRow) return null;

      const inningsId = String(inningsRow.id);
      const battingTeam = String(inningsRow.batting_team);
      const bowlingTeam = String(inningsRow.bowling_team);
      const currentLegalBalls = Number(inningsRow.legal_balls);
      const currentWickets = Number(inningsRow.wickets);
      const currentRuns = Number(inningsRow.total_runs);

      const battingRoster = TEAM_ROSTERS[battingTeam]?.batters ?? ['Batter 1', 'Batter 2', 'Batter 3', 'Batter 4', 'Batter 5', 'Batter 6', 'Batter 7', 'Batter 8', 'Batter 9', 'Batter 10', 'Batter 11'];
      const bowlingRoster = TEAM_ROSTERS[bowlingTeam]?.bowlers ?? ['Bowler 1', 'Bowler 2', 'Bowler 3', 'Bowler 4', 'Bowler 5'];

      const overNumber = Math.floor(currentLegalBalls / 6) + 1;
      const ballInOver = (currentLegalBalls % 6) + 1;

      const strikerIdx = Math.min(currentWickets + (currentLegalBalls % 2 === 0 ? 0 : 1), battingRoster.length - 1);
      const batterName = battingRoster[strikerIdx] ?? battingRoster[0];
      const bowlerName = bowlingRoster[(overNumber - 1) % bowlingRoster.length];

      const spec = overrideSpec ?? rollDelivery(this.rng);
      const totalBallRuns = spec.runsOffBat + spec.extraRuns;
      const newLegalBalls = currentLegalBalls + (spec.isLegal ? 1 : 0);
      const newWickets = currentWickets + (spec.isWicket ? 1 : 0);
      const newTotalRuns = currentRuns + totalBallRuns;

      const ballId = newId();
      const now = new Date().toISOString();
      const eventLabel = formatEventLabel(spec.runsOffBat, spec.extraRuns, spec.extraType, spec.isWicket);
      const dismissedBatter = spec.isWicket ? batterName : null;

      let completedOverNumber: number | null = null;
      let completedOverRuns = 0;

      // Persist atomically inside a transaction (including MAX(seq)+1 calculation)
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const seqRow = this.db
          .prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?')
          .get(matchId) as { max_seq: number };
        const seq = Number(seqRow.max_seq) + 1;

        this.db.prepare(`
          INSERT INTO balls (
            id, match_id, innings_id, innings_number, seq,
            over_number, ball_in_over, legal_ball_number,
            batter_name, bowler_name,
            runs_off_bat, extra_runs, total_runs, extra_type,
            is_legal, is_wicket, wicket_type, dismissed_batter,
            event_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          ballId,
          matchId,
          inningsId,
          freshMatch.currentInningsNumber,
          seq,
          overNumber,
          ballInOver,
          newLegalBalls,
          batterName,
          bowlerName,
          spec.runsOffBat,
          spec.extraRuns,
          totalBallRuns,
          spec.extraType,
          spec.isLegal ? 1 : 0,
          spec.isWicket ? 1 : 0,
          spec.wicketType,
          dismissedBatter,
          eventLabel,
          now,
        );

        const extraW = spec.extraType === 'wide' ? spec.extraRuns : 0;
        const extraN = spec.extraType === 'noball' ? spec.extraRuns : 0;
        const extraB = spec.extraType === 'bye' ? spec.extraRuns : 0;
        const extraL = spec.extraType === 'legbye' ? spec.extraRuns : 0;

        this.db.prepare(`
          UPDATE innings
          SET total_runs = ?,
              wickets = ?,
              legal_balls = ?,
              extras_wides = extras_wides + ?,
              extras_noballs = extras_noballs + ?,
              extras_byes = extras_byes + ?,
              extras_legbyes = extras_legbyes + ?
          WHERE id = ?
        `).run(newTotalRuns, newWickets, newLegalBalls, extraW, extraN, extraB, extraL, inningsId);

        // Check if an over just completed (6th legal ball)
        const maxLegalBalls = freshMatch.oversLimit * 6;
        const inningsEnded =
          newWickets >= 10 ||
          newLegalBalls >= maxLegalBalls ||
          (freshMatch.currentInningsNumber === 2 && freshMatch.targetRuns !== null && newTotalRuns >= freshMatch.targetRuns);

        if ((spec.isLegal && newLegalBalls % 6 === 0) || inningsEnded) {
          completedOverNumber = overNumber;
          const overSumRow = this.db
            .prepare(
              'SELECT COALESCE(SUM(total_runs), 0) AS over_runs FROM balls WHERE match_id = ? AND innings_number = ? AND over_number = ?',
            )
            .get(matchId, freshMatch.currentInningsNumber, overNumber) as { over_runs: number };
          completedOverRuns = Number(overSumRow.over_runs);
          this.scorePendingPredictions(matchId, freshMatch.currentInningsNumber, overNumber, completedOverRuns);
        }

        if (inningsEnded) {
          this.db.prepare("UPDATE innings SET status = 'completed' WHERE id = ?").run(inningsId);

          if (freshMatch.currentInningsNumber === 1) {
            const target = newTotalRuns + 1;
            this.db
              .prepare("UPDATE matches SET status = 'innings_break', target_runs = ?, updated_at = ? WHERE id = ?")
              .run(target, now, matchId);
          } else {
            const firstInnings = this.db
              .prepare('SELECT total_runs, batting_team FROM innings WHERE match_id = ? AND innings_number = 1')
              .get(matchId) as { total_runs: number; batting_team: string };
            let resultText = 'Match tied!';
            if (newTotalRuns >= (freshMatch.targetRuns ?? 0)) {
              resultText = `${battingTeam} won by ${10 - newWickets} wicket${10 - newWickets === 1 ? '' : 's'}.`;
            } else if (newTotalRuns < Number(firstInnings.total_runs)) {
              const margin = Number(firstInnings.total_runs) - newTotalRuns;
              resultText = `${firstInnings.batting_team} won by ${margin} run${margin === 1 ? '' : 's'}.`;
            }
            this.db
              .prepare("UPDATE matches SET status = 'completed', result_text = ?, updated_at = ? WHERE id = ?")
              .run(resultText, now, matchId);
          }
        } else {
          this.db.prepare("UPDATE matches SET status = 'live', updated_at = ? WHERE id = ?").run(now, matchId);
        }

        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }

      const savedBallRow = this.db
        .prepare('SELECT * FROM balls WHERE id = ?')
        .get(ballId) as Record<string, unknown>;
      const savedBall = mapBallRow(savedBallRow);
      const updatedMatch = getMatchById(this.db, matchId)!;
      const updatedInnings = getInningsForMatch(this.db, matchId).find(
        (i) => i.inningsNumber === freshMatch.currentInningsNumber,
      )!;

      // Broadcast ball IMMEDIATELY (never blocked by AI commentary)
      this.broadcaster.publish(matchId, {
        type: 'ball',
        seq: savedBall.seq,
        matchId,
        inningsNumber: savedBall.inningsNumber,
        over: savedBall.overNumber,
        ball: savedBall.ballInOver,
        runs: savedBall.totalRuns,
        wicket: savedBall.isWicket,
        eventLabel: savedBall.eventLabel,
        data: savedBall,
        innings: updatedInnings,
        match: updatedMatch,
      });

      if (completedOverNumber !== null) {
        this.broadcaster.publish(matchId, {
          type: 'prediction_scored',
          matchId,
          inningsNumber: freshMatch.currentInningsNumber,
          overNumber: completedOverNumber,
          actualRuns: completedOverRuns,
          winningBucket: getBucketForRuns(completedOverRuns),
        });
      }

      // Generate AI commentary asynchronously so live scoreboard is never blocked
      if (this.autoCommentary) {
        void this.generateAndSaveCommentaryAsync(matchId, savedBall);
      }

      return savedBall;
    } finally {
      this.activeDeliveries.delete(matchId);
    }
  }

  private async generateAndSaveCommentaryAsync(matchId: string, ball: BallEventRecord): Promise<void> {
    try {
      const { text, source } = await generateBallCommentary(ball);
      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT OR REPLACE INTO commentary (id, ball_id, match_id, seq, text, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(newId(), ball.id, matchId, ball.seq, text, source, now);

      this.broadcaster.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        ballId: ball.id,
        text,
        source,
      });
    } catch {
      // Never crash simulator on async commentary failure
    }
  }

  private scorePendingPredictions(
    matchId: string,
    inningsNumber: number,
    overNumber: number,
    actualRuns: number,
  ): void {
    const pending = this.db
      .prepare(
        "SELECT id, bucket FROM predictions WHERE match_id = ? AND innings_number = ? AND over_number = ? AND status = 'pending'",
      )
      .all(matchId, inningsNumber, overNumber) as { id: string; bucket: PredictionBucket }[];

    const now = new Date().toISOString();
    const updateStmt = this.db.prepare(
      "UPDATE predictions SET status = 'scored', actual_runs = ?, points_awarded = ?, scored_at = ? WHERE id = ?",
    );
    for (const p of pending) {
      const pts = scorePrediction(p.bucket, actualRuns);
      updateStmt.run(actualRuns, pts, now, p.id);
    }
  }

  private startSecondInnings(matchId: string): void {
    const match = getMatchById(this.db, matchId);
    if (!match) return;
    const exists = this.db
      .prepare('SELECT id FROM innings WHERE match_id = ? AND innings_number = 2')
      .get(matchId) as { id: string } | undefined;

    if (!exists) {
      this.db
        .prepare(
          `INSERT INTO innings (id, match_id, innings_number, batting_team, bowling_team, status)
           VALUES (?, ?, 2, ?, ?, 'in_progress')`,
        )
        .run(newId(), matchId, match.teamB, match.teamA);
    }

    this.db
      .prepare("UPDATE matches SET status = 'live', current_innings_number = 2, updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), matchId);
  }

  resetMatch(matchId: string): void {
    const match = getMatchById(this.db, matchId);
    if (!match) return;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM commentary WHERE match_id = ?').run(matchId);
      this.db.prepare('DELETE FROM balls WHERE match_id = ?').run(matchId);
      this.db.prepare('DELETE FROM innings_summaries WHERE match_id = ?').run(matchId);
      this.db.prepare('DELETE FROM innings WHERE match_id = ?').run(matchId);
      this.db.prepare('DELETE FROM predictions WHERE match_id = ?').run(matchId);

      this.db
        .prepare(
          `INSERT INTO innings (id, match_id, innings_number, batting_team, bowling_team, status)
           VALUES (?, ?, 1, ?, ?, 'in_progress')`,
        )
        .run(newId(), matchId, match.teamA, match.teamB);

      this.db
        .prepare(
          `UPDATE matches
           SET status = 'live', current_innings_number = 1, target_runs = NULL, result_text = NULL, updated_at = ?
           WHERE id = ?`,
        )
        .run(now, matchId);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const freshScore = buildMatchScorecard(this.db, matchId, this.isPaused(matchId));
    if (freshScore) {
      this.broadcaster.publish(matchId, { type: 'match_reset', matchId, score: freshScore });
    }
  }
}
