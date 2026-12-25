/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Radio, Trophy, Sparkles, Target, Calendar, X } from 'lucide-react';
import { api } from './api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { TopBar, type NavTab } from './components/TopBar';
import { ScoreboardHero } from './components/ScoreboardHero';
import { CommentaryFeed } from './components/CommentaryFeed';
import { PredictionPanel } from './components/PredictionPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { FanChatPanel } from './components/FanChatPanel';
import { AskAIPanel } from './components/AskAIPanel';
import { MatchesView } from './components/MatchesView';
import { AdminControls } from './components/AdminControls';
import { AuthModal } from './components/AuthModal';
import { OfflineBanner, PWAInstallButton, WicketNotificationToggle } from './components/PWAControls';
import type { ChatMessageRecord, SafeUser } from './types';

interface WicketToast {
  id: string;
  batter: string;
  bowler: string;
  wicketType: string | null;
  overLabel: string;
  scoreText: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('live');
  const [activeMatchId, setActiveMatchId] = useState<string>('demo');
  const [user, setUser] = useState<SafeUser | null>(null);
  const [adminSetupAvailable, setAdminSetupAvailable] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | 'profile'>('login');

  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [leaderboardSignal, setLeaderboardSignal] = useState(0);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(true);
  const [wicketToast, setWicketToast] = useState<WicketToast | null>(null);

  // Restore session via HttpOnly cookie on initial load
  useEffect(() => {
    void api
      .getMe()
      .then((res) => {
        setUser(res.user);
        setAdminSetupAvailable(res.adminSetupAvailable);
      })
      .catch(() => {
        // Offline or unreachable
      });
  }, []);

  // Load initial chat history for active match
  useEffect(() => {
    void api
      .getChat(activeMatchId)
      .then((res) => setChatMessages(res.messages))
      .catch(() => {
        // Keep existing messages if offline
      });
  }, [activeMatchId]);

