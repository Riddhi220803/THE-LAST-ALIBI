import { randomBytes } from 'node:crypto';
import {
  CHARACTER_CATALOG,
  MANSION_LOCATIONS,
  ORDERED_GAME_PHASES,
  PHASE_DURATION_MS,
  PHASE_LABELS,
  SCORING_RULES,
  type ErrorCode,
  type GamePhase,
  type JournalistQuestionId,
  type LocationId,
  type PrivateClueView,
  type PrivatePlayerState,
  type PublicBallotReveal,
  type PublicClueSummary,
  type PublicGameView,
  type PublicScoreEntry,
} from '../../src/shared/types';
import type { StoredGameState, StoredPlayer, StoredRoom } from './blobs';
import { runBotTurnsOnPhaseEntry } from './botEngine';
import type { StoredClue, StoredPlayerGameProfile } from './mysteryGenerator';

export type PhaseDurationMap = Record<Exclude<GamePhase, 'COMPLETED'>, number>;

export class GameRuleError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'GameRuleError';
    this.status = status;
    this.code = code;
  }
}

export function addScore(
  profile: StoredPlayerGameProfile,
  points: number,
  reason: string,
  atIso: string
): void {
  profile.score += points;
  profile.scoreBreakdown.push({ reason, points, at: atIso });
}

export function isClueConcealed(clue: StoredClue, currentPhase: GamePhase): boolean {
  if (!clue.concealedUntilPhase) return false;
  const currentIdx = ORDERED_GAME_PHASES.indexOf(currentPhase);
  const untilIdx = ORDERED_GAME_PHASES.indexOf(clue.concealedUntilPhase as GamePhase);
  if (untilIdx === -1) return false;
  return currentIdx <= untilIdx;
}

export function canPlayerAccessClue(
  clue: StoredClue,
  playerId: string,
  game: StoredGameState
): boolean {
  if (isClueConcealed(clue, game.phase)) {
    return clue.ownerPlayerId === playerId;
  }
  if (clue.ownerPlayerId === playerId) return true;
  if (clue.sharedWithPlayerIds.includes(playerId)) return true;
  if (clue.verificationStatus !== 'UNVERIFIED') return true;
  if (game.accusations.some((acc) => acc.supportingClueId === clue.id)) return true;
  return false;
}

function nextPhaseOf(phase: GamePhase): GamePhase {
  const idx = ORDERED_GAME_PHASES.indexOf(phase);
  if (idx === -1 || idx >= ORDERED_GAME_PHASES.length - 1) return 'COMPLETED';
  return ORDERED_GAME_PHASES[idx + 1];
}

function getLocationName(loc: LocationId): string {
  return MANSION_LOCATIONS.find((l) => l.id === loc)?.name ?? loc;
}

function evaluateObjective(
  playerId: string,
  profile: StoredPlayerGameProfile,
  game: StoredGameState
): boolean {
  const ownedGenuineCount = game.clues.filter(
    (c) => c.ownerPlayerId === playerId && c.authenticity === 'GENUINE'
  ).length;
  const discoveredGenuineCount = game.clues.filter(
    (c) => c.discoveredByPlayerId === playerId && c.authenticity === 'GENUINE'
  ).length;

  switch (profile.objectiveType) {
    case 'CULPRIT_MISDIRECTION': {
      const usedForgery = profile.forgeryTokens === 0;
      const anyInnocentVoted = Object.entries(game.ballotsByPlayerId).some(
        ([voterId, ballot]) =>
          voterId !== playerId && ballot.suspectedPlayerId !== game.culpritPlayerId
      );
      return usedForgery && anyInnocentVoted;
    }
    case 'DISCOVER_TWO_GENUINE':
      return discoveredGenuineCount >= 2;
    case 'VERIFY_ONE_CLUE':
      return profile.hasVerifiedCorrectly;
    case 'CHALLENGE_FALSE_ALIBI':
      return profile.hasChallengedFalseAlibi;
    case 'SHARE_OR_TRANSFER_CLUE':
      return profile.hasSharedOrTransferred;
    case 'ACCUSE_TRUE_CULPRIT': {
      const ballot = game.ballotsByPlayerId[playerId];
      if (!ballot || ballot.suspectedPlayerId !== game.culpritPlayerId) return false;
      return ballot.supportingClueIds.some((cid) => {
        const clue = game.clues.find((c) => c.id === cid);
        return clue?.authenticity === 'GENUINE';
      });
    }
    case 'INVESTIGATE_KEY_WINGS':
      return new Set(profile.locationsInvestigated).size >= 3;
    case 'HOLD_TWO_GENUINE_AT_END':
      return ownedGenuineCount >= 2;
    default:
      return false;
  }
}

