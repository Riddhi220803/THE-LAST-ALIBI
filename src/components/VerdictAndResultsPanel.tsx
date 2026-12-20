import { FormEvent, useState } from 'react';
import { Crown, Gavel, Lock, Scale, Trophy, Vote } from 'lucide-react';
import type { PrivatePlayerState, PublicGameView, PublicPlayer } from '../shared/types';

interface VerdictAndResultsPanelProps {
  game: PublicGameView;
  players: PublicPlayer[];
  playerState: PrivatePlayerState;
  busy: boolean;
  onSubmitAccusation: (
    targetPlayerId: string,
    supportingClueId: string | null,
    statement: string
  ) => Promise<void>;
  onSubmitVote: (
    suspectedPlayerId: string,
    supportingClueIds: string[],
    explanation: string
  ) => Promise<void>;
}

export function VerdictAndResultsPanel({
  game,
  players,
  playerState,
  busy,
  onSubmitAccusation,
  onSubmitVote,
}: VerdictAndResultsPanelProps) {
  const otherPlayers = players.filter((p) => p.id !== playerState.playerId);
  const accessibleClues = playerState.privateClues.filter((c) => !c.isConcealed);

  const [accTarget, setAccTarget] = useState(otherPlayers[0]?.id ?? '');
  const [accClue, setAccClue] = useState('');
  const [accStatement, setAccStatement] = useState('');

  const [voteSuspect, setVoteSuspect] = useState(otherPlayers[0]?.id ?? '');
  const [voteClues, setVoteClues] = useState<string[]>([]);
  const [voteExplanation, setVoteExplanation] = useState('');

  const handleAccuse = async (e: FormEvent) => {
    e.preventDefault();
    if (!accTarget || accStatement.trim().length < 5 || busy) return;
    await onSubmitAccusation(accTarget, accClue || null, accStatement.trim());
    setAccStatement('');
  };

  const toggleVoteClue = (clueId: string) => {
    setVoteClues((prev) => {
      if (prev.includes(clueId)) return prev.filter((id) => id !== clueId);
      if (prev.length >= 2) return prev;
      return [...prev, clueId];
    });
  };

  const handleVote = async (e: FormEvent) => {
    e.preventDefault();
    if (!voteSuspect || voteExplanation.trim().length < 5 || busy) return;
    await onSubmitVote(voteSuspect, voteClues, voteExplanation.trim());
  };

  const lockedCount = players.filter((p) => p.hasVoted).length;

  return (
    <div className="space-y-6">
      {/* Round 3: Accusations */}
      <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
            <Gavel className="h-5 w-5 text-amber-400" />
            Formal Accusations ({game.accusations.length})
          </h2>
          <span className="text-xs text-slate-400">
            {game.phase === 'R3_ACCUSATIONS'
              ? 'Accusations open now'
              : 'Published Round 3 accusations'}
          </span>
        </div>

        {game.phase === 'R3_ACCUSATIONS' && (
          <form
            onSubmit={handleAccuse}
            className="mt-4 space-y-3 rounded-xl border border-amber-500/25 bg-[#0b0e15] p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                  Suspected Culprit
                </label>
                <select
                  value={accTarget}
                  onChange={(e) => setAccTarget(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100"
                >
                  {otherPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                  Supporting Clue (Optional)
                </label>
                <select
                  value={accClue}
                  onChange={(e) => setAccClue(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100"
                >
                  <option value="">None cited</option>
                  {accessibleClues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              maxLength={240}
              placeholder="State your accusation case (5–240 characters)..."
              value={accStatement}
              onChange={(e) => setAccStatement(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100 placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={busy || accStatement.trim().length < 5}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-amber-400 disabled:opacity-45"
            >
              Publish Accusation
            </button>
          </form>
        )}

        <div className="mt-4 space-y-2.5">
          {game.accusations.length === 0 ? (
            <p className="text-xs text-slate-500">No formal accusations published.</p>
          ) : (
            game.accusations.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl border border-slate-800 bg-[#0b0e15] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-amber-300">{acc.accuserName}</strong> accused{' '}
                    <strong className="text-rose-300">{acc.targetDisplayName}</strong>
                  </span>
                  {acc.supportingClueTitle && (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                      Clue: {acc.supportingClueTitle}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-slate-300">“{acc.statement}”</p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Round 3: Sealed Voting */}
      {game.phase === 'R3_VOTING' && (
        <section className="dossier-card rounded-2xl border border-amber-500/40 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
              <Vote className="h-5 w-5 text-amber-400" />
              Sealed Final Ballot
            </h2>
            <span className="rounded-full border border-amber-500/35 bg-amber-950/40 px-3 py-1 text-xs font-semibold text-amber-300">
              {lockedCount} / {players.length} Ballots Locked
            </span>
          </div>

          {playerState.ballot ? (
            <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-xs text-emerald-100">
              <p className="flex items-center gap-2 font-semibold text-emerald-300">
                <Lock className="h-4 w-4" />
                Your Final Ballot Is Locked
              </p>
              <p className="mt-2">
                Suspected Culprit:{' '}
                <strong>
                  {players.find((p) => p.id === playerState.ballot?.suspectedPlayerId)
                    ?.displayName ?? 'Unknown'}
                </strong>
              </p>
              <p className="mt-1">Explanation: “{playerState.ballot.explanation}”</p>
              <p className="mt-2 text-emerald-300/80">
                The true culprit and all ballots will be unsealed automatically when the voting
                deadline closes.
              </p>
            </div>
          ) : (
            <form onSubmit={handleVote} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-300">
                  1. Suspected Culprit
                </label>
                <select
                  value={voteSuspect}
                  onChange={(e) => setVoteSuspect(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2.5 text-sm text-stone-100"
                >
                  {otherPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-300">
                  2. Up to 2 Supporting Evidence Items ({voteClues.length}/2 selected)
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {accessibleClues.length === 0 ? (
                    <p className="text-xs text-slate-500">No clues available in your inventory.</p>
                  ) : (
                    accessibleClues.map((clue) => {
                      const checked = voteClues.includes(clue.id);
                      return (
                        <label
                          key={clue.id}
                          className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs transition ${
                            checked
                              ? 'border-amber-400 bg-amber-950/30 text-amber-100'
                              : 'border-slate-800 bg-[#090b10] text-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVoteClue(clue.id)}
                            className="mt-0.5 accent-amber-500"
                          />
                          <span>
                            <strong className="block text-stone-100">{clue.title}</strong>
                            <span className="text-[11px] text-slate-400">
                              {clue.verificationStatus.replace('_', ' ')}
                            </span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-300">
                  3. Short Explanation (5–240 chars)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  placeholder="Summarize why your evidence proves this suspect is the culprit..."
                  value={voteExplanation}
                  onChange={(e) => setVoteExplanation(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#090b10] px-3.5 py-2.5 text-sm text-stone-100 placeholder-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={busy || voteExplanation.trim().length < 5}
                className="vfx-shimmer-btn vfx-amber-pulse rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 px-6 py-3 text-xs font-bold uppercase tracking-wider text-slate-950 disabled:opacity-45"
              >
                Lock Final Ballot
              </button>
            </form>
          )}
        </section>
      )}

      {/* Final Resolution & Winner Scoreboard */}
      {game.resolution && (
        <section className="space-y-6">
          <div className="dossier-card vfx-card-enter relative overflow-hidden rounded-2xl border border-amber-500/55 p-6 shadow-[0_0_55px_-18px_rgba(244,63,94,0.45)] sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300">
                    <Scale className="h-3.5 w-3.5" />
                    {game.resolution.verdictOutcome === 'CULPRIT_CAUGHT'
                      ? 'Collective Verdict: Culprit Identified'
                      : game.resolution.verdictOutcome === 'INNOCENT_ACCUSED'
                        ? 'Collective Verdict: Innocent Accused'
                        : 'Tied Vote — No Collective Verdict'}
                  </span>
                  <span className="vfx-stamp-in rounded-full border border-rose-500/50 bg-rose-950/70 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-rose-200">
                    Sole Culprit Unmasked
                  </span>
                </div>
                <h2 className="font-display vfx-title-glow mt-3 text-2xl font-bold text-stone-100 sm:text-3xl">
                  The Only Culprit Was {game.resolution.culpritDisplayName} (
                  {game.resolution.culpritCharacterName})
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  {game.resolution.stolenArtifact} was taken from{' '}
                  <strong>
                    {game.locations.find((l) => l.id === game.resolution?.crimeScene)?.name ??
                      game.resolution.crimeScene}
                  </strong>{' '}
                  during {game.resolution.crimeWindow}.
                </p>
              </div>

              <div className="vfx-amber-pulse rounded-2xl border border-emerald-400/50 bg-emerald-950/50 px-5 py-4 text-center">
                <Trophy className="mx-auto h-6 w-6 text-amber-300" />
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
                  Match Winner
                </p>
                <p className="font-display mt-0.5 text-lg font-bold text-stone-100">
                  {game.resolution.winnerDisplayNames.join(' & ')}
                </p>
              </div>
            </div>
          </div>

          {/* Scoreboard */}
          <div className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
            <h3 className="font-display text-lg font-semibold tracking-wider text-stone-100">
              Final Server-Authoritative Scoreboard
            </h3>

            <div className="mt-4 space-y-3">
              {game.scores.map((entry, idx) => (
                <div
                  key={entry.playerId}
                  className={`rounded-xl border p-4 ${
                    game.resolution?.winnerPlayerIds.includes(entry.playerId)
                      ? 'border-amber-400/50 bg-amber-950/20'
                      : 'border-slate-800 bg-[#0b0e15]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-code text-xs text-slate-400">#{idx + 1}</span>
                      <span className="font-semibold text-stone-100">{entry.displayName}</span>
                      {entry.characterName && (
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {entry.characterName}
                        </span>
                      )}
                      {entry.isCulprit && (
                        <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                          Culprit
                        </span>
                      )}
                      {game.resolution?.winnerPlayerIds.includes(entry.playerId) && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                          <Crown className="h-3 w-3" />
                          Winner
                        </span>
                      )}
                    </div>
                    <span className="text-lg font-bold text-emerald-300">{entry.score} pts</span>
                  </div>

                  {entry.breakdown && entry.breakdown.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {entry.breakdown.map((b, bIdx) => (
                        <span
                          key={bIdx}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            b.points >= 0
                              ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                              : 'border-rose-500/30 bg-rose-950/30 text-rose-200'
                          }`}
                        >
                          {b.reason}: {b.points >= 0 ? `+${b.points}` : b.points}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Unsealed Ballots */}
          <div className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
            <h3 className="font-display text-lg font-semibold tracking-wider text-stone-100">
              Unsealed Ballots ({game.resolution.ballots.length})
            </h3>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {game.resolution.ballots.map((b) => (
                <div
                  key={b.voterId}
                  className="rounded-xl border border-slate-800 bg-[#0b0e15] p-3.5 text-xs"
                >
                  <p className="text-stone-200">
                    <strong className="text-amber-300">{b.voterName}</strong> voted for{' '}
                    <strong className="text-rose-300">{b.suspectedDisplayName}</strong>
                  </p>
                  <p className="mt-1 text-slate-400">“{b.explanation}”</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
