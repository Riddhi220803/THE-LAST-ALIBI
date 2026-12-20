import { useState } from 'react';
import { Compass, Eye, History, MapPin, Users } from 'lucide-react';
import { playClickSfx } from '../lib/vfx';
import type {
  ClueAuthenticity,
  GamePhase,
  LocationId,
  PrivatePlayerState,
  PublicGameView,
  PublicPlayer,
} from '../shared/types';
import { InteractiveRoomScene } from './InteractiveRoomScene';
import type { SuspicionLevel } from './SuspectGroupBar';

interface MansionInvestigationPanelProps {
  game: PublicGameView;
  players: PublicPlayer[];
  playerState: PrivatePlayerState;
  busy: boolean;
  suspicionMap: Record<string, SuspicionLevel>;
  onMarkSuspect: (playerId: string) => void;
  onInvestigate: (location: LocationId) => Promise<void>;
  onChallengeAlibi: (targetPlayerId: string, supportingClueId: string) => Promise<void>;
  onVerifyClue: (clueId: string, claimed: ClueAuthenticity) => Promise<void>;
}

const INVESTIGATE_PHASES = new Set<GamePhase>(['R1_INVESTIGATION', 'R2_INVESTIGATION']);

export function MansionInvestigationPanel({
  game,
  players,
  playerState,
  busy,
  suspicionMap,
  onMarkSuspect,
  onInvestigate,
  onChallengeAlibi,
  onVerifyClue,
}: MansionInvestigationPanelProps) {
  // Open directly into the full room view so the whole room is immediately visible in the window
  const [activeLocationId, setActiveLocationId] = useState<LocationId | null>('GRAND_HALL');

  const canInvestigatePhase = INVESTIGATE_PHASES.has(game.phase);
  const activeLocation = activeLocationId
    ? game.locations.find((l) => l.id === activeLocationId) ?? null
    : null;

  return (
    <div className="space-y-6">
      {activeLocation ? (
        <InteractiveRoomScene
          key={activeLocation.id}
          game={game}
          players={players}
          viewerId={playerState.playerId}
          location={activeLocation}
          remainingClues={game.locationClueCounts[activeLocation.id] ?? 0}
          investigationsRemaining={playerState.investigationsRemaining}
          alibiChallengesRemaining={playerState.alibiChallengesRemaining}
          verificationsRemaining={playerState.verificationsRemaining}
          canInvestigatePhase={canInvestigatePhase}
          busy={busy}
          discoveredHere={playerState.privateClues.filter(
            (c) => c.location === activeLocation.id
          )}
          suspicionMap={suspicionMap}
          onSelectLocation={(locId) => setActiveLocationId(locId)}
          onBack={() => setActiveLocationId(null)}
          onInvestigate={onInvestigate}
          onMarkSuspect={onMarkSuspect}
          onChallengeAlibi={onChallengeAlibi}
          onVerifyClue={onVerifyClue}
        />
      ) : (
        <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
                <Compass className="h-5 w-5 text-amber-400" />
                Mansion Estate Blueprint (6 Wings)
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Select any room to view the full room in the window, inspect suspicious items on
                tables, and search whose they are.
              </p>
            </div>
            <span className="rounded-xl border border-amber-500/35 bg-[#090b10] px-3.5 py-1.5 text-xs font-semibold text-amber-300">
              Pickups Left: {playerState.investigationsRemaining}
            </span>
          </div>

          <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {game.locations.map((loc) => {
              const remainingClues = game.locationClueCounts[loc.id] ?? 0;
              const visitors = Array.from(
                new Set(
                  game.investigationHistory
                    .filter((h) => h.location === loc.id)
                    .map((h) => h.displayName)
                )
              );

              return (
                <div
                  key={loc.id}
                  className="group flex flex-col justify-between rounded-xl border border-slate-700/70 bg-[#0b0e15] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400/60 hover:shadow-[0_12px_30px_-14px_rgba(245,188,92,0.35)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400/90">
                        {loc.wing}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          remainingClues > 0
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {remainingClues} items hidden
                      </span>
                    </div>
                    <h3 className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-stone-100">
                      <MapPin className="h-4 w-4 text-amber-400" />
                      {loc.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {loc.description}
                    </p>

                    {visitors.length > 0 && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Users className="h-3 w-3 shrink-0 text-sky-400" />
                        <span className="truncate">Visited by {visitors.join(', ')}</span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playClickSfx();
                      setActiveLocationId(loc.id);
                    }}
                    className="vfx-shimmer-btn mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-200 transition group-hover:bg-amber-500 group-hover:text-slate-950"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Open Full Room</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Public Movement Timeline */}
      <section className="dossier-card rounded-2xl border border-slate-700/60 p-5 sm:p-6">
        <h2 className="font-display inline-flex items-center gap-2 text-lg font-semibold tracking-wider text-stone-100">
          <History className="h-5 w-5 text-amber-400" />
          Group Movement Log ({game.investigationHistory.length})
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Track which group members searched each wing and compare with their alibi claims.
        </p>

        <div className="mt-4 grid max-h-52 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {game.investigationHistory.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-4 text-xs text-slate-500 sm:col-span-2">
              No rooms have been searched yet.
            </p>
          ) : (
            game.investigationHistory.map((item, idx) => {
              const locName =
                game.locations.find((l) => l.id === item.location)?.name ?? item.location;
              return (
                <div
                  key={`${item.at}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0e15] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-stone-100">{item.displayName}</span>
                    <span className="text-slate-400"> searched </span>
                    <span className="font-medium text-amber-300">{locName}</span>
                  </div>
                  <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                    R{item.round}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