export function resolveMatch(room: StoredRoom, nowIso: string): StoredRoom {
  const game = room.game;
  if (!game || game.resolution) return room;

  const nextProfiles: Record<string, StoredPlayerGameProfile> = {};
  for (const [pid, prof] of Object.entries(game.profilesByPlayerId)) {
    nextProfiles[pid] = {
      ...prof,
      scoreBreakdown: [...prof.scoreBreakdown],
    };
  }

  // 1. Vote tally
  const voteCounts: Record<string, number> = {};
  for (const p of room.players) {
    voteCounts[p.id] = 0;
  }
  for (const ballot of Object.values(game.ballotsByPlayerId)) {
    if (ballot.suspectedPlayerId in voteCounts) {
      voteCounts[ballot.suspectedPlayerId] += 1;
    }
  }

  let maxVotes = 0;
  for (const count of Object.values(voteCounts)) {
    if (count > maxVotes) maxVotes = count;
  }

  const topSuspects =
    maxVotes > 0
      ? Object.entries(voteCounts)
          .filter(([, count]) => count === maxVotes)
          .map(([pid]) => pid)
      : [];

  const collectiveAccusedPlayerId = topSuspects.length === 1 ? topSuspects[0] : null;
  const culpritPlayer = room.players.find((p) => p.id === game.culpritPlayerId)!;
  const collectivePlayer = collectiveAccusedPlayerId
    ? room.players.find((p) => p.id === collectiveAccusedPlayerId) ?? null
    : null;

  let verdictOutcome: 'CULPRIT_CAUGHT' | 'INNOCENT_ACCUSED' | 'NO_CONSENSUS_TIED';
  if (collectiveAccusedPlayerId === null) {
    verdictOutcome = 'NO_CONSENSUS_TIED';
  } else if (collectiveAccusedPlayerId === game.culpritPlayerId) {
    verdictOutcome = 'CULPRIT_CAUGHT';
  } else {
    verdictOutcome = 'INNOCENT_ACCUSED';
  }

  // 2. Final accusations & supporting clues scoring
  const supportedAccusedSet = new Set<string>();
  for (const acc of game.accusations) {
    if (acc.supportingClueId) {
      supportedAccusedSet.add(acc.targetPlayerId);
    }
  }
  for (const ballot of Object.values(game.ballotsByPlayerId)) {
    if (ballot.supportingClueIds.length > 0) {
      supportedAccusedSet.add(ballot.suspectedPlayerId);
    }
  }

  for (const [voterId, ballot] of Object.entries(game.ballotsByPlayerId)) {
    const voterProfile = nextProfiles[voterId];
    if (!voterProfile) continue;

    if (ballot.suspectedPlayerId === game.culpritPlayerId) {
      addScore(
        voterProfile,
        SCORING_RULES.FINAL_ACCUSATION_CORRECT,
        'Correct final accusation',
        nowIso
      );
      for (const cid of ballot.supportingClueIds) {
        const clue = game.clues.find((c) => c.id === cid);
        if (clue && clue.authenticity === 'GENUINE') {
          addScore(
            voterProfile,
            SCORING_RULES.CORRECT_SUPPORTING_CLUE,
            `Correct supporting clue (${clue.title})`,
            nowIso
          );
        }
      }
    } else if (!voterProfile.isCulprit) {
      addScore(
        voterProfile,
        SCORING_RULES.FINAL_ACCUSATION_INCORRECT,
        'Incorrect final accusation',
        nowIso
      );
    }
  }

  // 3. Defend against supported accusation (+15 for innocent suspects targeted with evidence who avoided collective verdict)
  for (const accusedId of supportedAccusedSet) {
    const prof = nextProfiles[accusedId];
    if (prof && !prof.isCulprit && collectiveAccusedPlayerId !== accusedId) {
      addScore(
        prof,
        SCORING_RULES.DEFEND_SUPPORTED_ACCUSATION,
        'Defended against a supported accusation',
        nowIso
      );
    }
  }

  // 4. Culprit escapes collective identification (+30)
  if (collectiveAccusedPlayerId !== game.culpritPlayerId) {
    const culpritProf = nextProfiles[game.culpritPlayerId];
    if (culpritProf) {
      addScore(
        culpritProf,
        SCORING_RULES.CULPRIT_ESCAPES_VERDICT,
        'Culprit escaped collective identification',
        nowIso
      );
    }
  }

  // 5. Successful deception (+15, max once per player whose forged clue misled another player)
  for (const player of room.players) {
    const prof = nextProfiles[player.id];
    if (!prof) continue;

    const forgedByMe = game.clues.filter((c) => c.manipulatedByPlayerId === player.id);
    const deceivedSomeone = forgedByMe.some((clue) => {
      const citedInOtherBallot = Object.entries(game.ballotsByPlayerId).some(
        ([voterId, b]) => voterId !== player.id && b.supportingClueIds.includes(clue.id)
      );
      const transferredUnverified =
        clue.verificationStatus !== 'VERIFIED_MANIPULATED' &&
        ((clue.ownerPlayerId !== null && clue.ownerPlayerId !== player.id) ||
          clue.sharedWithPlayerIds.some((id) => id !== player.id));
      return citedInOtherBallot || transferredUnverified;
    });

    if (deceivedSomeone) {
      addScore(
        prof,
        SCORING_RULES.SUCCESSFUL_DECEPTION,
        'Successful deception with forged evidence',
        nowIso
      );
    }
  }

  // 6. Secret objective evaluation (+25)
  for (const player of room.players) {
    const prof = nextProfiles[player.id];
    if (!prof) continue;
    const completed = evaluateObjective(player.id, prof, game);
    prof.objectiveCompleted = completed;
    if (completed) {
      addScore(
        prof,
        SCORING_RULES.COMPLETE_SECRET_OBJECTIVE,
        'Completed secret objective',
        nowIso
      );
    }
  }

  // 7. Determine highest-scoring winner(s)
  let topScore = -Infinity;
  for (const prof of Object.values(nextProfiles)) {
    if (prof.score > topScore) topScore = prof.score;
  }
  const winnerPlayerIds = room.players
    .filter((p) => (nextProfiles[p.id]?.score ?? -Infinity) === topScore)
    .map((p) => p.id);
  const winnerDisplayNames = room.players
    .filter((p) => winnerPlayerIds.includes(p.id))
    .map((p) => p.displayName);

  const ballots: PublicBallotReveal[] = Object.entries(game.ballotsByPlayerId).map(
    ([voterId, ballot]) => {
      const voter = room.players.find((p) => p.id === voterId);
      const suspected = room.players.find((p) => p.id === ballot.suspectedPlayerId);
      return {
        voterId,
        voterName: voter?.displayName ?? 'Unknown',
        suspectedPlayerId: ballot.suspectedPlayerId,
        suspectedDisplayName: suspected?.displayName ?? 'Unknown',
        supportingClueIds: ballot.supportingClueIds,
        explanation: ballot.explanation,
        lockedAt: ballot.lockedAt,
      };
    }
  );

  const culpritRole = nextProfiles[game.culpritPlayerId]?.characterRole ?? 'THE_HEIR';

  const nextGame: StoredGameState = {
    ...game,
    profilesByPlayerId: nextProfiles,
    resolution: {
      resolvedAt: nowIso,
      culpritPlayerId: game.culpritPlayerId,
      culpritDisplayName: culpritPlayer.displayName,
      culpritCharacterName: CHARACTER_CATALOG[culpritRole].name,
      collectiveAccusedPlayerId,
      collectiveAccusedDisplayName: collectivePlayer?.displayName ?? null,
      verdictOutcome,
      winnerPlayerIds,
      winnerDisplayNames,
      voteCounts,
      ballots,
      crimeScene: game.crimeScene,
      crimeWindow: game.crimeWindow,
      stolenArtifact: game.stolenArtifact,
    },
  };

  return {
    ...room,
    game: nextGame,
  };
}

