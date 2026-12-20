import { FormEvent, useState } from 'react';
import { ArrowRight, Cpu, KeyRound, Loader2, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { ROOM_CODE_LENGTH } from '../shared/types';
import { normalizeRoomCode, validateDisplayName } from '../shared/validation';
import { ToastBanner } from './ToastBanner';

interface LandingPageProps {
  initialRoomCode?: string;
  isLoading: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onCreateRoom: (displayName: string) => Promise<void>;
  onJoinRoom: (roomCode: string, displayName: string) => Promise<void>;
  onCreateSoloRoom: (displayName: string, totalPlayers: number) => Promise<void>;
}

export function LandingPage({
  initialRoomCode = '',
  isLoading,
  errorMessage,
  onDismissError,
  onCreateRoom,
  onJoinRoom,
  onCreateSoloRoom,
}: LandingPageProps) {
  const [mode, setMode] = useState<'create' | 'join' | 'solo'>(initialRoomCode ? 'join' : 'create');
  const [displayName, setDisplayName] = useState('');
  const [roomCode, setRoomCode] = useState(normalizeRoomCode(initialRoomCode));
  const [soloPlayerCount, setSoloPlayerCount] = useState<number>(4);
  const [localError, setLocalError] = useState<string | null>(null);

  const activeError = localError ?? errorMessage;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onDismissError();

    const nameCheck = validateDisplayName(displayName);
    if (!nameCheck.ok) {
      setLocalError(nameCheck.message);
      return;
    }

    if (mode === 'create') {
      await onCreateRoom(nameCheck.value);
      return;
    }

    if (mode === 'solo') {
      await onCreateSoloRoom(nameCheck.value, soloPlayerCount);
      return;
    }

    const normalizedCode = normalizeRoomCode(roomCode);
    if (normalizedCode.length !== ROOM_CODE_LENGTH) {
      setLocalError(`Enter a valid ${ROOM_CODE_LENGTH}-character room code.`);
      return;
    }

    await onJoinRoom(normalizedCode, nameCheck.value);
  };

  return (
    <div className="noir-backdrop relative min-h-screen overflow-hidden px-4 py-8 sm:px-6 lg:px-8">
      {/* Subtle decorative corner glow */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.03),transparent_60%)]" />

      <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl flex-col justify-center">
        {/* Hero Header */}
        <header className="vfx-card-enter mb-10 text-center">
          <div className="relative mx-auto mb-5 flex h-14 w-14 items-center justify-center">
            <span className="vfx-seal-ring absolute inset-0 rounded-full border border-amber-400/40" />
            <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-gradient-to-br from-amber-500/20 via-amber-900/30 to-slate-950 shadow-[0_0_24px_rgba(245,188,92,0.28)]">
              <KeyRound className="h-5 w-5 text-amber-300" />
            </div>
          </div>

          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-950/35 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-amber-300 shadow-[0_0_20px_-6px_rgba(245,188,92,0.4)]">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Interactive Social Deduction
          </div>

          <h1 className="font-display vfx-title-glow bg-gradient-to-b from-stone-50 via-amber-100 to-amber-300/90 bg-clip-text text-4xl font-bold tracking-[0.12em] text-transparent sm:text-5xl md:text-6xl">
            THE LAST ALIBI
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Four to eight suspects gather behind locked doors. Every guest carries a hidden truth,
            but only one alibi will survive midnight.
          </p>
        </header>

        {/* Main Card Grid */}
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Action Dossier Form */}
          <section className="dossier-card rounded-2xl border border-slate-700/60 p-6 sm:p-8 lg:col-span-7">
            {/* Mode Switch */}
            <div
              role="tablist"
              aria-label="Room action"
              className="mb-6 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-[#090b10] p-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'create'}
                onClick={() => {
                  setMode('create');
                  setLocalError(null);
                  onDismissError();
                }}
                disabled={isLoading}
                className={`rounded-lg px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                  mode === 'create'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-600/90 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                Create Room
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'join'}
                onClick={() => {
                  setMode('join');
                  setLocalError(null);
                  onDismissError();
                }}
                disabled={isLoading}
                className={`rounded-lg px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                  mode === 'join'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-600/90 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                Join Room
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'solo'}
                onClick={() => {
                  setMode('solo');
                  setLocalError(null);
                  onDismissError();
                }}
                disabled={isLoading}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
                  mode === 'solo'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-600/90 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>vs Computer</span>
              </button>
            </div>

            {activeError && (
              <div className="mb-5">
                <ToastBanner
                  message={activeError}
                  onDismiss={() => {
                    setLocalError(null);
                    onDismissError();
                  }}
                />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="display-name-input"
                  className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  Suspect Alias (Display Name)
                </label>
                <input
                  id="display-name-input"
                  type="text"
                  maxLength={20}
                  autoComplete="nickname"
                  placeholder="e.g. Detective Vance"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={isLoading}
                  className="w-full rounded-xl border border-slate-700/80 bg-[#0b0e15] px-4 py-3 text-sm text-stone-100 placeholder-slate-500 outline-none transition focus:border-amber-400/70 focus:ring-2 focus:ring-amber-400/20 disabled:opacity-60"
                />
                <p className="mt-1.5 text-xs text-slate-400">
                  2–20 characters. Visible to all suspects in your room.
                </p>
              </div>

              {mode === 'join' && (
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Six-Character Case Code
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder="e.g. K7M4XP"
                    value={roomCode}
                    onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
                    disabled={isLoading}
                    className="font-mono-code w-full rounded-xl border border-slate-700/80 bg-[#0b0e15] px-4 py-3 text-center text-lg font-bold tracking-[0.35em] text-amber-200 uppercase placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-slate-500 outline-none transition focus:border-amber-400/70 focus:ring-2 focus:ring-amber-400/20 disabled:opacity-60"
                  />
                </div>
              )}

              {mode === 'solo' && (
                <div className="space-y-2 rounded-xl border border-amber-500/25 bg-[#0b0e15] p-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="solo-count-select"
                      className="text-xs font-semibold uppercase tracking-wider text-amber-300"
                    >
                      Group Size (1 Human + {soloPlayerCount - 1} Computer Suspects)
                    </label>
                    <span className="text-xs text-slate-400">Only 1 Culprit</span>
                  </div>
                  <select
                    id="solo-count-select"
                    value={soloPlayerCount}
                    onChange={(e) => setSoloPlayerCount(Number(e.target.value))}
                    disabled={isLoading}
                    className="w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2.5 text-sm text-stone-100"
                  >
                    {[4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} Suspects Total (You + {n - 1} Computers)
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Exact same rules: Computer suspects search rooms, forge/challenge evidence,
                    chat, and vote on the sole culprit.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="vfx-shimmer-btn flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 px-5 py-3.5 text-sm font-bold uppercase tracking-wider text-slate-950 shadow-lg shadow-amber-900/35 transition duration-200 hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {mode === 'create'
                      ? 'Opening Case Room...'
                      : mode === 'solo'
                        ? 'Assembling Computer Suspects...'
                        : 'Entering Parlor...'}
                  </>
                ) : (
                  <>
                    <span>
                      {mode === 'create'
                        ? 'Create Mystery Room'
                        : mode === 'solo'
                          ? 'Play Solo vs Computer'
                          : 'Join Mystery Room'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Briefing Sidebar */}
          <aside className="dossier-card rounded-2xl border border-slate-800/80 p-6 sm:p-7 lg:col-span-5">
            <h2 className="font-display text-lg font-semibold tracking-wider text-amber-200">
              Parlor Protocol
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              No account required. Guest sessions stay private to your browser tab.
            </p>

            <ul className="mt-6 space-y-4 text-sm text-slate-300">
              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-medium text-stone-100">Six-Character Room Codes</p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Each lobby receives a unique atomic room code you can copy and share across
                    devices.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-medium text-stone-100">4 to 8 Suspects</p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    The host can begin the investigation as soon as at least 4 suspects mark
                    themselves ready.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-medium text-stone-100">Server-Authoritative Integrity</p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Identities, readiness, and future secret roles are strictly verified on the
                    server—even the host cannot tamper with players.
                  </p>
                </div>
              </li>
            </ul>
          </aside>
        </div>
      </div>
    </div>
  );
}
