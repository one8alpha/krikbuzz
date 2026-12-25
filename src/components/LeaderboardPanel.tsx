import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { LeaderboardEntry, SafeUser } from '../types';

interface LeaderboardPanelProps {
  matchId: string;
  refreshSignal: number;
  user: SafeUser | null;
  compact?: boolean;
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  matchId,
  refreshSignal,
  user,
  compact = false,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getLeaderboard(matchId);
      setEntries(res.leaderboard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const displayed = compact ? entries.slice(0, 6) : entries;

  return (
    <section className="rounded-xl border border-[#1E3252] bg-[#0D192E] p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F4F7FB]">Prediction Leaderboard</h2>
          <p className="mt-0.5 text-xs text-[#98ABC4]">Updated automatically after each completed over</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          aria-label="Refresh leaderboard"
          className="rounded-md border border-[#1E3252] bg-[#13233D] p-2 text-[#C7D4E5] hover:border-[#00E676] hover:text-[#00E676] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
          {error}
        </div>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[360px] text-left text-sm">
          <thead className="border-b border-[#1E3252] text-xs font-medium text-[#98ABC4]">
            <tr>
              <th className="py-2 pr-3">Rank</th>
              <th className="py-2 pr-3">Username</th>
              <th className="py-2 px-2 text-right">Points</th>
              <th className="py-2 px-2 text-right">Correct</th>
              <th className="py-2 pl-2 text-right">Accuracy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E3252]/60 font-mono tabular-nums">
            {!loading && displayed.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center font-sans text-sm text-[#98ABC4]">
                  No scored predictions yet. Lock a prediction before the next over starts.
                </td>
              </tr>
            ) : (
              displayed.map((entry) => {
                const isMe = user?.id === entry.userId;
                return (
                  <tr
                    key={entry.userId}
                    className={`${isMe ? 'bg-[#00E676]/10' : 'hover:bg-[#13233D]/40'} transition-colors`}
                  >
                    <td className="py-2.5 pr-3 text-[#C7D4E5]">#{entry.rank}</td>
                    <td className="py-2.5 pr-3 font-sans font-medium text-[#F4F7FB]">
                      {entry.username}
                      {isMe && <span className="ml-2 text-xs text-[#00E676]">(You)</span>}
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold text-[#00E676]">{entry.points}</td>
                    <td className="py-2.5 px-2 text-right text-[#C7D4E5]">
                      {entry.correctPredictions}/{entry.totalPredictions}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-[#98ABC4]">{entry.accuracyPercent.toFixed(1)}%</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