export function advancePhasesIfExpired(
  room: StoredRoom,
  nowMs: number,
  durations: PhaseDurationMap = PHASE_DURATION_MS
): { room: StoredRoom; changed: boolean } {
  if (!room.game || room.game.phase === 'COMPLETED' || !room.game.phaseEndsAt) {
    return { room, changed: false };
  }

  let currentRoom = room;
  let changed = false;

  while (
    currentRoom.game &&
    currentRoom.game.phase !== 'COMPLETED' &&
    currentRoom.game.phaseEndsAt
  ) {
    const deadlineMs = Date.parse(currentRoom.game.phaseEndsAt);
    if (!Number.isFinite(deadlineMs) || nowMs < deadlineMs) {
      break;
    }

    changed = true;
    const transitionIso = new Date(deadlineMs).toISOString();
    const nextPhase = nextPhaseOf(currentRoom.game.phase);

    // Clone profiles for phase-entry adjustments
    const nextProfiles: Record<string, StoredPlayerGameProfile> = {};
    for (const [pid, prof] of Object.entries(currentRoom.game.profilesByPlayerId)) {
      nextProfiles[pid] = {
        ...prof,
        investigationsRemaining:
          nextPhase === 'R2_INVESTIGATION'
            ? prof.investigationsRemaining + 1
            : prof.investigationsRemaining,
      };
    }

    // Expire temporary concealments once we advance past their target phase
    const nextIdx = ORDERED_GAME_PHASES.indexOf(nextPhase);
    const nextClues = currentRoom.game.clues.map((c) => {
      if (!c.concealedUntilPhase) return c;
      const untilIdx = ORDERED_GAME_PHASES.indexOf(c.concealedUntilPhase as GamePhase);
      if (untilIdx !== -1 && nextIdx > untilIdx) {
        return { ...c, concealedUntilPhase: null };
      }
      return c;
    });

    const nextEndsAt =
      nextPhase === 'COMPLETED'
        ? null
        : new Date(
            deadlineMs + durations[nextPhase as Exclude<GamePhase, 'COMPLETED'>]
          ).toISOString();

    let updatedRoom: StoredRoom = {
      ...currentRoom,
      updatedAt: transitionIso,
      version: currentRoom.version + 1,
      game: {
        ...currentRoom.game,
        phase: nextPhase,
        phaseStartedAt: transitionIso,
        phaseEndsAt: nextEndsAt,
        profilesByPlayerId: nextProfiles,
        clues: nextClues,
      },
    };

    if (nextPhase === 'R3_RESULTS' || nextPhase === 'RESULTS' || nextPhase === 'COMPLETED') {
      updatedRoom = resolveMatch(updatedRoom, transitionIso);
    } else if (updatedRoom.isSoloMatch) {
      updatedRoom = runBotTurnsOnPhaseEntry(updatedRoom, nextPhase, transitionIso);
    }

    currentRoom = updatedRoom;
  }

  return { room: currentRoom, changed };
}

