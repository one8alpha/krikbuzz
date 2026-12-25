import React, { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api';
import type { MatchScorecard, PredictionBucket, PredictionRecord, SafeUser } from '../types';

interface PredictionPanelProps {
  matchId: string;
  scorecard: MatchScorecard;
  user: SafeUser | null;
  refreshSignal: number;
  onRequireAuth: () => void;
}

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Steady scoring' },
  { value: '11+', label: '11+', hint: 'Big over' },
];

export const PredictionPanel: React.FC<PredictionPanelProps> = ({
  matchId,
  scorecard,
  user,
  refreshSignal,
  onRequireAuth,
}) => {
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadPredictions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getPredictions(matchId);
      setPredictions(data.predictions);
    } catch {
      // Quietly handle when offline
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions, user, refreshSignal, scorecard.nextPredictableOver.overNumber, scorecard.nextPredictableOver.inningsNumber]);

  const target = scorecard.nextPredictableOver;
  const alreadyPredicted = predictions.find(
    (p) => p.inningsNumber === target.inningsNumber && p.overNumber === target.overNumber,
  );

  const handleSubmit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await api.submitPrediction(matchId, selectedBucket, target.overNumber, target.inningsNumber);
      setSuccess(`Locked in ${selectedBucket} runs for Over ${target.overNumber}.`);
      await loadPredictions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#1E3252] bg-[#0D192E] p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F4F7FB]">Over Predictions</h2>
          <p className="mt-0.5 text-xs text-[#98ABC4]">
            10 pts exact · 3 pts adjacent · 0 pts miss
          </p>
        </div>
        <span className="font-mono text-xs text-[#C7D4E5] tabular-nums">
          Innings {target.inningsNumber} · Over {target.overNumber}
        </span>
      </div>

      {target.isLocked ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#1E3252] bg-[#07101F] px-3.5 py-3 text-sm text-[#98ABC4]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Predictions are locked until the next innings or match begins.</span>
        </div>
      ) : alreadyPredicted ? (
        <div className="mt-4 rounded-lg border border-[#00E676]/35 bg-[#00E676]/10 px-4 py-3 text-sm text-[#F4F7FB]">
          Prediction submitted for Over {target.overNumber}:{' '}
          <span className="font-mono font-bold text-[#00E676]">{alreadyPredicted.bucket} runs</span>. Scores automatically once the over completes.
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs text-[#C7D4E5]">
            Predict total runs scored in Innings {target.inningsNumber}, Over {target.overNumber}:
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setSelectedBucket(b.value)}
                  className={`rounded-lg border px-3 py-3 text-center transition-colors cursor-pointer ${
                    active
                      ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                      : 'border-[#1E3252] bg-[#07101F] text-[#C7D4E5] hover:border-[#2F4A73]'
                  }`}
                >
                  <div className="font-mono text-base font-bold tabular-nums">{b.label}</div>
                  <div className="mt-0.5 text-[11px] text-[#98ABC4]">{b.hint}</div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="mt-3 w-full rounded-md bg-[#00E676] px-4 py-2.5 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {user ? (submitting ? 'Submitting...' : `Lock Prediction (${selectedBucket})`) : 'Sign In to Predict'}
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
          {error}
        </div>
      )}
      {success && (
        <div className="mt-3 rounded-md border border-[#00E676]/40 bg-[#00E676]/10 px-3 py-2 text-xs text-[#7CFFBA]">
          {success}
        </div>
      )}

      {user && (
        <div className="mt-5 border-t border-[#1E3252] pt-4">
          <h3 className="text-xs font-semibold text-[#C7D4E5]">Your Predictions</h3>
          {loading && predictions.length === 0 ? (
            <p className="mt-2 text-xs text-[#98ABC4]">Loading predictions...</p>
          ) : predictions.length === 0 ? (
            <p className="mt-2 text-xs text-[#98ABC4]">You have not made any predictions for this match yet.</p>
          ) : (
            <div className="mt-2.5 divide-y divide-[#1E3252]/60">
              {predictions.slice(0, 6).map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-mono text-[#C7D4E5] tabular-nums">
                    Inn {p.inningsNumber} · Ov {p.overNumber}
                    <span className="mx-1.5 text-[#5B708E]">·</span>
                    Pick {p.bucket}
                  </span>
                  {p.status === 'scored' ? (
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        (p.pointsAwarded ?? 0) === 10
                          ? 'text-[#00E676]'
                          : (p.pointsAwarded ?? 0) === 3
                            ? 'text-[#FDE68A]'
                            : 'text-[#98ABC4]'
                      }`}
                    >
                      {p.actualRuns} runs · +{p.pointsAwarded} pts
                    </span>
                  ) : (
                    <span className="text-[#98ABC4]">Pending</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
