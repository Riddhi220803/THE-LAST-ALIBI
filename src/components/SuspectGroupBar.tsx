import { AlertCircle, CheckCircle2, Crosshair, Eye, ShieldCheck, Skull, Users } from 'lucide-react';
import { playClickSfx } from '../lib/vfx';
import type { PublicGameView, PublicPlayer } from '../shared/types';

export type SuspicionLevel = 'UNMARKED' | 'WATCHING' | 'PRIME_SUSPECT' | 'CLEARED';

interface SuspectGroupBarProps {
  players: PublicPlayer[];
  viewerId: string;
  game: PublicGameView;
  suspicionMap: Record<string, SuspicionLevel>;
  selectedSuspectId: string | null;
  onSelectSuspect: (playerId: string | null) => void;
  onCycleSuspicion: (playerId: string) => void;
}

export function SuspectGroupBar({
  players,
  viewerId,
  game,
  suspicionMap,
  selectedSuspectId,
  onSelectSuspect,
  onCycleSuspicion,
}: SuspectGroupBarProps) {
  return (
    <section className="dossier-card rounded-2xl border border-amber-500/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-amber-400" />
          <h2 className="font-display text-sm font-bold tracking-wider text-stone-100 sm:text-base">
            The Suspect Group ({players.length} Members)
          </h2>
          <span className="rounded-full border border-rose-500/45 bg-rose-950/60 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-200">
            Only 1 Culprit Among You
          </span>
        </div>
        <p className="text-[11px] text-slate-400">
          Click any group member to inspect their alibi, movement, or pin suspicion.
        </p>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        {players.map((p) => {
          const isSelf = p.id === viewerId;
          const alibi = game.alibis.find((a) => a.playerId === p.id);
          const suspicion = suspicionMap[p.id] ?? 'UNMARKED';
          const isSelected = selectedSuspectId === p.id;
          const isCulpritRevealed = game.resolution?.culpritPlayerId === p.id;
          const visitsCount = game.investigationHistory.filter((h) => h.playerId === p.id).length;

          return (
            <div
              key={p.id}
              className={`group relative flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
                isCulpritRevealed
                  ? 'border-rose-500 bg-rose-950/55 shadow-[0_0_24px_-4px_rgba(244,63,94,0.65)]'
                  : isSelected
                    ? 'border-amber-400 bg-amber-950/30 shadow-[0_0_20px_-6px_rgba(245,188,92,0.5)]'
                    : alibi?.confirmedFalse || suspicion === 'PRIME_SUSPECT'
                      ? 'border-rose-500/55 bg-[#1b1016]'
                      : suspicion === 'WATCHING'
                        ? 'border-amber-500/50 bg-[#181510]'
                        : suspicion === 'CLEARED'
                          ? 'border-emerald-500/40 bg-[#0e1916] opacity-80'
                          : 'border-slate-700/70 bg-[#0b0e15] hover:border-slate-500'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  playClickSfx();
                  onSelectSuspect(isSelected ? null : p.id);
                }}
                className="w-full text-left focus:outline-none"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold text-stone-100">
                    {p.displayName}
                  </span>
                  {isSelf ? (
                    <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                      You
                    </span>
                  ) : p.isBot ? (
                    <span className="shrink-0 rounded bg-sky-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                      CPU
                    </span>
                  ) : null}
                </div>

                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>{visitsCount} wings</span>
                  <span>{p.score} pts</span>
                </div>
              </button>

              <div className="mt-2 flex items-center justify-between gap-1 border-t border-slate-800/80 pt-1.5">
                {isCulpritRevealed ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-300">
                    <Skull className="h-3 w-3" />
                    Culprit
                  </span>
                ) : alibi?.confirmedFalse ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-rose-300">
                    <AlertCircle className="h-3 w-3" />
                    False Alibi
                  </span>
                ) : !isSelf && !game.resolution ? (
                  <button
                    type="button"
                    onClick={() => onCycleSuspicion(p.id)}
                    className={`inline-flex w-full items-center justify-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                      suspicion === 'PRIME_SUSPECT'
                        ? 'bg-rose-500/25 text-rose-200'
                        : suspicion === 'WATCHING'
                          ? 'bg-amber-500/20 text-amber-200'
                          : suspicion === 'CLEARED'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-slate-800/80 text-slate-400 hover:text-stone-200'
                    }`}
                  >
                    {suspicion === 'PRIME_SUSPECT' ? (
                      <>
                        <Crosshair className="h-2.5 w-2.5" />
                        Suspect
                      </>
                    ) : suspicion === 'WATCHING' ? (
                      <>
                        <Eye className="h-2.5 w-2.5" />
                        Watch
                      </>
                    ) : suspicion === 'CLEARED' ? (
                      <>
                        <ShieldCheck className="h-2.5 w-2.5" />
                        Clear
                      </>
                    ) : (
                      'Mark'
                    )}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300/80">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Member
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