export function buildJournalistAnswer(
  game: StoredGameState,
  players: readonly StoredPlayer[],
  questionId: JournalistQuestionId
): string {
  switch (questionId) {
    case 'TAMPERED_LOCATION': {
      const tampered = game.clues.filter((c) => c.authenticity === 'MANIPULATED');
      if (tampered.length === 0) {
        return 'Press Desk Report: No evidence items have been forged in this match yet.';
      }
      const locs = Array.from(new Set(tampered.map((c) => getLocationName(c.location))));
      return `Press Desk Report: Forensics flagged tampered evidence originating from: ${locs.join(
        ', '
      )}.`;
    }
    case 'CRIME_SCENE_CHECK':
      return `Press Desk Report: The disappearance of ${
        game.stolenArtifact
      } centered inside the ${getLocationName(game.crimeScene)} during ${game.crimeWindow}.`;
    case 'FABRICATED_ALIBI_CHECK': {
      const culpritProfile = game.profilesByPlayerId[game.culpritPlayerId];
      const claimed = culpritProfile
        ? getLocationName(culpritProfile.alibi.locationClaim)
        : 'an undisclosed wing';
      const culpritName =
        players.find((p) => p.id === game.culpritPlayerId)?.displayName ?? 'One suspect';
      return `Press Desk Report: Security logs contradict a claimed alibi placed inside the ${claimed} (linked to suspect notes around ${culpritName.slice(
        0,
        2
      )}***).`;
    }
  }
}

