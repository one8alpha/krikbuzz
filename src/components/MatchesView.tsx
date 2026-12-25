import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { MatchSummary } from '../types';

interface MatchesViewProps {
  activeMatchId: string;
  onSelectMatch: (matchId: string) => void;
}

export const MatchesView: React.FC<MatchesViewProps> = ({ activeMatchId, onSelectMatch }) => {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMatches();
      setMatches(res.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load matches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F4F7FB]">Matches</h1>
          <p className="mt-1 text-sm text-[#98ABC4]">Live broadcasts and upcoming scheduled fixtures</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3252] bg-[#0D192E] px-3.5 py-2 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-4 py-3 text-sm text-[#FF8EA1]">
          {error}
        </div>
      )}

      {loading && matches.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-44 animate-pulse rounded-xl border border-[#1E3252] bg-[#0D192E]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => {
            const isSelected = m.id === activeMatchId;
            const isLive = m.status === 'live' || m.status === 'innings_break';
            return (
              <article
                key={m.id}
                className={`flex flex-col justify-between rounded-xl border p-5 transition-colors ${
                  isSelected
                    ? 'border-[#00E676]/60 bg-[#0D192E]'
                    : 'border-[#1E3252] bg-[#0D192E] hover:border-[#2F4A73]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#98ABC4]">
                    <span className={isLive ? 'font-semibold text-[#00E676]' : 'text-[#98ABC4]'}>
                      {isLive ? 'Live' : m.status === 'completed' ? 'Completed' : 'Upcoming'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{m.format}</span>
                    {typeof m.viewers === 'number' && isLive && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{m.viewers} watching</span>
                      </>
                    )}
                  </div>

                  <h2 className="font-display mt-3 text-lg font-bold text-[#F4F7FB]">{m.title}</h2>
                  <p className="mt-1 text-xs text-[#98ABC4]">{m.venue}</p>

                  {m.currentInnings ? (
                    <div className="mt-4 flex items-baseline justify-between border-t border-[#1E3252] pt-3">
                      <span className="text-xs text-[#C7D4E5]">{m.currentInnings.battingTeam}</span>
                      <span className="font-mono text-lg font-bold text-[#F4F7FB] tabular-nums">
                        {m.currentInnings.totalRuns}/{m.currentInnings.wickets}{' '}
                        <span className="text-xs font-normal text-[#98ABC4]">({m.currentInnings.overs} ov)</span>
                      </span>
                    </div>
                  ) : (
                    <div className="mt-4 border-t border-[#1E3252] pt-3 text-xs text-[#98ABC4]">
                      {m.oversLimit} overs scheduled · Toss pending
                    </div>
                  )}
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    disabled={!isLive && m.status !== 'completed'}
                    onClick={() => onSelectMatch(m.id)}
                    className={`w-full rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                      isLive || m.status === 'completed'
                        ? 'bg-[#00E676] text-[#07101F] hover:bg-[#00C864] cursor-pointer'
                        : 'border border-[#1E3252] bg-[#07101F] text-[#5B708E] cursor-not-allowed'
                    }`}
                  >
                    {isLive ? 'Open Live Match Centre' : m.status === 'completed' ? 'View Scorecard' : 'Starts Soon'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
