import type { SqliteDb } from './db.ts';
import type {
  BallEventRecord,
  BatterStats,
  BowlerStats,
  ExtraType,
  InningsRecord,
  LeaderboardEntry,
  MatchRecord,
  MatchScorecard,
  OverSummary,
  PredictionBucket,
  PredictionRecord,
} from './types.ts';

export const TEAM_ROSTERS: Record<string, { batters: string[]; bowlers: string[] }> = {
  'Mumbai Strikers': {
    batters: [
      'Aarav Sharma',
      'Rohan Mehta',
      'Ishaan Verma',
      'Kabir Nair',
      'Siddharth Rao',
      'Vikram Desai',
      'Nikhil Joshi',
      'Dev Kulkarni',
      'Karan Malhotra',
      'Pranav Iyer',
      'Arjun Shetty',
    ],
    bowlers: [
      'Arjun Shetty',
      'Pranav Iyer',
      'Karan Malhotra',
      'Dev Kulkarni',
      'Vikram Desai',
    ],
  },
  'Bengaluru Titans': {
    batters: [
      'Rishi Patel',
      'Aditya Rao',
      'Tanmay Gowda',
      'Varun Menon',
      'Harshvardhan Singh',
      'Dhruv Kapoor',
      'Anirudh Bhat',
      'Samir Khan',
      'Raghav Hegde',
      'Yashwant Kumar',
      'Mohit Chawla',
    ],
    bowlers: [
      'Mohit Chawla',
      'Yashwant Kumar',
      'Raghav Hegde',
      'Samir Khan',
      'Anirudh Bhat',
    ],
  },
};

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function calculateRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  const rate = (totalRuns * 6) / legalBalls;
  return Math.round(rate * 100) / 100;
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actualBucket]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function formatEventLabel(
  runsOffBat: number,
  extraRuns: number,
  extraType: ExtraType,
  isWicket: boolean,
): string {
  if (isWicket) {
    return runsOffBat > 0 ? `W+${runsOffBat}` : 'W';
  }
  if (extraType === 'wide') {
    return extraRuns > 1 ? `${extraRuns}Wd` : 'Wd';
  }
  if (extraType === 'noball') {
    return runsOffBat > 0 ? `Nb+${runsOffBat}` : 'Nb';
  }
  if (extraType === 'bye') {
    return `${extraRuns}B`;
  }
  if (extraType === 'legbye') {
    return `${extraRuns}Lb`;
  }
  if (runsOffBat === 0) return '•';
  return String(runsOffBat);
}

export function mapMatchRow(row: Record<string, unknown>): MatchRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    format: String(row.format),
    venue: String(row.venue),
    teamA: String(row.team_a),
    teamAShort: String(row.team_a_short),
    teamB: String(row.team_b),
    teamBShort: String(row.team_b_short),
    status: row.status as MatchRecord['status'],
    oversLimit: Number(row.overs_limit),
    currentInningsNumber: Number(row.current_innings_number),
    tossWinner: String(row.toss_winner),
    tossDecision: String(row.toss_decision),
    targetRuns: row.target_runs === null || row.target_runs === undefined ? null : Number(row.target_runs),
    resultText: row.result_text === null || row.result_text === undefined ? null : String(row.result_text),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapInningsRow(row: Record<string, unknown>): InningsRecord {
  const totalRuns = Number(row.total_runs);
  const legalBalls = Number(row.legal_balls);
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    inningsNumber: Number(row.innings_number),
    battingTeam: String(row.batting_team),
    bowlingTeam: String(row.bowling_team),
    totalRuns,
    wickets: Number(row.wickets),
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    extrasWides: Number(row.extras_wides),
    extrasNoballs: Number(row.extras_noballs),
    extrasByes: Number(row.extras_byes),
    extrasLegbyes: Number(row.extras_legbyes),
    status: row.status as InningsRecord['status'],
  };
}

