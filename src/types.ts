export type UserRole = 'fan' | 'admin';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface MatchSummary {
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
  currentInnings: InningsRecord | null;
  viewers?: number;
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
  extraType: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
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

export interface MatchScorecard {
  match: MatchSummary;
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

export interface AskResponse {
  matchId: string;
  question: string;
  answer: string;
  source: 'gemini' | 'fallback';
  factsUsed: Record<string, unknown>;
}
