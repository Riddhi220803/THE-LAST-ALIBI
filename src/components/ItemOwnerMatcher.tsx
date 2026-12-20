import { Crosshair, FileSearch, ShieldAlert, CheckCircle2, UserCheck } from 'lucide-react';
import type {
  ClueAuthenticity,
  GamePhase,
  PrivateClueView,
  PublicGameView,
  PublicPlayer,
} from '../shared/types';
import type { SuspicionLevel } from './SuspectGroupBar';

interface ItemOwnerMatcherProps {
  clue: PrivateClueView;
  game: PublicGameView;
  players: PublicPlayer[];
  viewerId: string;
  alibiChallengesRemaining: number;
  verificationsRemaining: number;
  busy: boolean;
  suspicionMap: Record<string, SuspicionLevel>;
  onMarkSuspect: (playerId: string) => void;
  onChallengeAlibi: (targetPlayerId: string, clueId: string) => Promise<void>;
  onVerifyClue: (clueId: string, claimed: ClueAuthenticity) => Promise<void>;
}

const VERIFY_PHASES = new Set<GamePhase>([
  'R1_INVESTIGATION',
  'R1_DISCUSSION',
  'R2_INVESTIGATION',
  'R2_MANIPULATION_TRADING',
  'R2_DISCUSSION',
  'R3_ACCUSATIONS',
]);

export function ItemOwnerMatcher({
  clue,
  game,
  players,
  viewerId,
  alibiChallengesRemaining,
  verificationsRemaining,
  busy,
  suspicionMap,
  onMarkSuspect,
  onChallengeAlibi,
  onVerifyClue,
}: ItemOwnerMatcherProps) {
  const otherPlayers = players.filter((p) => p.id !== viewerId);
  const textLower = clue.currentText.toLowerCase();
  const clueLocName =
    game.locations.find((l) => l.id === clue.location)?.name ?? clue.location;

  const canVerify =
    VERIFY_PHASES.has(game.phase) &&
    verificationsRemaining > 0 &&
    clue.verificationStatus === 'UNVERIFIED' &&
    !clue.isConcealed &&
    clue.manipulatedByPlayerId !== viewerId;

  const canChallenge =
    VERIFY_PHASES.has(game.phase) && alibiChallengesRemaining > 0 && !clue.isConcealed;

  // Cross-reference picked-up item against every group member
  const candidateMatches = otherPlayers.map((p) => {
    const alibi = game.alibis.find((a) => a.playerId === p.id);
    const mentionsName = textLower.includes(p.displayName.toLowerCase());
    const visitedSameWing = game.investigationHistory.some(
      (h) => h.playerId === p.id && h.location === clue.location
    );
    const alibiLocName = alibi
      ? game.locations.find((l) => l.id === alibi.locationClaim)?.name ?? ''
      : '';
    const mentionsAlibiWing = alibiLocName
      ? textLower.includes(alibiLocName.toLowerCase())
      : false;
    const alreadyChallenged = alibi?.challengedByPlayerIds.includes(viewerId) ?? false;

    const scoreMatch =
      (mentionsName ? 3 : 0) + (mentionsAlibiWing ? 2 : 0) + (visitedSameWing ? 1 : 0);

    return {
      player: p,
      alibi,
      mentionsName,
      visitedSameWing,
      mentionsAlibiWing,
      alreadyChallenged,
      scoreMatch,
    };
  });

  candidateMatches.sort((a, b) => b.scoreMatch - a.scoreMatch);

  return (
    <div className="vfx-card-enter space-y-3 rounded-xl border border-amber-500/40 bg-[#0b0e15] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
            <FileSearch className="h-3.5 w-3.5" />
            Picked-Up Item Analysis • {clueLocName}
          </p>
          <h4 className="mt-0.5 text-sm font-bold text-stone-100">{clue.title}</h4>
        </div>
        <span
          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
            clue.verificationStatus === 'VERIFIED_GENUINE'
              ? 'bg-emerald-500/20 text-emerald-300'
              : clue.verificationStatus === 'VERIFIED_MANIPULATED'
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-slate-800 text-slate-300'
          }`}
        >
          {clue.verificationStatus.replace('_', ' ')}
        </span>
      </div>

      <p className="rounded-lg border border-slate-800 bg-black/40 p-3 text-xs leading-relaxed text-stone-200">
        {clue.currentText}
      </p>

      {canVerify && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onVerifyClue(clue.id, 'GENUINE')}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-45"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Verify Genuine (+5)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onVerifyClue(clue.id, 'MANIPULATED')}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500 hover:text-slate-950 disabled:opacity-45"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Flag Forged (+15)
          </button>
        </div>
      )}

      {/* Search Whose It Is — Suspect Cross-Reference */}
      <div className="space-y-2 border-t border-slate-800/80 pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          Search Whose Item / Match Against Group
        </p>

        <div className="space-y-2">
          {candidateMatches.map((m) => {
            const isPrime = suspicionMap[m.player.id] === 'PRIME_SUSPECT';
            return (
              <div
                key={m.player.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  m.scoreMatch > 0
                    ? 'border-amber-500/40 bg-amber-950/20'
                    : 'border-slate-800 bg-[#090b10]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-stone-100">{m.player.displayName}</span>
                    {m.mentionsName && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                        Named in clue
                      </span>
                    )}
                    {m.mentionsAlibiWing && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        Alibi wing match
                      </span>
                    )}
                    {m.visitedSameWing && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                        Visited {clueLocName}
                      </span>
                    )}
                    {m.scoreMatch === 0 && (
                      <span className="text-[10px] text-slate-500">No direct link found</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onMarkSuspect(m.player.id)}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition ${
                      isPrime
                        ? 'bg-rose-500 text-white'
                        : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400 hover:text-rose-200'
                    }`}
                  >
                    {isPrime ? (
                      <>
                        <UserCheck className="h-3 w-3" />
                        Suspected
                      </>
                    ) : (
                      <>
                        <Crosshair className="h-3 w-3" />
                        Suspect
                      </>
                    )}
                  </button>

                  {canChallenge && !m.alreadyChallenged && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onChallengeAlibi(m.player.id, clue.id)}
                      className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500 hover:text-slate-950 disabled:opacity-45"
                    >
                      Challenge Alibi
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