export function mapBallRow(row: Record<string, unknown>): BallEventRecord {
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    inningsId: String(row.innings_id),
    inningsNumber: Number(row.innings_number),
    seq: Number(row.seq),
    overNumber: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    legalBallNumber: Number(row.legal_ball_number),
    batterName: String(row.batter_name),
    bowlerName: String(row.bowler_name),
    runsOffBat: Number(row.runs_off_bat),
    extraRuns: Number(row.extra_runs),
    totalRuns: Number(row.total_runs),
    extraType: row.extra_type as ExtraType,
    isLegal: Number(row.is_legal) === 1,
    isWicket: Number(row.is_wicket) === 1,
    wicketType: row.wicket_type ? String(row.wicket_type) : null,
    dismissedBatter: row.dismissed_batter ? String(row.dismissed_batter) : null,
    eventLabel: String(row.event_label),
    commentary: row.commentary_text ? String(row.commentary_text) : null,
    commentarySource: row.commentary_source ? (row.commentary_source as 'gemini' | 'fallback') : null,
    createdAt: String(row.created_at),
  };
}

export function mapPredictionRow(row: Record<string, unknown>): PredictionRecord {
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    inningsNumber: Number(row.innings_number),
    overNumber: Number(row.over_number),
    userId: String(row.user_id),
    username: row.username ? String(row.username) : undefined,
    bucket: row.bucket as PredictionBucket,
    status: row.status as 'pending' | 'scored',
    actualRuns: row.actual_runs === null || row.actual_runs === undefined ? null : Number(row.actual_runs),
    pointsAwarded: row.points_awarded === null || row.points_awarded === undefined ? null : Number(row.points_awarded),
    createdAt: String(row.created_at),
    scoredAt: row.scored_at ? String(row.scored_at) : null,
  };
}

export function getBallsSince(db: SqliteDb, matchId: string, sinceSeq: number): BallEventRecord[] {
  const rows = db
    .prepare(
      `SELECT b.*, c.text AS commentary_text, c.source AS commentary_source
       FROM balls b
       LEFT JOIN commentary c ON c.ball_id = b.id
       WHERE b.match_id = ? AND b.seq > ?
       ORDER BY b.seq ASC`,
    )
    .all(matchId, sinceSeq) as Record<string, unknown>[];
  return rows.map(mapBallRow);
}

export function getMatchById(db: SqliteDb, matchId: string): MatchRecord | null {
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as Record<string, unknown> | undefined;
  return row ? mapMatchRow(row) : null;
}

export function getInningsForMatch(db: SqliteDb, matchId: string): InningsRecord[] {
  const rows = db
    .prepare('SELECT * FROM innings WHERE match_id = ? ORDER BY innings_number ASC')
    .all(matchId) as Record<string, unknown>[];
  return rows.map(mapInningsRow);
}

export function computeBattingCard(balls: BallEventRecord[]): BatterStats[] {
  const stats = new Map<string, BatterStats>();
  for (const b of balls) {
    let entry = stats.get(b.batterName);
    if (!entry) {
      entry = {
        name: b.batterName,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
      };
      stats.set(b.batterName, entry);
    }
    entry.runs += b.runsOffBat;
    if (b.extraType !== 'wide') {
      entry.balls += 1;
    }
    if (b.runsOffBat === 4) entry.fours += 1;
    if (b.runsOffBat === 6) entry.sixes += 1;

    if (b.isWicket && b.dismissedBatter) {
      let dismissed = stats.get(b.dismissedBatter);
      if (!dismissed) {
        dismissed = {
          name: b.dismissedBatter,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: true,
          dismissal: b.wicketType || 'out',
        };
        stats.set(b.dismissedBatter, dismissed);
      } else {
        dismissed.isOut = true;
        dismissed.dismissal = `${b.wicketType || 'out'} b ${b.bowlerName}`;
      }
    }
  }

  return Array.from(stats.values()).map((s) => ({
    ...s,
    strikeRate: s.balls > 0 ? Math.round((s.runs * 10000) / s.balls) / 100 : 0,
  }));
}

export function computeBowlingCard(balls: BallEventRecord[]): BowlerStats[] {
  const stats = new Map<string, BowlerStats>();
  for (const b of balls) {
    let entry = stats.get(b.bowlerName);
    if (!entry) {
      entry = {
        name: b.bowlerName,
        legalBalls: 0,
        overs: '0.0',
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noballs: 0,
      };
      stats.set(b.bowlerName, entry);
    }
    if (b.isLegal) {
      entry.legalBalls += 1;
    }
    // Byes & leg-byes do not count against bowler runs
    if (b.extraType === 'bye' || b.extraType === 'legbye') {
      // no bowler runs
    } else {
      entry.runs += b.totalRuns;
    }
    if (b.extraType === 'wide') entry.wides += 1;
    if (b.extraType === 'noball') entry.noballs += 1;
    if (b.isWicket && b.wicketType !== 'run out') {
      entry.wickets += 1;
    }
    entry.overs = formatOvers(entry.legalBalls);
    entry.economy = calculateRunRate(entry.runs, entry.legalBalls);
  }
  return Array.from(stats.values());
}

