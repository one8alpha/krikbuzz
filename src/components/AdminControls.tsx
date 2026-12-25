import React, { useState } from 'react';
import { Play, Pause, RotateCcw, FastForward } from 'lucide-react';
import { api } from '../api';
import type { MatchScorecard } from '../types';

interface AdminControlsProps {
  matchId: string;
  paused: boolean;
  onScorecardUpdate: (sc: MatchScorecard) => void;
}

export const AdminControls: React.FC<AdminControlsProps> = ({ matchId, paused, onScorecardUpdate }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (
    action: 'next_ball' | 'wicket' | 'boundary_four' | 'boundary_six' | 'complete_over' | 'pause' | 'resume' | 'reset',
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.simulate(matchId, action);
      if (res.scorecard) onScorecardUpdate(res.scorecard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation command failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#1E3252] bg-[#0D192E] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">Admin Simulator Controls</h3>
          <p className="text-xs text-[#98ABC4]">Protected admin-only endpoint · Single authoritative demo engine</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => run('next_ball')}
            className="rounded-md bg-[#00E676] px-3 py-1.5 text-xs font-semibold text-[#07101F] hover:bg-[#00C864] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Next Ball
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('boundary_four')}
            className="rounded-md border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Four (4)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('boundary_six')}
            className="rounded-md border border-[#00E676]/50 bg-[#00E676]/15 px-3 py-1.5 text-xs font-semibold text-[#00E676] hover:bg-[#00E676]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Six (6)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('wicket')}
            className="rounded-md border border-[#FF4D6A]/50 bg-[#FF4D6A]/15 px-3 py-1.5 text-xs font-semibold text-[#FF8EA1] hover:bg-[#FF4D6A]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Wicket
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('complete_over')}
            className="inline-flex items-center gap-1 rounded-md border border-[#1E3252] bg-[#13233D] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FastForward className="h-3.5 w-3.5" />
            Finish Over
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(paused ? 'resume' : 'pause')}
            className="inline-flex items-center gap-1 rounded-md border border-[#1E3252] bg-[#13233D] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#00E676] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => run('reset')}
            className="inline-flex items-center gap-1 rounded-md border border-[#1E3252] bg-[#13233D] px-3 py-1.5 text-xs font-medium text-[#F4F7FB] hover:border-[#FF4D6A] hover:text-[#FF8EA1] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-2.5 rounded-md border border-[#FF4D6A]/40 bg-[#FF4D6A]/10 px-3 py-1.5 text-xs text-[#FF8EA1]">
          {error}
        </div>
      )}
    </section>
  );
};