export function projectPublicGameView(room: StoredRoom): PublicGameView | null {
  const game = room.game;
  if (!game) return null;

  const isRevealed =
    game.phase === 'R3_RESULTS' || game.phase === 'RESULTS' || game.phase === 'COMPLETED';

  const locationClueCounts: Record<LocationId, number> = {
    GRAND_HALL: 0,
    PRIVATE_LIBRARY: 0,
    SECURITY_ROOM: 0,
    WINE_CELLAR: 0,
    OWNERS_OFFICE: 0,
    BALLROOM: 0,
  };
  for (const c of game.clues) {
    if (!c.discoveredByPlayerId) {
      locationClueCounts[c.location] += 1;
    }
  }

  // Public alibis: strip truthfulness!
  const alibis = room.players.map((p) => {
    const prof = game.profilesByPlayerId[p.id];
    return {
      playerId: p.id,
      displayName: p.displayName,
      statement: prof.alibi.statement,
      timeWindow: prof.alibi.timeWindow,
      locationClaim: prof.alibi.locationClaim,
      challengedByPlayerIds: prof.alibi.challengedByPlayerIds,
      confirmedFalse: prof.alibi.confirmedFalse,
    };
  });

  // Public clues: only verified clues or clues formally cited in Round 3 accusations (never concealed)
  const citedInAccusation = new Set(
    game.accusations.map((a) => a.supportingClueId).filter((id): id is string => Boolean(id))
  );

  const publicClues: PublicClueSummary[] = game.clues
    .filter((c) => {
      if (isClueConcealed(c, game.phase)) return false;
      return c.verificationStatus !== 'UNVERIFIED' || citedInAccusation.has(c.id);
    })
    .map((c) => {
      const owner = c.ownerPlayerId ? room.players.find((p) => p.id === c.ownerPlayerId) : null;
      return {
        id: c.id,
        location: c.location,
        title: c.title,
        currentText: c.currentText,
        verificationStatus: c.verificationStatus,
        ownerPlayerId: c.ownerPlayerId,
        ownerDisplayName: owner?.displayName ?? null,
        isConcealed: false,
        history: c.history,
      };
    });

  const scores: PublicScoreEntry[] = room.players
    .map((p) => {
      const prof = game.profilesByPlayerId[p.id];
      const base: PublicScoreEntry = {
        playerId: p.id,
        displayName: p.displayName,
        score: prof?.score ?? 0,
      };
      if (isRevealed && prof) {
        base.characterRole = prof.characterRole;
        base.characterName = CHARACTER_CATALOG[prof.characterRole].name;
        base.isCulprit = prof.isCulprit;
        base.objectiveCompleted = prof.objectiveCompleted;
        base.breakdown = prof.scoreBreakdown;
      }
      return base;
    })
    .sort((a, b) => b.score - a.score);

  return {
    phase: game.phase,
    phaseLabel: PHASE_LABELS[game.phase],
    phaseStartedAt: game.phaseStartedAt,
    phaseEndsAt: game.phaseEndsAt,
    matchStartedAt: game.matchStartedAt,
    crimeWindow: game.crimeWindow,
    stolenArtifact: game.stolenArtifact,
    locations: MANSION_LOCATIONS,
    locationClueCounts,
    alibis,
    publicClues,
    investigationHistory: game.investigationHistory,
    publicMessages: game.publicMessages,
    accusations: game.accusations,
    scores,
    resolution: isRevealed ? game.resolution : null,
  };
}

