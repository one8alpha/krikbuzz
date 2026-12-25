export type UserRole = 'fan' | 'admin';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface MatchRecord {
  id: string;
  title: string;
  format: string;
  venue: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  status: 'live' | 'innings_break' | 'completed' | 'upcoming';
  oversLimit: number;
  currentInningsNumber: number;
  tossWinner: string;
  tossDecision: string;
  targetRuns: number | null;
  resultText: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InningsRecord {
  id: string;
  matchId: string;
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extrasWides: number;
  extrasNoballs: number;
  extrasByes: number;
  extrasLegbyes: number;
  status: 'in_progress' | 'completed';
}

export interface BallEventRecord {
  id: string;
  matchId: string;
  inningsId: string;
  inningsNumber: number;
  seq: number;
  overNumber: number;
  ballInOver: number;
  legalBallNumber: number;
  batterName: string;
  bowlerName: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  eventLabel: string;
  commentary: string | null;
  commentarySource: 'gemini' | 'fallback' | null;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noballs: number;
}

export interface OverSummary {
  inningsNumber: number;
  overNumber: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  complete: boolean;
  labels: string[];
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  userId: string;
  username?: string;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  pointsAwarded: number | null;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  points: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracyPercent: number;
}

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  matchId: string;
  inningsNumber: number;
  summaryText: string;
  highlights: string[];
  source: 'gemini' | 'fallback';
  createdAt: string;
}

export interface MatchScorecard {
  match: MatchRecord;
  innings: InningsRecord[];
  currentInnings: InningsRecord | null;
  lastSeq: number;
  recentBalls: BallEventRecord[];
  currentOverBalls: BallEventRecord[];
  overSummaries: OverSummary[];
  battingCard: BatterStats[];
  bowlingCard: BowlerStats[];
  nextPredictableOver: {
    inningsNumber: number;
    overNumber: number;
    isLocked: boolean;
  };
  simulatorPaused: boolean;
}

export interface WsBallPayload {
  type: 'ball';
  seq: number;
  matchId: string;
  inningsNumber: number;
  over: number;
  ball: number;
  runs: number;
  wicket: boolean;
  eventLabel: string;
  data: BallEventRecord;
  innings: InningsRecord;
  match: MatchRecord;
  replayed?: boolean;
}

export type WsEvent =
  | WsBallPayload
  | { type: 'commentary'; matchId: string; seq: number; ballId: string; text: string; source: 'gemini' | 'fallback' }
  | { type: 'chat'; matchId: string; message: ChatMessageRecord }
  | { type: 'prediction_scored'; matchId: string; inningsNumber: number; overNumber: number; actualRuns: number; winningBucket: PredictionBucket }
  | { type: 'match_reset'; matchId: string; score: MatchScorecard }
  | { type: 'simulator_state'; matchId: string; paused: boolean }
  | { type: 'presence'; matchId: string; viewers: number }
  | { type: 'replay_complete'; matchId: string; lastSeq: number };
