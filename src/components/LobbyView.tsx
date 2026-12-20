import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Play,
  Shield,
  Users,
  XCircle,
} from 'lucide-react';
import { MAX_PLAYERS_PER_ROOM, MIN_PLAYERS_TO_START, type PublicRoomState } from '../shared/types';
import { ConnectionBadge, type SyncHealth } from './ConnectionBadge';
import { PlayerCard } from './PlayerCard';
import { ToastBanner } from './ToastBanner';

interface LobbyViewProps {
  room: PublicRoomState;
  syncHealth: SyncHealth;
  lastSyncedAt: number | null;
  actionLoading: 'ready' | 'start' | 'leave' | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onToggleReady: () => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export function LobbyView({
  room,
  syncHealth,
  lastSyncedAt,
  actionLoading,
  errorMessage,
  onDismissError,
  onToggleReady,
  onStartGame,
  onLeaveRoom,
}: LobbyViewProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const viewer = room.viewer;
  const isHost = Boolean(viewer?.isHost);
  const isReady = Boolean(viewer?.isReady);
  const emptySlotsCount = Math.max(0, MAX_PLAYERS_PER_ROOM - room.players.length);

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      window.setTimeout(() => {
        setCopiedType((current) => (current === type ? null : current));
      }, 2000);
    } catch {
      // Fallback for non-HTTPS or restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedType(type);
      window.setTimeout(() => {
        setCopiedType((current) => (current === type ? null : current));
      }, 2000);
    }
  };

  const shareUrl = `${window.location.origin}/?room=${room.code}`;
  const remainingReady = Math.max(0, MIN_PLAYERS_TO_START - room.readyCount);
  const readyProgressPct = Math.min(100, Math.round((room.readyCount / MIN_PLAYERS_TO_START) * 100));

  return (
    <div className="noir-backdrop min-h-screen px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-400/90">
              Case Lobby
            </p>
            <h1 className="font-display text-2xl font-bold tracking-[0.1em] text-stone-100 sm:text-3xl">
              THE LAST ALIBI
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <ConnectionBadge health={syncHealth} lastSyncedAt={lastSyncedAt} />
            <button
              type="button"
              onClick={onLeaveRoom}
              disabled={actionLoading !== null}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#121622] px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200 disabled:opacity-50"
            >
              {actionLoading === 'leave' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Leave</span>
            </button>
          </div>
        </header>

        {errorMessage && <ToastBanner message={errorMessage} onDismiss={onDismissError} />}

        {/* Room Code & Readiness Summary */}
        <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-7">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
                <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  Private Room Code
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <div
                  data-testid="room-code-display"
                  className="font-mono-code rounded-xl border border-amber-500/45 bg-[#090b10] px-5 py-2.5 text-2xl font-bold tracking-[0.3em] text-amber-300 shadow-[0_0_25px_-8px_rgba(245,188,92,0.45)] sm:text-3xl"
                >
                  {room.code}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(room.code, 'code')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-xs font-semibold text-stone-200 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    {copiedType === 'code' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Code Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-amber-400" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => copyText(shareUrl, 'link')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-xs font-semibold text-stone-200 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    {copiedType === 'link' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5 text-amber-400" />
                        <span>Copy Invite Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Room Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:min-w-[260px]">
              <div className="rounded-xl border border-slate-800 bg-[#0b0e15] px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                  <span>Suspects</span>
                </div>
                <p className="mt-1 text-xl font-bold text-stone-100">
                  {room.players.length}
                  <span className="text-sm font-normal text-slate-500">
                    {' '}
                    / {room.maxPlayers}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0b0e15] px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Ready</span>
                </div>
                <p className="mt-1 text-xl font-bold text-stone-100">
                  {room.readyCount}
                  <span className="text-sm font-normal text-slate-500">
                    {' '}
                    / {room.minPlayers} min
                  </span>
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      room.canStart
                        ? 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
                        : 'bg-gradient-to-r from-amber-500 to-amber-300'
                    }`}
                    style={{ width: `${readyProgressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Suspects Roster */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold tracking-wider text-stone-200">
              Suspect Dossiers
            </h2>
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <Shield className="h-3.5 w-3.5 text-amber-400/80" />
              Server-verified identities • Host cannot alter players
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {room.players.map((player, idx) => (
              <PlayerCard
                key={player.id}
                player={player}
                isViewer={viewer?.playerId === player.id}
                index={idx}
              />
            ))}

            {Array.from({ length: emptySlotsCount }).map((_, idx) => {
              const slotNum = room.players.length + idx + 1;
              const isRequiredSlot = slotNum <= MIN_PLAYERS_TO_START;
              return (
                <div
                  key={`empty-${slotNum}`}
                  className="flex items-center justify-between rounded-xl border border-dashed border-slate-800/90 bg-[#0d1018]/50 px-4 py-4 text-xs text-slate-500"
                >
                  <span>Open Seat #{slotNum}</span>
                  <span className={isRequiredSlot ? 'text-amber-500/70' : 'text-slate-600'}>
                    {isRequiredSlot ? 'Required minimum' : 'Optional'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Action Control Dock */}
        <footer className="dossier-card sticky bottom-4 rounded-2xl border border-slate-700/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-slate-300">
              {room.canStart ? (
                <span className="font-medium text-emerald-300">
                  Minimum readiness met ({room.readyCount} ready).{' '}
                  {isHost ? 'You may start the mystery.' : 'Waiting for the host to start.'}
                </span>
              ) : (
                <span>
                  {remainingReady} more ready {remainingReady === 1 ? 'suspect' : 'suspects'} needed
                  before the host can start (minimum {MIN_PLAYERS_TO_START}).
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {viewer && (
                <button
                  type="button"
                  onClick={onToggleReady}
                  disabled={actionLoading !== null}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition sm:flex-none ${
                    isReady
                      ? 'border border-slate-600 bg-slate-800/90 text-slate-200 hover:border-amber-400/50 hover:text-white'
                      : 'border border-emerald-500/50 bg-emerald-600 text-slate-950 hover:bg-emerald-500'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {actionLoading === 'ready' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isReady ? (
                    <XCircle className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>{isReady ? 'Cancel Ready' : 'Mark Ready'}</span>
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={!room.canStart || actionLoading !== null}
                  className={`vfx-shimmer-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 px-6 py-3 text-sm font-bold uppercase tracking-wider text-slate-950 shadow-lg shadow-amber-900/30 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none ${
                    room.canStart && actionLoading === null ? 'vfx-amber-pulse' : ''
                  }`}
                >
                  {actionLoading === 'start' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" />
                  )}
                  <span>Start Mystery</span>
                </button>
              )}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
