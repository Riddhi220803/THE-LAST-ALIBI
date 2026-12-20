import { Lock, LogOut, ShieldCheck, Users } from 'lucide-react';
import type { PublicRoomState } from '../shared/types';
import { ConnectionBadge, type SyncHealth } from './ConnectionBadge';
import { PlayerCard } from './PlayerCard';

interface GameStartedViewProps {
  room: PublicRoomState;
  syncHealth: SyncHealth;
  lastSyncedAt: number | null;
  onExitSession: () => void;
}

export function GameStartedView({
  room,
  syncHealth,
  lastSyncedAt,
  onExitSession,
}: GameStartedViewProps) {
  return (
    <div className="noir-backdrop min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-400">
              Room Locked • Mystery Active
            </p>
            <h1 className="font-display text-2xl font-bold tracking-[0.1em] text-stone-100 sm:text-3xl">
              THE LAST ALIBI
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <ConnectionBadge health={syncHealth} lastSyncedAt={lastSyncedAt} />
            <button
              type="button"
              onClick={onExitSession}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#121622] px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Return to Landing</span>
            </button>
          </div>
        </header>

        <section className="dossier-card vfx-card-enter rounded-2xl border border-amber-500/45 p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="relative flex h-9 w-9 items-center justify-center">
                  <span className="vfx-seal-ring absolute inset-0 rounded-full border border-emerald-400/50" />
                  <div className="relative flex h-8 w-8 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-950/80 text-emerald-300">
                    <Lock className="h-4 w-4" />
                  </div>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-950/50 px-3 py-1 text-xs font-semibold text-emerald-300">
                  <span>Case File Opened — Room {room.code}</span>
                </div>
              </div>
              <h2 className="font-display vfx-title-glow text-2xl font-bold text-stone-100">
                The Parlor Doors Are Sealed
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                All {room.players.length} suspects are locked into the investigation. Secret roles,
                alibis, clues, and round progression will be activated in the next development stage.
              </p>
            </div>

            {room.startedAt && (
              <div className="shrink-0 rounded-xl border border-slate-800 bg-[#0b0e15] px-4 py-3 text-xs text-slate-400">
                <p className="uppercase tracking-wider text-slate-500">Started At</p>
                <p className="mt-1 font-medium text-stone-200">
                  {new Date(room.startedAt).toLocaleTimeString()}
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0b0e15] px-4 py-3 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Public state isolation verified: future private roles and secret objectives are never
              exposed in room broadcasts.
            </span>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-200">
            <Users className="h-4 w-4 text-amber-400" />
            <span>Locked Suspect Roster ({room.players.length})</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {room.players.map((player, idx) => (
              <PlayerCard
                key={player.id}
                player={player}
                isViewer={room.viewer?.playerId === player.id}
                index={idx}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
