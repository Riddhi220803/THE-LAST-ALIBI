import { useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  FileEdit,
  FolderLock,
  ShieldAlert,
} from 'lucide-react';
import type {
  ClueAuthenticity,
  GamePhase,
  PrivatePlayerState,
  PublicGameView,
  PublicPlayer,
} from '../shared/types';

interface EvidenceInventoryPanelProps {
  game: PublicGameView;
  players: PublicPlayer[];
  playerState: PrivatePlayerState;
  busy: boolean;
  onForgeClue: (clueId: string, alternativeIndex: number) => Promise<void>;
  onVerifyClue: (clueId: string, claimedAuthenticity: ClueAuthenticity) => Promise<void>;
  onTransferClue: (clueId: string, recipientPlayerId: string) => Promise<void>;
}

const VERIFY_PHASES = new Set<GamePhase>([
  'R1_INVESTIGATION',
  'R1_DISCUSSION',
  'R2_INVESTIGATION',
  'R2_MANIPULATION_TRADING',
  'R2_DISCUSSION',
  'R3_ACCUSATIONS',
]);
const TRANSFER_PHASES = new Set<GamePhase>([
  'R1_DISCUSSION',
  'R2_MANIPULATION_TRADING',
  'R2_DISCUSSION',
]);

export function EvidenceInventoryPanel({
  game,
  players,
  playerState,
  busy,
  onForgeClue,
  onVerifyClue,
  onTransferClue,
}: EvidenceInventoryPanelProps) {
  const otherPlayers = players.filter((p) => p.id !== playerState.playerId);
  const [forgeChoiceByClue, setForgeChoiceByClue] = useState<Record<string, number>>({});
  const [transferTargetByClue, setTransferTargetByClue] = useState<Record<string, string>>({});
  const [scanningClueId, setScanningClueId] = useState<string | null>(null);

  const handleVerifyWithScan = async (clueId: string, claimed: ClueAuthenticity) => {
    setScanningClueId(clueId);
    try {
      await onVerifyClue(clueId, claimed);
    } finally {
      window.setTimeout(() => {
        setScanningClueId((cur) => (cur === clueId ? null : cur));
      }, 950);
    }
  };

  const canForgePhase = game.phase === 'R2_MANIPULATION_TRADING' && playerState.forgeryTokens > 0;
  const canVerifyPhase =
    VERIFY_PHASES.has(game.phase) && playerState.verificationsRemaining > 0;
  const canTransferPhase = TRANSFER_PHASES.has(game.phase);

  return (
    <div className="space-y-6">
      {/* Private Inventory */}
      <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
              <FolderLock className="h-5 w-5 text-amber-400" />
              Your Private Evidence Inventory ({playerState.privateClues.length})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Owned clues can be transferred directly (sender loses ownership) or forged during
              Round 2 Manipulation & Trading.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {playerState.privateClues.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-4 text-xs text-slate-500 md:col-span-2">
              Your evidence vault is empty. Investigate mansion wings or receive transferred clues.
            </p>
          ) : (
            playerState.privateClues.map((clue) => {
              const locName =
                game.locations.find((l) => l.id === clue.location)?.name ?? clue.location;
              const selectedAlt = forgeChoiceByClue[clue.id] ?? 0;
              const selectedRecipient =
                transferTargetByClue[clue.id] ?? otherPlayers[0]?.id ?? '';

              return (
                <div
                  key={clue.id}
                  className="vfx-card-enter relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-700/70 bg-[#0b0e15] p-4"
                >
                  {scanningClueId === clue.id && <div aria-hidden="true" className="vfx-uv-scan-line" />}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                        {locName}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {clue.isConcealed && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                            <EyeOff className="h-3 w-3" />
                            Concealed
                          </span>
                        )}
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            clue.isOwnedByViewer
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {clue.isOwnedByViewer ? 'Owned' : 'Shared / Public'}
                        </span>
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
                    </div>

                    <h3 className="text-sm font-semibold text-stone-100">{clue.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-300">{clue.currentText}</p>

                    {clue.originalText && clue.originalText !== clue.currentText && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 p-2.5 text-[11px] text-rose-200">
                        <span className="font-semibold uppercase">Preserved Original: </span>
                        {clue.originalText}
                      </div>
                    )}

                    {/* Audit History */}
                    {clue.history.length > 0 && (
                      <div className="space-y-1 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
                        {clue.history.map((h, i) => (
                          <div key={`${h.at}-${i}`}>
                            • <span className="text-slate-300">{h.note}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Clue Actions */}
                  <div className="mt-4 space-y-2.5 border-t border-slate-800/80 pt-3">
                    {canVerifyPhase &&
                      clue.verificationStatus === 'UNVERIFIED' &&
                      !clue.isConcealed &&
                      clue.manipulatedByPlayerId !== playerState.playerId && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerifyWithScan(clue.id, 'GENUINE')}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-45"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Verify Genuine (+5)
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerifyWithScan(clue.id, 'MANIPULATED')}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500 hover:text-slate-950 disabled:opacity-45"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Flag Forged (+15)
                          </button>
                        </div>
                      )}

                    {canForgePhase &&
                      clue.isOwnedByViewer &&
                      clue.manipulable &&
                      clue.authenticity === 'GENUINE' &&
                      clue.verificationStatus === 'UNVERIFIED' &&
                      !clue.isConcealed &&
                      clue.approvedAlternatives.length > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-rose-500/25 bg-rose-950/15 p-2.5">
                          <p className="flex items-center gap-1 text-[11px] font-semibold text-rose-300">
                            <FileEdit className="h-3 w-3" />
                            Forge Evidence (1 Token)
                          </p>
                          <select
                            value={selectedAlt}
                            onChange={(e) =>
                              setForgeChoiceByClue((prev) => ({
                                ...prev,
                                [clue.id]: Number(e.target.value),
                              }))
                            }
                            className="w-full rounded border border-slate-700 bg-[#090b10] px-2 py-1 text-[11px] text-stone-200"
                          >
                            {clue.approvedAlternatives.map((alt, idx) => (
                              <option key={idx} value={idx}>
                                Alt #{idx + 1}: {alt}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onForgeClue(clue.id, selectedAlt)}
                            className="w-full rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-rose-500 disabled:opacity-45"
                          >
                            Apply Forgery
                          </button>
                        </div>
                      )}

                    {canTransferPhase &&
                      clue.isOwnedByViewer &&
                      !clue.isConcealed &&
                      otherPlayers.length > 0 && (
                        <div className="flex items-center gap-2">
                          <select
                            value={selectedRecipient}
                            onChange={(e) =>
                              setTransferTargetByClue((prev) => ({
                                ...prev,
                                [clue.id]: e.target.value,
                              }))
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#090b10] px-2.5 py-1.5 text-[11px] text-stone-200"
                          >
                            {otherPlayers.map((p) => (
                              <option key={p.id} value={p.id}>
                                Transfer to {p.displayName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busy || !selectedRecipient}
                            onClick={() => onTransferClue(clue.id, selectedRecipient)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-45"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            Send
                          </button>
                        </div>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Public Verified / Cited Evidence Board */}
      <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
        <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
          <FileCheck2 className="h-5 w-5 text-emerald-400" />
          Public Parlor Evidence Board ({game.publicClues.length})
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Clues appear here publicly once verified or formally cited in Round 3 accusations.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {game.publicClues.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-4 text-xs text-slate-500 md:col-span-2">
              No clues have been verified or made public yet.
            </p>
          ) : (
            game.publicClues.map((clue) => (
              <div
                key={clue.id}
                className="rounded-xl border border-slate-800 bg-[#0b0e15] p-4 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-stone-100">{clue.title}</span>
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
                <p className="mt-2 leading-relaxed text-slate-300">{clue.currentText}</p>
                {clue.ownerDisplayName && (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Current Holder: {clue.ownerDisplayName}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
