import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../api';
import type { InningsSummaryRecord, MatchScorecard } from '../types';
import { ballOutcomeStyle } from './ScoreboardHero';

interface CommentaryFeedProps {
  scorecard: MatchScorecard;
}

export const CommentaryFeed: React.FC<CommentaryFeedProps> = ({ scorecard }) => {
  const [subTab, setSubTab] = useState<'commentary' | 'scorecard' | 'summary'>('commentary');
  const [summary, setSummary] = useState<InningsSummaryRecord | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const loadSummary = async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await api.getSummary(scorecard.match.id, scorecard.currentInnings?.inningsNumber);
      setSummary(res.summary);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Unable to load innings summary.');
    } finally {
      setSummaryLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#1E3252] bg-[#0D192E]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E3252] px-5 py-3.5">
        <div className="flex items-center gap-1 rounded-lg bg-[#07101F] p-1">
          <button
            type="button"
            onClick={() => setSubTab('commentary')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'commentary' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
            }`}
          >
            Commentary
          </button>
          <button
            type="button"
            onClick={() => setSubTab('scorecard')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'scorecard' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
            }`}
          >
            Scorecard
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('summary');
              if (!summary) void loadSummary();
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'summary' ? 'bg-[#13233D] text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
            }`}
          >
            Innings Summary
          </button>
        </div>

        <span className="font-mono text-xs text-[#98ABC4] tabular-nums">
          {scorecard.recentBalls.length} recent deliveries
        </span>
      </div>

      {subTab === 'commentary' && (
        <div className="feed-scroll max-h-[540px] divide-y divide-[#1E3252]/80 overflow-y-auto">
          {scorecard.recentBalls.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#98ABC4]">
              Waiting for the match simulator to bowl the first delivery.
            </div>
          ) : (
            scorecard.recentBalls.map((ball) => (
              <article key={ball.id} className="animate-ball-pop flex items-start gap-4 px-5 py-4 hover:bg-[#13233D]/40 transition-colors">
                <div className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                  <span className="font-mono text-xs text-[#98ABC4] tabular-nums">
                    {ball.overNumber - 1}.{ball.ballInOver}
                  </span>
                  <span
                    className={`inline-flex h-8 min-w-[36px] items-center justify-center rounded-md border px-1.5 font-mono text-xs font-bold tabular-nums ${ballOutcomeStyle(ball)}`}
                  >
                    {ball.eventLabel}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#98ABC4]">
                    <span className="font-semibold text-[#F4F7FB]">
                      {ball.bowlerName} to {ball.batterName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {ball.totalRuns} run{ball.totalRuns === 1 ? '' : 's'}
                    </span>
                    {ball.extraType !== 'none' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize text-[#FDE68A]">{ball.extraType}</span>
                      </>
                    )}
                    {ball.isWicket && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#FF8EA1]">Wicket</span>
                      </>
                    )}
                  </div>

                  <p className="mt-1.5 text-sm leading-relaxed text-[#D8E2F0]">
                    {ball.commentary ?? 'Generating ball commentary...'}
                  </p>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {subTab === 'scorecard' && (
        <div className="divide-y divide-[#1E3252]">
          <div className="p-5">
            <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
              Batting — {scorecard.currentInnings?.battingTeam ?? 'Innings'}
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead className="border-b border-[#1E3252] text-xs font-medium text-[#98ABC4]">
                  <tr>
                    <th className="py-2 pr-4">Batter</th>
                    <th className="py-2 px-2 text-right">R</th>
                    <th className="py-2 px-2 text-right">B</th>
                    <th className="py-2 px-2 text-right">4s</th>
                    <th className="py-2 px-2 text-right">6s</th>
                    <th className="py-2 pl-2 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3252]/50 font-mono tabular-nums">
                  {scorecard.battingCard.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center font-sans text-sm text-[#98ABC4]">
                        No batting records yet.
                      </td>
                    </tr>
                  ) : (
                    scorecard.battingCard.map((b) => (
                      <tr key={b.name} className="hover:bg-[#13233D]/40">
                        <td className="py-2.5 pr-4 font-sans">
                          <div className="font-medium text-[#F4F7FB]">{b.name}</div>
                          <div className="text-xs text-[#98ABC4]">{b.isOut ? b.dismissal || 'out' : 'not out'}</div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-[#F4F7FB]">{b.runs}</td>
                        <td className="py-2.5 px-2 text-right text-[#C7D4E5]">{b.balls}</td>
                        <td className="py-2.5 px-2 text-right text-[#C7D4E5]">{b.fours}</td>
                        <td className="py-2.5 px-2 text-right text-[#C7D4E5]">{b.sixes}</td>
                        <td className="py-2.5 pl-2 text-right text-[#98ABC4]">{b.strikeRate.toFixed(1)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-5">
            <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
              Bowling — {scorecard.currentInnings?.bowlingTeam ?? 'Bowling'}
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead className="border-b border-[#1E3252] text-xs font-medium text-[#98ABC4]">
                  <tr>
                    <th className="py-2 pr-4">Bowler</th>
                    <th className="py-2 px-2 text-right">O</th>
                    <th className="py-2 px-2 text-right">R</th>
                    <th className="py-2 px-2 text-right">W</th>
                    <th className="py-2 px-2 text-right">Wd/NB</th>
                    <th className="py-2 pl-2 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E3252]/50 font-mono tabular-nums">
                  {scorecard.bowlingCard.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center font-sans text-sm text-[#98ABC4]">
                        No bowling records yet.
                      </td>
                    </tr>
                  ) : (
                    scorecard.bowlingCard.map((b) => (
                      <tr key={b.name} className="hover:bg-[#13233D]/40">
                        <td className="py-2.5 pr-4 font-sans font-medium text-[#F4F7FB]">{b.name}</td>
                        <td className="py-2.5 px-2 text-right text-[#C7D4E5]">{b.overs}</td>
                        <td className="py-2.5 px-2 text-right text-[#C7D4E5]">{b.runs}</td>
                        <td className="py-2.5 px-2 text-right font-semibold text-[#00E676]">{b.wickets}</td>
                        <td className="py-2.5 px-2 text-right text-[#98ABC4]">{b.wides}/{b.noballs}</td>
                        <td className="py-2.5 pl-2 text-right text-[#98ABC4]">{b.economy.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'summary' && (
        <div className="p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#F4F7FB]">
                Innings {scorecard.currentInnings?.inningsNumber ?? 1} Highlights
              </h3>
              <p className="mt-0.5 text-xs text-[#98ABC4]">
                Generated strictly from verified match database statistics
              </p>
            </div>
            <button
              type="button"
              onClick={loadSummary}
              disabled={summaryLoading}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1E3252] bg-[#13233D] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {summaryError && (
            <div className="mt-4 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-2 text-xs text-[#FF8EA1]">
              {summaryError}
            </div>
          )}

          {summaryLoading && !summary ? (
            <div className="mt-5 space-y-3">
              <div className="h-4 w-3/4 animate-pulse rounded bg-[#13233D]" />
              <div className="h-4 w-full animate-pulse rounded bg-[#13233D]" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-[#13233D]" />
            </div>
          ) : summary ? (
            <div className="mt-5 space-y-4">
              <p className="text-sm leading-relaxed text-[#D8E2F0]">{summary.summaryText}</p>
              <ol className="space-y-3 border-t border-[#1E3252] pt-4">
                {summary.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-[#F4F7FB]">
                    <span className="font-mono text-xs font-semibold text-[#00E676] tabular-nums pt-0.5">
                      0{i + 1}.
                    </span>
                    <span className="leading-relaxed text-[#D8E2F0]">{h}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
};
