import { useEffect, useState } from 'react';
import { Clock, Eye, EyeOff, FastForward, LogOut, ShieldAlert, Trophy, Volume2, VolumeX } from 'lucide-react';
import { isSoundEnabled, setSoundEnabled } from '../lib/vfx';
import type { PrivatePlayerState, PublicGameView } from '../shared/types';
import { ConnectionBadge, type SyncHealth } from './ConnectionBadge';

interface PhaseHeaderProps {
  roomCode: string;
  isSoloMatch: boolean;
  game: PublicGameView;
  playerState: PrivatePlayerState;
  syncHealth: SyncHealth;
  lastSyncedAt: number | null;
  busy?: boolean;
  onSoloAdvance?: () => Promise<void>;
  onExitSession: () => void;
}

function formatRemaining(phaseEndsAt: string | null, nowMs: number): string {
  if (!phaseEndsAt) return '00:00';
  const diff = Math.max(0, Date.parse(phaseEndsAt) - nowMs);
  const totalSec = Math.ceil(diff / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function PhaseHeader({
  roomCode,
  isSoloMatch,
  game,
  playerState,
  syncHealth,
  lastSyncedAt,
  busy = false,
  onSoloAdvance,
  onExitSession,
}: PhaseHeaderProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [maskSecret, setMaskSecret] = useState(false);
  const [sfxOn, setSfxOn] = useState(() => isSoundEnabled());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const countdown = formatRemaining(game.phaseEndsAt, nowMs);

  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-400/90">
            Case Room {roomCode} • {game.stolenArtifact}
          </p>
          <h1 className="font-display vfx-title-glow text-2xl font-bold tracking-[0.1em] text-stone-100 sm:text-3xl">
            THE LAST ALIBI
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ConnectionBadge health={syncHealth} lastSyncedAt={lastSyncedAt} />
          <button
            type="button"
            onClick={() => {
              const next = !sfxOn;
              setSoundEnabled(next);
              setSfxOn(next);
            }}
            aria-label={sfxOn ? 'Mute game sound effects' : 'Enable game sound effects'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#121622] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            {sfxOn ? <Volume2 className="h-3.5 w-3.5 text-amber-400" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
            <span className="hidden sm:inline">{sfxOn ? 'SFX On' : 'Muted'}</span>
          </button>
          <button
            type="button"
            onClick={onExitSession}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#121622] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Phase Status & Player HUD */}
      <div className="dossier-card rounded-2xl border border-slate-700/60 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                {game.phaseLabel}
              </span>
              <span className="text-xs text-slate-400">Incident: {game.crimeWindow}</span>
            </div>
            <p className="text-xs text-slate-400">
              All phase transitions are controlled by server deadlines.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Server Countdown */}
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-[#090b10] px-4 py-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <span className="font-mono-code text-lg font-bold text-amber-200">{countdown}</span>
            </div>

            {isSoloMatch && game.phase !== 'COMPLETED' && onSoloAdvance && (
              <button
                type="button"
                disabled={busy}
                onClick={onSoloAdvance}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-amber-200 transition hover:bg-amber-500 hover:text-slate-950 disabled:opacity-45"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>Next Phase</span>
              </button>
            )}

            {/* Score */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2">
              <Trophy className="h-4 w-4 text-emerald-400" />
              <div className="text-xs">
                <span className="text-slate-400">Score </span>
                <span className="font-bold text-stone-100">{playerState.score}</span>
              </div>
            </div>

            {/* Role & Alignment Pill */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2 text-xs">
              <ShieldAlert
                className={`h-4 w-4 ${
                  !maskSecret && playerState.isCulprit ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
              {maskSecret ? (
                <span className="font-medium text-slate-400">Identity Hidden</span>
              ) : (
                <span className="font-semibold text-stone-100">
                  {playerState.characterMeta.name}
                  <span
                    className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] uppercase ${
                      playerState.isCulprit
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {playerState.isCulprit ? 'Culprit' : 'Innocent'}
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={() => setMaskSecret((v) => !v)}
                aria-label={maskSecret ? 'Reveal private identity' : 'Mask private identity'}
                className="ml-1 text-slate-400 hover:text-stone-200"
              >
                {maskSecret ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Action Token Strip */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800/80 pt-3 text-xs">
          <span className="rounded-lg border border-slate-800 bg-[#0b0e15] px-2.5 py-1 text-slate-300">
            Investigations: <strong className="text-amber-300">{playerState.investigationsRemaining}</strong>
          </span>
          <span className="rounded-lg border border-slate-800 bg-[#0b0e15] px-2.5 py-1 text-slate-300">
            Forgery Tokens: <strong className="text-rose-300">{playerState.forgeryTokens}</strong>
          </span>
          <span className="rounded-lg border border-slate-800 bg-[#0b0e15] px-2.5 py-1 text-slate-300">
            Verifications: <strong className="text-emerald-300">{playerState.verificationsRemaining}</strong>
          </span>
          <span className="rounded-lg border border-slate-800 bg-[#0b0e15] px-2.5 py-1 text-slate-300">
            Alibi Challenges: <strong className="text-sky-300">{playerState.alibiChallengesRemaining}</strong>
          </span>
          <span className="rounded-lg border border-slate-800 bg-[#0b0e15] px-2.5 py-1 text-slate-300">
            Ability ({playerState.characterMeta.abilityName}):{' '}
            <strong className={playerState.abilityUsed ? 'text-slate-500' : 'text-amber-300'}>
              {playerState.abilityUsed ? 'Used' : 'Ready'}
            </strong>
          </span>
        </div>
      </div>
    </header>
  );
}
