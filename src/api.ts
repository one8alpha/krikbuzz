import type {
  AskResponse,
  ChatMessageRecord,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchScorecard,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  SafeUser,
} from './types';

// Auth token kept strictly in JS memory (persistent session handled via HttpOnly cookie).
let inMemoryToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemoryToken = token;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message = (body && typeof body.error === 'string' && body.error) || `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return body as T;
}

export const api = {
  getMe: () => request<{ user: SafeUser | null; adminSetupAvailable: boolean; geminiEnabled: boolean }>('/api/auth/me'),

  signup: async (payload: { name: string; email: string; password: string }) => {
    const data = await request<{ token: string; user: SafeUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(data.token);
    return data.user;
  },

  setupAdmin: async (payload: { name: string; email: string; password: string }) => {
    const data = await request<{ token: string; user: SafeUser }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(data.token);
    return data.user;
  },

  login: async (payload: { email: string; password: string }) => {
    const data = await request<{ token: string; user: SafeUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(data.token);
    return data.user;
  },

  logout: async () => {
    await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setSessionToken(null);
  },

  getMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),

  getScorecard: (matchId: string) => request<MatchScorecard>(`/api/matches/${encodeURIComponent(matchId)}/scorecard`),

  getBallsSince: (matchId: string, since: number) =>
    request<{ balls: MatchScorecard['recentBalls'] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),

  getPredictions: (matchId: string) =>
    request<{ nextPredictableOver: MatchScorecard['nextPredictableOver']; predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    ),

  submitPrediction: (matchId: string, bucket: PredictionBucket, overNumber?: number, inningsNumber?: number) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: JSON.stringify({ bucket, overNumber, inningsNumber }),
    }),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),

  getChat: (matchId: string) => request<{ messages: ChatMessageRecord[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat`),

  postChat: (matchId: string, text: string) =>
    request<{ message: ChatMessageRecord; moderationSource: string }>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (matchId: string, question: string) =>
    request<AskResponse>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  getSummary: (matchId: string, inningsNumber?: number) =>
    request<{ summary: InningsSummaryRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/summary${inningsNumber ? `?innings=${inningsNumber}` : ''}`,
    ),

  simulate: (
    matchId: string,
    action: 'next_ball' | 'wicket' | 'boundary_four' | 'boundary_six' | 'wide' | 'noball' | 'complete_over' | 'pause' | 'resume' | 'reset',
  ) =>
    request<{ ok: boolean; scorecard: MatchScorecard }>(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
};
