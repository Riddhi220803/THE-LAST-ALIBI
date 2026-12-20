import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Compass,
  Crosshair,
  FolderLock,
  Gavel,
  MessageSquare,
  X,
} from 'lucide-react';
import { playClickSfx } from '../lib/vfx';
import type {
  ClueAuthenticity,
  JournalistQuestionId,
  LocationId,
  PrivatePlayerState,
  PublicRoomState,
} from '../shared/types';
import { ChatPanel } from './ChatPanel';
import type { SyncHealth } from './ConnectionBadge';
import { EvidenceInventoryPanel } from './EvidenceInventoryPanel';
import { MansionInvestigationPanel } from './MansionInvestigationPanel';
import { PhaseHeader } from './PhaseHeader';
import { PrivateDossierPanel } from './PrivateDossierPanel';
import { SuspectGroupBar, type SuspicionLevel } from './SuspectGroupBar';
import { ToastBanner } from './ToastBanner';
import { VerdictAndResultsPanel } from './VerdictAndResultsPanel';

type GameTab = 'mansion' | 'vault' | 'verdict';

interface GameViewProps {
  room: PublicRoomState;
  playerState: PrivatePlayerState;
  syncHealth: SyncHealth;
  lastSyncedAt: number | null;
  busy: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onExitSession: () => void;
  onSoloAdvance?: () => Promise<void>;
  onInvestigate: (location: LocationId) => Promise<void>;
  onActivateAbility: (payload: {
    targetPlayerId?: string;
    clueId?: string;
    questionId?: JournalistQuestionId;
  }) => Promise<void>;
  onForgeClue: (clueId: string, alternativeIndex: number) => Promise<void>;
  onVerifyClue: (clueId: string, claimedAuthenticity: ClueAuthenticity) => Promise<void>;
  onChallengeAlibi: (targetPlayerId: string, supportingClueId: string) => Promise<void>;
  onTransferClue: (clueId: string, recipientPlayerId: string) => Promise<void>;
  onSendMessage: (text: string, recipientPlayerId: string | null) => Promise<void>;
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

export function GameView({
  room,
  playerState,
  syncHealth,
  lastSyncedAt,
  busy,
  errorMessage,
  onDismissError,
  onExitSession,
  onSoloAdvance,
  onInvestigate,
  onActivateAbility,
  onForgeClue,
  onVerifyClue,
  onChallengeAlibi,
  onTransferClue,
  onSendMessage,
  onSubmitAccusation,
  onSubmitVote,
}: GameViewProps) {
  const game = room.game;
  const [activeTab, setActiveTab] = useState<GameTab>('mansion');
  const [suspicionMap, setSuspicionMap] = useState<Record<string, SuspicionLevel>>({});
  const [selectedSuspectId, setSelectedSuspectId] = useState<string | null>(null);
  const [challengeClueId, setChallengeClueId] = useState<string>('');

  // Auto-focus relevant view on key phase shifts
  useEffect(() => {
    if (!game) return;
    if (game.phase === 'PRIVATE_REVEAL') {
      setActiveTab('vault');
    } else if (game.phase === 'R1_INVESTIGATION' || game.phase === 'R2_INVESTIGATION') {
      setActiveTab('mansion');
    } else if (game.phase === 'R2_MANIPULATION_TRADING') {
      setActiveTab('vault');
    } else if (
      game.phase === 'R3_ACCUSATIONS' ||
      game.phase === 'R3_VOTING' ||
      game.phase === 'R3_RESULTS' ||
      game.phase === 'RESULTS' ||
      game.phase === 'COMPLETED'
    ) {
      setActiveTab('verdict');
    }
  }, [game?.phase]);

  if (!game) return null;

  const cycleSuspicion = (playerId: string) => {
    playClickSfx();
    const order: SuspicionLevel[] = ['UNMARKED', 'WATCHING', 'PRIME_SUSPECT', 'CLEARED'];
    setSuspicionMap((prev) => {
      const current = prev[playerId] ?? 'UNMARKED';
      const next = order[(order.indexOf(current) + 1) % order.length];
      return { ...prev, [playerId]: next };
    });
  };

  const markPrimeSuspect = (playerId: string) => {
    playClickSfx();
    setSuspicionMap((prev) => ({
      ...prev,
      [playerId]: prev[playerId] === 'PRIME_SUSPECT' ? 'UNMARKED' : 'PRIME_SUSPECT',
    }));
  };

  const selectedSuspect = selectedSuspectId
    ? room.players.find((p) => p.id === selectedSuspectId) ?? null
    : null;
  const selectedAlibi = selectedSuspect
    ? game.alibis.find((a) => a.playerId === selectedSuspect.id) ?? null
    : null;
  const accessibleClues = playerState.privateClues.filter((c) => !c.isConcealed);
  const effectiveChallengeClueId = accessibleClues.some((c) => c.id === challengeClueId)
    ? challengeClueId
    : accessibleClues[0]?.id ?? '';

  const tabs: Array<{ id: GameTab; label: string; icon: typeof Compass }> = [
    { id: 'mansion', label: 'Mansion Room Search', icon: Compass },
    {
      id: 'vault',
      label: `My Role & Bagged Items (${playerState.privateClues.length})`,
      icon: FolderLock,
    },
    {
      id: 'verdict',
      label: `Chat & Verdict (${game.publicMessages.length + playerState.privateMessages.length})`,
      icon: Gavel,
    },
  ];

  return (
    <div className="noir-backdrop min-h-screen px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <PhaseHeader
          roomCode={room.code}
          isSoloMatch={room.isSoloMatch}
          game={game}
          playerState={playerState}
          syncHealth={syncHealth}
          lastSyncedAt={lastSyncedAt}
          busy={busy}
          onSoloAdvance={onSoloAdvance}
          onExitSession={onExitSession}
        />

        {/* Always-Visible Suspect Group Bar (All Members Together • Only 1 Culprit) */}
        <SuspectGroupBar
          players={room.players}
          viewerId={playerState.playerId}
          game={game}
          suspicionMap={suspicionMap}
          selectedSuspectId={selectedSuspectId}
          onSelectSuspect={setSelectedSuspectId}
          onCycleSuspicion={cycleSuspicion}
        />

        {/* Selected Suspect Quick Alibi & Challenge Inspector */}
        {selectedSuspect && selectedAlibi && (
          <section className="dossier-card vfx-card-enter rounded-2xl border border-amber-400/50 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Group Member Inspector
                  </span>
                  <span className="text-sm font-bold text-stone-100">
                    {selectedSuspect.displayName}
                  </span>
                  {selectedAlibi.confirmedFalse && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                      <AlertCircle className="h-3 w-3" />
                      Confirmed False Alibi
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                  Alibi ({selectedAlibi.timeWindow}): “{selectedAlibi.statement}”
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSuspectId(null)}
                aria-label="Close suspect inspector"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedSuspect.id !== playerState.playerId &&
              !selectedAlibi.challengedByPlayerIds.includes(playerState.playerId) &&
              playerState.alibiChallengesRemaining > 0 &&
              !game.resolution && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                  <select
                    value={effectiveChallengeClueId}
                    onChange={(e) => setChallengeClueId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#090b10] px-2.5 py-1.5 text-xs text-stone-100"
                  >
                    {accessibleClues.length === 0 ? (
                      <option value="">Pick up a clue from a room first to challenge</option>
                    ) : (
                      accessibleClues.map((c) => (
                        <option key={c.id} value={c.id}>
                          Cite: {c.title}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !effectiveChallengeClueId}
                    onClick={() => onChallengeAlibi(selectedSuspect.id, effectiveChallengeClueId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500 hover:text-slate-950 disabled:opacity-45"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Challenge Alibi (+10 / -5)
                  </button>
                </div>
              )}
          </section>
        )}

        {errorMessage && <ToastBanner message={errorMessage} onDismiss={onDismissError} />}

        {/* Simplified 3-Tab Navigation */}
        <nav
          aria-label="Game sections"
          className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-800 bg-[#0d1018]/90 p-1.5"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playClickSfx();
                  setActiveTab(tab.id);
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Tab 1: Full-Window Room Search + Item Owner Tracing */}
        {activeTab === 'mansion' && (
          <MansionInvestigationPanel
            game={game}
            players={room.players}
            playerState={playerState}
            busy={busy}
            suspicionMap={suspicionMap}
            onMarkSuspect={markPrimeSuspect}
            onInvestigate={onInvestigate}
            onChallengeAlibi={onChallengeAlibi}
            onVerifyClue={onVerifyClue}
          />
        )}

        {/* Tab 2: Private Role/Ability + Evidence Vault */}
        {activeTab === 'vault' && (
          <div className="space-y-6">
            <PrivateDossierPanel
              phase={game.phase}
              players={room.players}
              playerState={playerState}
              busy={busy}
              onActivateAbility={onActivateAbility}
            />
            <EvidenceInventoryPanel
              game={game}
              players={room.players}
              playerState={playerState}
              busy={busy}
              onForgeClue={onForgeClue}
              onVerifyClue={onVerifyClue}
              onTransferClue={onTransferClue}
            />
          </div>
        )}

        {/* Tab 3: Group Chat, Whispers & Final Verdict */}
        {activeTab === 'verdict' && (
          <div className="space-y-6">
            <VerdictAndResultsPanel
              game={game}
              players={room.players}
              playerState={playerState}
              busy={busy}
              onSubmitAccusation={onSubmitAccusation}
              onSubmitVote={onSubmitVote}
            />
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
                <span>Group Discussion & Private Whispers</span>
              </div>
              <ChatPanel
                viewerId={playerState.playerId}
                players={room.players}
                publicMessages={game.publicMessages}
                privateMessages={playerState.privateMessages}
                busy={busy}
                onSendMessage={onSendMessage}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
