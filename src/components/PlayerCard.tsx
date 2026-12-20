import { CheckCircle2, Clock, Crown, Radio } from 'lucide-react';
import type { PublicPlayer } from '../shared/types';

interface PlayerCardProps {
  player: PublicPlayer;
  isViewer: boolean;
  index: number;
}

const AVATAR_TONES = [
  'from-amber-500/30 to-amber-900/40 border-amber-400/40 text-amber-200',
  'from-rose-500/30 to-rose-900/40 border-rose-400/40 text-rose-200',
  'from-sky-500/30 to-sky-900/40 border-sky-400/40 text-sky-200',
  'from-emerald-500/30 to-emerald-900/40 border-emerald-400/40 text-emerald-200',
  'from-violet-500/30 to-violet-900/40 border-violet-400/40 text-violet-200',
  'from-orange-500/30 to-orange-900/40 border-orange-400/40 text-orange-200',
  'from-teal-500/30 to-teal-900/40 border-teal-400/40 text-teal-200',
  'from-pink-500/30 to-pink-900/40 border-pink-400/40 text-pink-200',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function PlayerCard({ player, isViewer, index }: PlayerCardProps) {
  const tone = AVATAR_TONES[index % AVATAR_TONES.length];

  return (
    <div
      data-testid={`player-card-${player.id}`}
      style={{ animationDelay: `${index * 55}ms` }}
      className={`vfx-card-enter relative flex items-center justify-between gap-3 rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 ${
        isViewer
          ? 'border-amber-400/50 bg-[#171c29]/95 shadow-[0_0_28px_-8px_rgba(217,165,86,0.4)]'
          : 'border-slate-700/60 bg-[#121622]/90 hover:border-amber-500/35 hover:shadow-[0_12px_28px_-14px_rgba(0,0,0,0.9)]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border bg-gradient-to-br text-sm font-semibold tracking-wider ${tone}`}
        >
          {getInitials(player.displayName)}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium text-stone-100">{player.displayName}</p>
            {isViewer && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/30">
                You
              </span>
            )}
            {player.isHost && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200 ring-1 ring-amber-400/35">
                <Crown className="h-3 w-3 text-amber-300" />
                Host
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="relative flex h-2 w-2 items-center justify-center">
                {player.isConnected && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/60" />
                )}
                <Radio
                  className={`relative h-3 w-3 ${
                    player.isConnected ? 'text-emerald-400' : 'text-amber-400/70'
                  }`}
                />
              </span>
              {player.isConnected ? 'Connected' : 'Reconnecting'}
            </span>
            <span className="text-slate-600">•</span>
            <span>Suspect #{index + 1}</span>
          </div>
        </div>
      </div>

      <div className="shrink-0">
        {player.isReady ? (
          <span className="vfx-stamp-in inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-950/70 px-3 py-1 text-xs font-semibold tracking-wide text-emerald-300 shadow-[0_0_16px_-4px_rgba(52,211,153,0.45)]">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Ready
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-400">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            Waiting
          </span>
        )}
      </div>
    </div>
  );
}
