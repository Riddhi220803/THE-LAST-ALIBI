import { useState } from 'react';
import { Award, CheckCircle2, FileWarning, Key, Sparkles, Target } from 'lucide-react';
import {
  JOURNALIST_QUESTIONS,
  type GamePhase,
  type JournalistQuestionId,
  type PrivatePlayerState,
  type PublicPlayer,
} from '../shared/types';

interface PrivateDossierPanelProps {
  phase: GamePhase;
  players: PublicPlayer[];
  playerState: PrivatePlayerState;
  busy: boolean;
  onActivateAbility: (payload: {
    targetPlayerId?: string;
    clueId?: string;
    questionId?: JournalistQuestionId;
  }) => Promise<void>;
}

const ABILITY_PHASES = new Set<GamePhase>([
  'R1_INVESTIGATION',
  'R1_DISCUSSION',
  'R2_INVESTIGATION',
  'R2_MANIPULATION_TRADING',
  'R2_DISCUSSION',
]);

export function PrivateDossierPanel({
  phase,
  players,
  playerState,
  busy,
  onActivateAbility,
}: PrivateDossierPanelProps) {
  const otherPlayers = players.filter((p) => p.id !== playerState.playerId);
  const [targetPlayerId, setTargetPlayerId] = useState(otherPlayers[0]?.id ?? '');
  const [selectedClueId, setSelectedClueId] = useState(playerState.privateClues[0]?.id ?? '');
  const [questionId, setQuestionId] = useState<JournalistQuestionId>('TAMPERED_LOCATION');

  const canUseAbility = ABILITY_PHASES.has(phase) && !playerState.abilityUsed && !busy;
  const role = playerState.characterRole;

  const needsPlayer = role === 'THE_HEIR' || role === 'THE_SOCIALITE';
  const needsClue =
    role === 'THE_EXECUTIVE' || role === 'THE_DETECTIVE' || role === 'THE_SOCIALITE';
  const needsQuestion = role === 'THE_JOURNALIST';

  const ownedClues = playerState.privateClues.filter((c) => c.isOwnedByViewer);
  const clueChoices = role === 'THE_SOCIALITE' ? ownedClues : playerState.privateClues;
  const effectiveClueId = clueChoices.some((c) => c.id === selectedClueId)
    ? selectedClueId
    : clueChoices[0]?.id ?? '';
  const effectiveTargetId = otherPlayers.some((p) => p.id === targetPlayerId)
    ? targetPlayerId
    : otherPlayers[0]?.id ?? '';

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Identity, Objective & Preset Alibi */}
      <section className="dossier-card space-y-5 rounded-2xl border border-slate-700/60 p-6 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              Confidential Character Dossier
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold text-stone-100">
              {playerState.characterMeta.name}
            </h2>
            <p className="text-xs text-slate-400">{playerState.characterMeta.title}</p>
          </div>

          <span
            className={`rounded-full border px-3.5 py-1 text-xs font-bold uppercase tracking-wider ${
              playerState.isCulprit
                ? 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
            }`}
          >
            {playerState.isCulprit ? 'Hidden Culprit' : 'Innocent Suspect'}
          </span>
        </div>

        {/* Secret Objective */}
        <div className="rounded-xl border border-amber-500/30 bg-[#0b0e15] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Target className="h-3.5 w-3.5" />
              Secret Objective (+25 pts)
            </span>
            {playerState.objectiveCompleted && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Completed
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-stone-200">{playerState.secretObjectiveText}</p>
        </div>

        {/* Preset Alibi */}
        <div className="rounded-xl border border-slate-800 bg-[#0b0e15] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <FileWarning className="h-3.5 w-3.5 text-amber-400" />
              Your Preset Alibi ({playerState.alibi.truthfulness})
            </span>
            <span className="text-xs text-slate-400">{playerState.alibi.timeWindow}</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-200">
            “{playerState.alibi.statement}”
          </p>
        </div>

        {/* Special Ability Activation */}
        <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Special Ability: {playerState.characterMeta.abilityName}
            </span>
            <span className="text-xs text-slate-400">
              {playerState.abilityUsed ? 'Used' : '1x Per Match'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-300">
            {playerState.characterMeta.abilityDescription}
          </p>

          {!playerState.abilityUsed && (
            <div className="mt-4 space-y-3">
              {needsPlayer && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                    Target Suspect
                  </label>
                  <select
                    value={effectiveTargetId}
                    onChange={(e) => setTargetPlayerId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100"
                  >
                    {otherPlayers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {needsClue && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                    Select Clue
                  </label>
                  {clueChoices.length === 0 ? (
                    <p className="text-xs text-amber-400/80">
                      Discover or receive a clue first to use this ability.
                    </p>
                  ) : (
                    <select
                      value={effectiveClueId}
                      onChange={(e) => setSelectedClueId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100"
                    >
                      {clueChoices.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.verificationStatus})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {needsQuestion && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                    Press Question
                  </label>
                  <select
                    value={questionId}
                    onChange={(e) => setQuestionId(e.target.value as JournalistQuestionId)}
                    className="w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-stone-100"
                  >
                    {JOURNALIST_QUESTIONS.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.prompt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                disabled={!canUseAbility || (needsClue && !effectiveClueId)}
                onClick={() =>
                  onActivateAbility({
                    targetPlayerId: needsPlayer ? effectiveTargetId : undefined,
                    clueId: needsClue ? effectiveClueId : undefined,
                    questionId: needsQuestion ? questionId : undefined,
                  })
                }
                className="vfx-shimmer-btn inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-950 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Key className="h-3.5 w-3.5" />
                <span>Activate {playerState.characterMeta.abilityName}</span>
              </button>
              {!ABILITY_PHASES.has(phase) && (
                <p className="text-[11px] text-slate-400">
                  Abilities unlock during Round 1 & Round 2 active phases.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Private Intel & Score Log */}
      <aside className="dossier-card space-y-5 rounded-2xl border border-slate-700/60 p-6 lg:col-span-5">
        <div>
          <h3 className="font-display text-base font-semibold tracking-wider text-amber-200">
            Private Intelligence Feed
          </h3>
          <p className="text-xs text-slate-400">Only visible to your private session.</p>

          <div className="mt-3 space-y-2.5">
            {playerState.privateIntel.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-800 p-4 text-xs text-slate-500">
                No private intelligence collected yet. Use your character ability during Round 1 or
                Round 2.
              </p>
            ) : (
              playerState.privateIntel.map((item) => (
                <div
                  key={item.id}
                  className="vfx-card-enter rounded-xl border border-amber-500/25 bg-[#0b0e15] p-3.5"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                    {item.source}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-stone-100">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Award className="h-3.5 w-3.5 text-emerald-400" />
              Your Score Ledger
            </h3>
            <span className="text-sm font-bold text-emerald-300">{playerState.score} pts</span>
          </div>

          <div className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto pr-1">
            {playerState.scoreBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">No points recorded yet.</p>
            ) : (
              playerState.scoreBreakdown.map((entry, idx) => (
                <div
                  key={`${entry.at}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0b0e15] px-3 py-1.5 text-xs"
                >
                  <span className="text-slate-300">{entry.reason}</span>
                  <span
                    className={`shrink-0 font-mono-code font-semibold ${
                      entry.points >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {entry.points >= 0 ? `+${entry.points}` : entry.points}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
