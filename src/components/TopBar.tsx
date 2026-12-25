import React from 'react';
import type { SafeUser } from '../types';

export type NavTab = 'live' | 'matches' | 'predictions' | 'leaderboard' | 'ask';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: SafeUser | null;
  onOpenAuth: () => void;
  onOpenProfile: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'matches', label: 'Matches' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'ask', label: 'Ask AI' },
];

export const TopBar: React.FC<TopBarProps> = ({ activeTab, onSelectTab, user, onOpenAuth, onOpenProfile }) => {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#1E3252] bg-[#07101F]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('live')}
          className="font-display flex items-center text-xl font-bold tracking-tight text-[#F4F7FB] whitespace-nowrap shrink-0 cursor-pointer hover:text-[#00E676] transition-colors"
        >
          Krikbuzz Live
        </button>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#00E676]' : 'text-[#98ABC4] hover:text-[#F4F7FB]'
                }`}
              >
                {item.label}
                {active && <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#00E676]" />}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="rounded-md border border-[#1E3252] bg-[#0D192E] px-4 py-2 text-sm font-medium text-[#F4F7FB] hover:border-[#00E676] transition-colors whitespace-nowrap shrink-0 max-w-[160px] truncate cursor-pointer"
            >
              {user.name}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-md bg-[#00E676] px-4 py-2 text-sm font-semibold text-[#07101F] hover:bg-[#00C864] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
