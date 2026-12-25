import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { BallEventRecord, ChatMessageRecord, InningsRecord, MatchScorecard, MatchSummary } from '../types';

const CACHE_KEY_PREFIX = 'krikbuzz_scorecard_cache_v1_';

export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface WicketAlert {
  id: string;
  batter: string;
  bowler: string;
  wicketType: string | null;
  overLabel: string;
  scoreText: string;
}

interface UseMatchSocketOptions {
  matchId: string;
  onChatMessage: (msg: ChatMessageRecord) => void;
  onPredictionScored: () => void;
  onWicket: (alert: WicketAlert) => void;
}

export function useMatchSocket({ matchId, onChatMessage, onPredictionScored, onWicket }: UseMatchSocketOptions) {
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(() => {
    try {
      const cached = localStorage.getItem(`${CACHE_KEY_PREFIX}${matchId}`);
      return cached ? (JSON.parse(cached) as MatchScorecard) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [viewers, setViewers] = useState<number>(1);
  const [usingCachedOffline, setUsingCachedOffline] = useState(false);

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef({ onChatMessage, onPredictionScored, onWicket });
  callbacksRef.current = { onChatMessage, onPredictionScored, onWicket };

  const persistCache = useCallback(
    (sc: MatchScorecard) => {
      try {
        localStorage.setItem(`${CACHE_KEY_PREFIX}${matchId}`, JSON.stringify(sc));
      } catch {
        // Ignore storage quota errors
      }
    },
    [matchId],
  );

  const refreshScorecard = useCallback(async () => {
    try {
      const sc = await api.getScorecard(matchId);
      setScorecard(sc);
      setError(null);
      setUsingCachedOffline(false);
      lastSeqRef.current = sc.lastSeq;
      for (const b of sc.recentBalls) {
        seenSeqsRef.current.add(b.seq);
      }
      persistCache(sc);
      return sc;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach match server.';
      setError(message);
      setUsingCachedOffline(true);
      return null;
    } finally {
      setLoading(false);
    }
  }, [matchId, persistCache]);

  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    seenSeqsRef.current.clear();
    lastSeqRef.current = 0;
    setLoading(true);
    setError(null);

    const connectWs = (since: number) => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      ws = new WebSocket(url);

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setWsStatus('connected');
        setUsingCachedOffline(false);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const type = payload.type;

        if (type === 'presence' && typeof payload.viewers === 'number') {
          setViewers(payload.viewers);
          return;
        }

        if (type === 'chat' && payload.message) {
          callbacksRef.current.onChatMessage(payload.message as ChatMessageRecord);
          return;
        }

        if (type === 'prediction_scored') {
          callbacksRef.current.onPredictionScored();
          void refreshScorecard();
          return;
        }

        if (type === 'simulator_state') {
          const paused = Boolean(payload.paused);
          setScorecard((prev) => (prev ? { ...prev, simulatorPaused: paused } : prev));
          return;
        }

        if (type === 'match_reset' && payload.score) {
          const fresh = payload.score as MatchScorecard;
          seenSeqsRef.current.clear();
          lastSeqRef.current = fresh.lastSeq;
          setScorecard(fresh);
          persistCache(fresh);
          callbacksRef.current.onPredictionScored();
          return;
        }

        if (type === 'commentary') {
          const seq = Number(payload.seq);
          const text = String(payload.text || '');
          const source = (payload.source === 'gemini' ? 'gemini' : 'fallback') as 'gemini' | 'fallback';
          setScorecard((prev) => {
            if (!prev) return prev;
            const patch = (b: BallEventRecord) => (b.seq === seq ? { ...b, commentary: text, commentarySource: source } : b);
            const next: MatchScorecard = {
              ...prev,
              recentBalls: prev.recentBalls.map(patch),
              currentOverBalls: prev.currentOverBalls.map(patch),
            };
            persistCache(next);
            return next;
          });
          return;
        }

        if (type === 'ball') {
          const seq = Number(payload.seq);
          if (seenSeqsRef.current.has(seq)) {
            return; // Idempotent duplicate guard
          }
          seenSeqsRef.current.add(seq);
          if (seq > lastSeqRef.current) lastSeqRef.current = seq;

          const newBall = payload.data as BallEventRecord;
          const updatedInnings = payload.innings as InningsRecord;
          const updatedMatch = payload.match as MatchSummary;
          const replayed = Boolean(payload.replayed);

          setScorecard((prev) => {
            if (!prev) {
              void refreshScorecard();
              return prev;
            }
            const recentBalls = [newBall, ...prev.recentBalls.filter((b) => b.seq !== newBall.seq)].slice(0, 24);
            const currentOverBalls =
              newBall.ballInOver === 1 && newBall.isLegal
                ? [newBall]
                : newBall.inningsNumber === prev.currentInnings?.inningsNumber
                  ? [...prev.currentOverBalls.filter((b) => b.seq !== newBall.seq && b.overNumber === newBall.overNumber), newBall]
                  : [newBall];

            const innings = prev.innings.some((i) => i.inningsNumber === updatedInnings.inningsNumber)
              ? prev.innings.map((i) => (i.inningsNumber === updatedInnings.inningsNumber ? updatedInnings : i))
              : [...prev.innings, updatedInnings];

            const completedOvers = Math.floor(updatedInnings.legalBalls / 6);
            const ballInCur = updatedInnings.legalBalls % 6;
            const nextOver = ballInCur === 0 ? completedOvers + 1 : completedOvers + 2;
            const isLocked = nextOver > updatedMatch.oversLimit || updatedInnings.status === 'completed' || updatedMatch.status === 'completed';

            const next: MatchScorecard = {
              ...prev,
              match: updatedMatch,
              innings,
              currentInnings: updatedInnings,
              lastSeq: lastSeqRef.current,
              recentBalls,
              currentOverBalls,
              nextPredictableOver: {
                inningsNumber: updatedInnings.inningsNumber,
                overNumber: Math.min(nextOver, updatedMatch.oversLimit),
                isLocked,
              },
            };
            persistCache(next);
            return next;
          });

          // Trigger wicket notification strictly for live (non-replayed) wickets
          if (!replayed && newBall.isWicket) {
            callbacksRef.current.onWicket({
              id: newBall.id,
              batter: newBall.dismissedBatter || newBall.batterName,
              bowler: newBall.bowlerName,
              wicketType: newBall.wicketType,
              overLabel: `${newBall.overNumber - 1}.${newBall.ballInOver}`,
              scoreText: `${updatedInnings.battingTeam} ${updatedInnings.totalRuns}/${updatedInnings.wickets}`,
            });
          }

          // Re-sync batting/bowling cards cleanly from server DB on wickets or every 6th legal ball
          if (!replayed && (newBall.isWicket || (newBall.isLegal && updatedInnings.legalBalls % 6 === 0) || updatedMatch.status !== 'live')) {
            void refreshScorecard();
          }
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsStatus(navigator.onLine ? 'reconnecting' : 'offline');
        attempt += 1;
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
        reconnectTimer = window.setTimeout(() => {
          connectWs(lastSeqRef.current);
        }, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    void refreshScorecard().then((sc) => {
      if (!disposed) {
        connectWs(sc ? sc.lastSeq : 0);
      }
    });

    const handleOnline = () => {
      if (!disposed) {
        void refreshScorecard().then(() => {
          if (!ws || ws.readyState === WebSocket.CLOSED) {
            connectWs(lastSeqRef.current);
          }
        });
      }
    };
    const handleOffline = () => {
      if (!disposed) {
        setWsStatus('offline');
        setUsingCachedOffline(true);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId, refreshScorecard, persistCache]);

  return {
    scorecard,
    setScorecard,
    loading,
    error,
    wsStatus,
    viewers,
    usingCachedOffline,
    refreshScorecard,
  };
}