export function projectPrivatePlayerState(
  room: StoredRoom,
  playerId: string
): PrivatePlayerState | null {
  const game = room.game;
  if (!game) return null;

  const player = room.players.find((p) => p.id === playerId);
  const profile = game.profilesByPlayerId[playerId];
  if (!player || !profile) return null;

  const isMatchEnded =
    game.phase === 'R3_RESULTS' || game.phase === 'RESULTS' || game.phase === 'COMPLETED';

  const privateClues: PrivateClueView[] = game.clues
    .filter((c) => canPlayerAccessClue(c, playerId, game))
    .map((c) => {
      const concealed = isClueConcealed(c, game.phase);
      const canSeeSecretDetails =
        isMatchEnded ||
        c.verificationStatus !== 'UNVERIFIED' ||
        c.manipulatedByPlayerId === playerId;

      const visibleHistory = canSeeSecretDetails
        ? c.history
        : c.history.filter((h) => h.type !== 'MANIPULATE');

      return {
        id: c.id,
        location: c.location,
        title: c.title,
        originalText: canSeeSecretDetails ? c.originalText : null,
        currentText: c.currentText,
        authenticity: canSeeSecretDetails ? c.authenticity : 'UNVERIFIED_UNKNOWN',
        verificationStatus: c.verificationStatus,
        manipulable: c.manipulable,
        approvedAlternatives: c.ownerPlayerId === playerId ? c.approvedAlternatives : [],
        ownerPlayerId: c.ownerPlayerId,
        sharedWithPlayerIds: c.sharedWithPlayerIds,
        isOwnedByViewer: c.ownerPlayerId === playerId,
        isSharedWithViewer: c.sharedWithPlayerIds.includes(playerId),
        isConcealed: concealed,
        concealedUntilPhase: concealed ? (c.concealedUntilPhase as GamePhase | null) : null,
        manipulatedByPlayerId: canSeeSecretDetails ? c.manipulatedByPlayerId : null,
        manipulatedAt: canSeeSecretDetails ? c.manipulatedAt : null,
        verifiedByPlayerId: c.verifiedByPlayerId,
        history: visibleHistory,
      };
    });

  const privateMessages = game.privateMessages.filter(
    (m) => m.senderId === playerId || m.recipientId === playerId
  );

  return {
    roomCode: room.code,
    playerId: player.id,
    displayName: player.displayName,
    characterRole: profile.characterRole,
    characterMeta: CHARACTER_CATALOG[profile.characterRole],
    isCulprit: profile.isCulprit,
    secretObjectiveText: profile.secretObjectiveText,
    objectiveCompleted: profile.objectiveCompleted,
    alibi: profile.alibi,
    abilityUsed: profile.abilityUsed,
    investigationsRemaining: profile.investigationsRemaining,
    forgeryTokens: profile.forgeryTokens,
    verificationsRemaining: profile.verificationsRemaining,
    alibiChallengesRemaining: profile.alibiChallengesRemaining,
    score: profile.score,
    scoreBreakdown: profile.scoreBreakdown,
    privateClues,
    privateMessages,
    privateIntel: profile.privateIntel,
    ballot: game.ballotsByPlayerId[playerId] ?? null,
  };
}

export function makeId(prefix: string): string {
  return `${prefix}_${randomBytes(5).toString('hex')}`;
}