export function computeOverSummaries(balls: BallEventRecord[]): OverSummary[] {
  const map = new Map<string, OverSummary>();
  for (const b of balls) {
    const key = `${b.inningsNumber}-${b.overNumber}`;
    let over = map.get(key);
    if (!over) {
      over = {
        inningsNumber: b.inningsNumber,
        overNumber: b.overNumber,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        complete: false,
        labels: [],
      };
      map.set(key, over);
    }
    over.runs += b.totalRuns;
    if (b.isWicket) over.wickets += 1;
    if (b.isLegal) over.legalBalls += 1;
    over.labels.push(b.eventLabel);
    if (over.legalBalls >= 6) over.complete = true;
  }
  return Array.from(map.values()).sort((a, b) =>
    a.inningsNumber === b.inningsNumber ? a.overNumber - b.overNumber : a.inningsNumber - b.inningsNumber,
  );
}

export function computeNextPredictableOver(
  match: MatchRecord,
  currentInnings: InningsRecord | null,
): { inningsNumber: number; overNumber: number; isLocked: boolean } {
  if (!currentInnings || match.status === 'completed') {
    return { inningsNumber: match.currentInningsNumber, overNumber: match.oversLimit, isLocked: true };
  }
  // Over numbers are 1-indexed for user-facing predictions: Over 1, Over 2, ...
  const completedOvers = Math.floor(currentInnings.legalBalls / 6);
  const ballInCurrentOver = currentInnings.legalBalls % 6;

  // Before any ball of Over 1 is bowled, fans can predict Over 1.
  // Once a ball of Over N is bowled, Over N is locked; fans predict Over N+1.
  const nextOver = ballInCurrentOver === 0 ? completedOvers + 1 : completedOvers + 2;
  const clamped = Math.min(nextOver, match.oversLimit);
  const isLocked = nextOver > match.oversLimit || currentInnings.status === 'completed';

  return {
    inningsNumber: currentInnings.inningsNumber,
    overNumber: clamped,
    isLocked,
  };
}

export function buildMatchScorecard(db: SqliteDb, matchId: string, simulatorPaused = false): MatchScorecard | null {
  const match = getMatchById(db, matchId);
  if (!match) return null;

  const inningsList = getInningsForMatch(db, matchId);
  const currentInnings =
    inningsList.find((i) => i.inningsNumber === match.currentInningsNumber) ?? inningsList[inningsList.length - 1] ?? null;

  const allBalls = getBallsSince(db, matchId, 0);
  const lastSeq = allBalls.length > 0 ? allBalls[allBalls.length - 1].seq : 0;
  const currentInningsBalls = currentInnings
    ? allBalls.filter((b) => b.inningsNumber === currentInnings.inningsNumber)
    : [];

  const activeOverNumber = currentInnings
    ? Math.floor(currentInnings.legalBalls / 6) + (currentInnings.legalBalls % 6 === 0 && currentInningsBalls.length > 0 ? 0 : 1)
    : 1;

  // Current over balls: show balls of the in-progress over, or last completed over if just finished
  const currentOverBalls = currentInningsBalls.filter((b) => b.overNumber === activeOverNumber);

  const battingCard = computeBattingCard(currentInningsBalls).sort((a, b) => b.runs - a.runs);
  const bowlingCard = computeBowlingCard(currentInningsBalls).sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  const overSummaries = computeOverSummaries(allBalls);

  return {
    match,
    innings: inningsList,
    currentInnings,
    lastSeq,
    recentBalls: [...allBalls].reverse().slice(0, 24),
    currentOverBalls,
    overSummaries,
    battingCard,
    bowlingCard,
    nextPredictableOver: computeNextPredictableOver(match, currentInnings),
    simulatorPaused,
  };
}

