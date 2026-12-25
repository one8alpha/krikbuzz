import React from 'react';
import type { BallEventRecord, MatchScorecard } from '../types';
import type { WsConnectionStatus } from '../hooks/useMatchSocket';

interface ScoreboardHeroProps {
  scorecard: MatchScorecard;
  wsStatus: WsConnectionStatus;
  viewers: number;
  usingCachedOffline: boolean;
}

export function ballOutcomeStyle(ball: BallEventRecord): string {
  if (ball.isWicket) return 'border-[#FF4D6A] bg-[#FF4D6A]/20 text-[#FF8EA1]';
  if (ball.runsOffBat === 6) return 'border-[#00E676] bg-[#00E676]/20 text-[#00E676]';
  if (ball.runsOffBat === 4) return 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#7DD3FC]';
  if (ball.extraType !== 'none') return 'border-[#FBBF24]/70 bg-[#FBBF24]/15 text-[#FDE68A]';
  if (ball.runsOffBat === 0) return 'border-[#253B5E] bg-[#0D192E] text-[#98ABC4]';
  return 'border-[#2F4A73] bg-[#13233D] text-[#F4F7FB]';
}

export const ScoreboardHero: React.FC<ScoreboardHeroProps> = ({
  scorecard,
  wsStatus,
  viewers,
  usingCachedOffline,
}) => {
  const { match, currentInnings, currentOverBalls, innings } = scorecard;
  const firstInnings = innings.find((i) => i.inningsNumber === 1);

  const statusText =
    match.status === 'completed'
      ? match.resultText || 'Match Completed'
      : match.status === 'innings_break'
        ? `Innings Break · Target ${match.targetRuns}`
        : match.status === 'upcoming'
          ? 'Upcoming Fixture'
          : scorecard.simulatorPaused
            ? 'Paused by Admin'
            : 'Live';

  const requiredRuns =
    currentInnings && match.currentInningsNumber === 2 && match.targetRuns !== null
      ? Math.max(0, match.targetRuns - currentInnings.totalRuns)
      : null;
  const ballsRemaining =
    currentInnings && match.currentInningsNumber === 2
      ? Math.max(0, match.oversLimit * 6 - currentInnings.legalBalls)
      : null;

  return (
    <section className="relative overflow-hidden rounded-xl border border-[#1E3252] bg-[#0D192E]">
      {/* Stadium floodlight backdrop with measured dark scrim */}
      <img
        src="/src/assets/images/stadium_night_hero_1797859664461.jpg"
        alt="Night cricket stadium under floodlights"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07101F] via-[#07101F]/80 to-[#07101F]/55" />

      <div className="relative px-6 py-7 sm:px-8 sm:py-8">
        {/* Clean unboxed match metadata line (zero pills) */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#C7D4E5]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#00E676]">
              {wsStatus === 'connected' && match.status === 'live' && !scorecard.simulatorPaused && (
                <span className="h-2 w-2 rounded-full bg-[#00E676]" aria-hidden="true" />
              )}
              {statusText}
            </span>
            <span aria-hidden="true" className="text-[#5B708E]">·</span>
            <span>{match.format}</span>
            <span aria-hidden="true" className="text-[#5B708E]">·</span>
            <span>{match.venue}</span>
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums text-[#98ABC4]">
            <span>
              {usingCachedOffline
                ? 'Offline Cache'
                : wsStatus === 'connected'
                  ? 'Stream Connected'
                  : wsStatus === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Connecting'}
            </span>
            <span aria-hidden="true" className="text-[#5B708E]">·</span>
            <span>{viewers} watching</span>
          </div>
        </div>

        {/* Main scoreboard row */}
        <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-medium text-[#98ABC4]">
              {currentInnings ? `${currentInnings.battingTeam} vs ${currentInnings.bowlingTeam}` : match.title}
            </p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-4">
              <h1 className="font-mono text-5xl font-bold tracking-tight text-[#F4F7FB] tabular-nums sm:text-6xl">
                {currentInnings ? `${currentInnings.totalRuns}/${currentInnings.wickets}` : '0/0'}
              </h1>
              <div className="flex items-baseline gap-3 font-mono text-lg text-[#C7D4E5] tabular-nums">
                <span>
                  {currentInnings ? currentInnings.overs : '0.0'}
                  <span className="text-sm text-[#98ABC4]"> / {match.oversLimit}.0 ov</span>
                </span>
                <span aria-hidden="true" className="text-[#5B708E]">·</span>
                <span>
                  <span className="text-sm text-[#98ABC4]">CRR </span>
                  <span className="font-semibold text-[#00E676]">
                    {currentInnings ? currentInnings.runRate.toFixed(2) : '0.00'}
                  </span>
                </span>
              </div>
            </div>

            {match.currentInningsNumber === 2 && firstInnings && requiredRuns !== null && ballsRemaining !== null && (
              <p className="mt-2.5 text-sm text-[#C7D4E5]">
                {firstInnings.battingTeam} {firstInnings.totalRuns}/{firstInnings.wickets} ({firstInnings.overs} ov)
                <span aria-hidden="true" className="mx-2 text-[#5B708E]">·</span>
                {match.status === 'completed'
                  ? match.resultText
                  : `Need ${requiredRuns} run${requiredRuns === 1 ? '' : 's'} from ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`}
              </p>
            )}
            {match.currentInningsNumber === 1 && currentInnings && (
              <p className="mt-2.5 text-sm text-[#98ABC4]">
                Every Ball. Every Moment. Every Fan.
                <span aria-hidden="true" className="mx-2 text-[#5B708E]">·</span>
                Extras {currentInnings.extrasWides + currentInnings.extrasNoballs + currentInnings.extrasByes + currentInnings.extrasLegbyes}
                {' '}(W {currentInnings.extrasWides}, NB {currentInnings.extrasNoballs}, B {currentInnings.extrasByes}, LB {currentInnings.extrasLegbyes})
              </p>
            )}
          </div>

          {/* Current over deliveries strip */}
          <div className="shrink-0">
            <p className="mb-2 text-xs font-medium text-[#98ABC4]">
              Current Over
              {currentOverBalls.length > 0 && (
                <span className="ml-2 font-mono tabular-nums text-[#C7D4E5]">
                  Over {currentOverBalls[0].overNumber}
                </span>
              )}
            </p>
            <div className="flex min-h-[40px] flex-wrap items-center gap-2">
              {currentOverBalls.length === 0 ? (
                <span className="text-xs text-[#98ABC4]">Waiting for first delivery...</span>
              ) : (
                currentOverBalls.map((ball) => (
                  <span
                    key={ball.id}
                    title={`Ball ${ball.overNumber - 1}.${ball.ballInOver}: ${ball.batterName} vs ${ball.bowlerName}`}
                    className={`animate-ball-pop inline-flex h-10 min-w-[40px] items-center justify-center rounded-md border px-2 font-mono text-sm font-semibold tabular-nums ${ballOutcomeStyle(ball)}`}
                  >
                    {ball.eventLabel}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