  const handleChatMessage = useCallback((msg: ChatMessageRecord) => {
    setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-79), msg]));
  }, []);

  const handlePredictionScored = useCallback(() => {
    setLeaderboardSignal((n) => n + 1);
  }, []);

  const handleWicket = useCallback(
    (alert: WicketToast) => {
      if (!wicketAlertsEnabled) return;
      setWicketToast(alert);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`WICKET! ${alert.batter} is out`, {
            body: `${alert.scoreText} · Over ${alert.overLabel} · b ${alert.bowler}`,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore notification errors in restricted iframes
        }
      }
    },
    [wicketAlertsEnabled],
  );

  // Auto-dismiss wicket toast after 5 seconds
  useEffect(() => {
    if (!wicketToast) return;
    const t = window.setTimeout(() => setWicketToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [wicketToast]);

  const { scorecard, setScorecard, loading, error, wsStatus, viewers, usingCachedOffline, refreshScorecard } =
    useMatchSocket({
      matchId: activeMatchId,
      onChatMessage: handleChatMessage,
      onPredictionScored: handlePredictionScored,
      onWicket: handleWicket,
    });

  const handleToggleWicketAlerts = async () => {
    const next = !wicketAlertsEnabled;
    setWicketAlertsEnabled(next);
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Gracefully ignore in sandboxed contexts
      }
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
  };

  const handleAuthSuccess = (nextUser: SafeUser) => {
    setUser(nextUser);
    if (nextUser.role === 'admin') {
      setAdminSetupAvailable(false);
    }
  };

  const openSignIn = () => {
    setAuthModalMode('login');
    setAuthModalOpen(true);
  };

  const openProfile = () => {
    setAuthModalMode('profile');
    setAuthModalOpen(true);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#07101F] text-[#F4F7FB]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onOpenAuth={openSignIn}
        onOpenProfile={openProfile}
      />

      {/* Wicket Alert Toast */}
      {wicketToast && (
        <div
          role="status"
          aria-live="assertive"
          className="animate-ball-pop fixed right-4 top-20 z-50 flex w-[calc(100%-2rem)] max-w-sm items-start justify-between gap-3 rounded-xl border border-[#FF4D6A] bg-[#160D1C] p-4 shadow-2xl"
        >
          <div>
            <div className="text-xs font-bold tracking-wide text-[#FF4D6A]">WICKET FALLEN</div>
            <p className="mt-1 text-sm font-semibold text-[#F4F7FB]">
              {wicketToast.batter} ({wicketToast.wicketType || 'out'})
            </p>
            <p className="mt-0.5 font-mono text-xs text-[#C7D4E5] tabular-nums">
              {wicketToast.scoreText} · Ov {wicketToast.overLabel} · b {wicketToast.bowler}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWicketToast(null)}
            aria-label="Dismiss wicket alert"
            className="text-[#98ABC4] hover:text-[#F4F7FB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-12 lg:px-8">
        {activeTab === 'matches' && (
          <MatchesView
            activeMatchId={activeMatchId}
            onSelectMatch={(id) => {
              setActiveMatchId(id);
              setActiveTab('live');
            }}
          />
        )}

        {activeTab !== 'matches' && loading && !scorecard && (
          <div className="space-y-6">
            <div className="h-52 animate-pulse rounded-xl border border-[#1E3252] bg-[#0D192E]" />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="h-96 animate-pulse rounded-xl border border-[#1E3252] bg-[#0D192E] lg:col-span-8" />
              <div className="h-96 animate-pulse rounded-xl border border-[#1E3252] bg-[#0D192E] lg:col-span-4" />
            </div>
          </div>
        )}

        {activeTab !== 'matches' && !scorecard && error && (
          <div className="rounded-xl border border-[#FF4D6A]/40 bg-[#0D192E] p-8 text-center">
            <h2 className="font-display text-lg font-bold text-[#F4F7FB]">Unable to load live match</h2>
            <p className="mt-2 text-sm text-[#98ABC4]">{error}</p>
            <button
              type="button"
              onClick={() => void refreshScorecard()}
              className="mt-5 rounded-md bg-[#00E676] px-4 py-2 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        )}

        {activeTab === 'live' && scorecard && (
          <div className="space-y-6">
            <ScoreboardHero
              scorecard={scorecard}
              wsStatus={wsStatus}
              viewers={viewers}
              usingCachedOffline={usingCachedOffline}
            />

            {/* Utility strip directly under scoreboard hero */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#98ABC4]">
                <span>Toss: {scorecard.match.tossWinner} elected to {scorecard.match.tossDecision}</span>
                {scorecard.overSummaries.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Last completed over:{' '}
                      {(() => {
                        const completed = scorecard.overSummaries.filter((o) => o.complete);
                        const last = completed[completed.length - 1];
                        return last ? `Ov ${last.overNumber} (${last.runs} runs)` : 'In progress';
                      })()}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <WicketNotificationToggle enabled={wicketAlertsEnabled} onToggle={() => void handleToggleWicketAlerts()} />
                <PWAInstallButton />
              </div>
            </div>

            {user?.role === 'admin' && (
              <AdminControls
                matchId={activeMatchId}
                paused={scorecard.simulatorPaused}
                onScorecardUpdate={(sc) => setScorecard(sc)}
              />
            )}

            {/* Main 2-column match centre layout */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7 xl:col-span-8">
                <CommentaryFeed scorecard={scorecard} />
                <AskAIPanel matchId={activeMatchId} />
              </div>

              <div className="space-y-6 lg:col-span-5 xl:col-span-4">
                <PredictionPanel
                  matchId={activeMatchId}
                  scorecard={scorecard}
                  user={user}
                  refreshSignal={leaderboardSignal}
                  onRequireAuth={openSignIn}
                />
                <FanChatPanel
                  matchId={activeMatchId}
                  messages={chatMessages}
                  user={user}
                  onRequireAuth={openSignIn}
                />
                <LeaderboardPanel
                  matchId={activeMatchId}
                  refreshSignal={leaderboardSignal}
                  user={user}
                  compact
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'predictions' && scorecard && (
          <div className="mx-auto max-w-4xl space-y-6">
            <ScoreboardHero
              scorecard={scorecard}
              wsStatus={wsStatus}
              viewers={viewers}
              usingCachedOffline={usingCachedOffline}
            />
            <div className="grid gap-6 md:grid-cols-2">
              <PredictionPanel
                matchId={activeMatchId}
                scorecard={scorecard}
                user={user}
                refreshSignal={leaderboardSignal}
                onRequireAuth={openSignIn}
              />
              <section className="rounded-xl border border-[#1E3252] bg-[#0D192E] p-5">
                <h2 className="font-display text-lg font-bold text-[#F4F7FB]">Recent Overs</h2>
                <p className="mt-0.5 text-xs text-[#98ABC4]">Actual runs scored per over</p>
                <div className="mt-4 divide-y divide-[#1E3252]/60 font-mono text-sm tabular-nums">
                  {scorecard.overSummaries.length === 0 ? (
                    <p className="py-8 text-center font-sans text-sm text-[#98ABC4]">No overs recorded yet.</p>
                  ) : (
                    [...scorecard.overSummaries].reverse().map((ov) => (
                      <div key={`${ov.inningsNumber}-${ov.overNumber}`} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-[#C7D4E5]">
                          Inn {ov.inningsNumber} · Over {ov.overNumber}
                        </span>
                        <span className="text-xs text-[#98ABC4] truncate">{ov.labels.join(' ')}</span>
                        <span className="font-semibold text-[#00E676] whitespace-nowrap">
                          {ov.runs} runs
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#F4F7FB]">Leaderboard</h1>
              <p className="mt-1 text-sm text-[#98ABC4]">Top predictors for the live match</p>
            </div>
            <LeaderboardPanel matchId={activeMatchId} refreshSignal={leaderboardSignal} user={user} />
          </div>
        )}

        {activeTab === 'ask' && (
          <div className="mx-auto max-w-4xl space-y-6">
            {scorecard && (
              <ScoreboardHero
                scorecard={scorecard}
                wsStatus={wsStatus}
                viewers={viewers}
                usingCachedOffline={usingCachedOffline}
              />
            )}
            <AskAIPanel matchId={activeMatchId} />
          </div>
        )}
      </main>

      {/* Quiet minimal footer */}
      <footer className="hidden border-t border-[#1E3252] py-6 md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 text-xs text-[#98ABC4] sm:px-6 lg:px-8">
          <span>Krikbuzz Live · Every Ball. Every Moment. Every Fan.</span>
          <span>Live Match Centre</span>
        </div>
      </footer>

      {/* Mobile bottom navigation bar (compact <= 56px, well within 15% cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-5 border-t border-[#1E3252] bg-[#07101F]/95 backdrop-blur-md md:hidden"
      >
        {[
          { id: 'live' as NavTab, label: 'Live', icon: Radio },
          { id: 'matches' as NavTab, label: 'Matches', icon: Calendar },
          { id: 'predictions' as NavTab, label: 'Predict', icon: Target },
          { id: 'leaderboard' as NavTab, label: 'Ranks', icon: Trophy },
          { id: 'ask' as NavTab, label: 'Ask AI', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#00E676]' : 'text-[#98ABC4]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        user={user}
        adminSetupAvailable={adminSetupAvailable}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
        onLogout={handleLogout}
      />

      <OfflineBanner />
    </div>
  );
}