export function getLeaderboard(db: SqliteDb, matchId: string): LeaderboardEntry[] {
  const rows = db
    .prepare(
      `SELECT
         u.id AS user_id,
         u.name AS username,
         COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points_awarded ELSE 0 END), 0) AS points,
         COALESCE(SUM(CASE WHEN p.status = 'scored' AND p.points_awarded = 10 THEN 1 ELSE 0 END), 0) AS correct_predictions,
         COALESCE(SUM(CASE WHEN p.status = 'scored' THEN 1 ELSE 0 END), 0) AS total_predictions
       FROM predictions p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.match_id = ?
       GROUP BY u.id, u.name
       ORDER BY points DESC, correct_predictions DESC, u.name ASC`,
    )
    .all(matchId) as Record<string, unknown>[];

  return rows.map((row, idx) => {
    const total = Number(row.total_predictions);
    const correct = Number(row.correct_predictions);
    return {
      rank: idx + 1,
      userId: String(row.user_id),
      username: String(row.username),
      points: Number(row.points),
      correctPredictions: correct,
      totalPredictions: total,
      accuracyPercent: total > 0 ? Math.round((correct * 1000) / total) / 10 : 0,
    };
  });
}

export interface VerifiedMatchFacts {
  matchTitle: string;
  status: string;
  venue: string;
  oversLimit: number;
  targetRuns: number | null;
  resultText: string | null;
  currentInnings: {
    inningsNumber: number;
    battingTeam: string;
    bowlingTeam: string;
    totalRuns: number;
    wickets: number;
    overs: string;
    runRate: number;
    extras: { wides: number; noballs: number; byes: number; legbyes: number };
  } | null;
  allInnings: {
    inningsNumber: number;
    battingTeam: string;
    bowlingTeam: string;
    totalRuns: number;
    wickets: number;
    overs: string;
    runRate: number;
    status: string;
  }[];
  topScorer: BatterStats | null;
  topWicketTaker: BowlerStats | null;
  battingCard: BatterStats[];
  bowlingCard: BowlerStats[];
  previousOver: OverSummary | null;
  latestOver: OverSummary | null;
  totalBallsRecorded: number;
}

export function buildVerifiedFacts(db: SqliteDb, matchId: string, targetInningsNumber?: number): VerifiedMatchFacts | null {
  const scorecard = buildMatchScorecard(db, matchId);
  if (!scorecard) return null;

  const targetInnings = targetInningsNumber
    ? scorecard.innings.find((i) => i.inningsNumber === targetInningsNumber) ?? scorecard.currentInnings
    : scorecard.currentInnings;

  const allBalls = getBallsSince(db, matchId, 0);
  const inningsBalls = targetInnings
    ? allBalls.filter((b) => b.inningsNumber === targetInnings.inningsNumber)
    : [];
  const battingCard = computeBattingCard(inningsBalls).sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlingCard = computeBowlingCard(inningsBalls).sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  const inningsOvers = computeOverSummaries(inningsBalls);
  const completedOvers = inningsOvers.filter((o) => o.complete);

  const previousOver = completedOvers.length > 0 ? completedOvers[completedOvers.length - 1] : null;
  const latestOver = inningsOvers.length > 0 ? inningsOvers[inningsOvers.length - 1] : null;

  return {
    matchTitle: scorecard.match.title,
    status: scorecard.match.status,
    venue: scorecard.match.venue,
    oversLimit: scorecard.match.oversLimit,
    targetRuns: scorecard.match.targetRuns,
    resultText: scorecard.match.resultText,
    currentInnings: targetInnings
      ? {
          inningsNumber: targetInnings.inningsNumber,
          battingTeam: targetInnings.battingTeam,
          bowlingTeam: targetInnings.bowlingTeam,
          totalRuns: targetInnings.totalRuns,
          wickets: targetInnings.wickets,
          overs: targetInnings.overs,
          runRate: targetInnings.runRate,
          extras: {
            wides: targetInnings.extrasWides,
            noballs: targetInnings.extrasNoballs,
            byes: targetInnings.extrasByes,
            legbyes: targetInnings.extrasLegbyes,
          },
        }
      : null,
    allInnings: scorecard.innings.map((i) => ({
      inningsNumber: i.inningsNumber,
      battingTeam: i.battingTeam,
      bowlingTeam: i.bowlingTeam,
      totalRuns: i.totalRuns,
      wickets: i.wickets,
      overs: i.overs,
      runRate: i.runRate,
      status: i.status,
    })),
    topScorer: battingCard.length > 0 ? battingCard[0] : null,
    topWicketTaker: bowlingCard.length > 0 ? bowlingCard[0] : null,
    battingCard,
    bowlingCard,
    previousOver,
    latestOver,
    totalBallsRecorded: allBalls.length,
  };
}
