import { randomInt } from 'node:crypto';
import {
  MANSION_LOCATIONS,
  SCORING_RULES,
  type GamePhase,
  type LocationId,
} from '../../src/shared/types';
import type { StoredGameState, StoredPlayer, StoredRoom } from './blobs';
import { addScore, makeId } from './gameEngine';
import type { StoredClue, StoredPlayerGameProfile } from './mysteryGenerator';

export const BOT_DISPLAY_NAMES = [
  'Lady Scarlet',
  'Doctor Plum',
  'Colonel Brass',
  'Baroness Vesper',
  'Inspector Thorne',
  'Countess Sterling',
  'Lord Ashworth',
] as const;

function locName(loc: LocationId): string {
  return MANSION_LOCATIONS.find((l) => l.id === loc)?.name ?? loc;
}

function pickRandom<T>(arr: readonly T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[randomInt(0, arr.length)];
}

function cloneGameForBots(game: StoredGameState): {
  profiles: Record<string, StoredPlayerGameProfile>;
  clues: StoredClue[];
  investigationHistory: StoredGameState['investigationHistory'];
  publicMessages: StoredGameState['publicMessages'];
  accusations: StoredGameState['accusations'];
  ballotsByPlayerId: StoredGameState['ballotsByPlayerId'];
} {
  const profiles: Record<string, StoredPlayerGameProfile> = {};
  for (const [pid, prof] of Object.entries(game.profilesByPlayerId)) {
    profiles[pid] = {
      ...prof,
      alibi: { ...prof.alibi, challengedByPlayerIds: [...prof.alibi.challengedByPlayerIds] },
      scoreBreakdown: [...prof.scoreBreakdown],
      locationsInvestigated: [...prof.locationsInvestigated],
      challengedTargets: [...prof.challengedTargets],
      privateIntel: [...prof.privateIntel],
    };
  }
  const clues = game.clues.map((c) => ({
    ...c,
    sharedWithPlayerIds: [...c.sharedWithPlayerIds],
    history: [...c.history],
  }));
  return {
    profiles,
    clues,
    investigationHistory: [...game.investigationHistory],
    publicMessages: [...game.publicMessages],
    accusations: [...game.accusations],
    ballotsByPlayerId: { ...game.ballotsByPlayerId },
  };
}

function botInvestigateOnce(
  bot: StoredPlayer,
  prof: StoredPlayerGameProfile,
  clues: StoredClue[],
  investigationHistory: StoredGameState['investigationHistory'],
  round: 1 | 2,
  nowIso: string
): void {
  if (prof.investigationsRemaining <= 0) return;

  // Prefer locations that still have >=2 clues so human players also have clues everywhere
  const counts: Record<string, number> = {};
  for (const c of clues) {
    if (!c.discoveredByPlayerId) {
      counts[c.location] = (counts[c.location] ?? 0) + 1;
    }
  }
  const richLocations = MANSION_LOCATIONS.map((l) => l.id).filter(
    (id) => (counts[id] ?? 0) >= 2 && !prof.locationsInvestigated.includes(id)
  );
  const fallbackLocations = MANSION_LOCATIONS.map((l) => l.id).filter(
    (id) => (counts[id] ?? 0) >= 1
  );
  const chosenLoc = pickRandom(richLocations.length > 0 ? richLocations : fallbackLocations);
  if (!chosenLoc) return;

  const clueIdx = clues.findIndex(
    (c) => c.location === chosenLoc && c.discoveredByPlayerId === null
  );
  if (clueIdx === -1) return;

  const clue = clues[clueIdx];
  prof.investigationsRemaining -= 1;
  prof.locationsInvestigated.push(chosenLoc);

  if (clue.authenticity === 'GENUINE') {
    addScore(prof, SCORING_RULES.DISCOVER_GENUINE_CLUE, `Discovered genuine clue (${clue.title})`, nowIso);
  }

  clues[clueIdx] = {
    ...clue,
    discoveredByPlayerId: bot.id,
    ownerPlayerId: bot.id,
    history: [
      ...clue.history,
      {
        type: 'DISCOVER',
        byPlayerId: bot.id,
        byDisplayName: bot.displayName,
        at: nowIso,
        note: `Discovered in ${locName(chosenLoc)} (Round ${round}).`,
      },
    ],
  };

  investigationHistory.push({
    playerId: bot.id,
    displayName: bot.displayName,
    location: chosenLoc,
    round,
    at: nowIso,
  });
}

export function runBotTurnsOnPhaseEntry(
  room: StoredRoom,
  phase: GamePhase,
  nowIso: string
): StoredRoom {
  if (!room.isSoloMatch || !room.game) return room;
  const bots = room.players.filter((p) => p.isBot);
  if (bots.length === 0) return room;

  const state = cloneGameForBots(room.game);
  const { profiles, clues, investigationHistory, publicMessages, accusations, ballotsByPlayerId } = state;

  if (phase === 'R1_INVESTIGATION') {
    for (const bot of bots) {
      const prof = profiles[bot.id];
      if (!prof) continue;
      if (prof.characterRole === 'THE_COLLECTOR' && !prof.abilityUsed) {
        prof.abilityUsed = true;
        prof.investigationsRemaining += 1;
      }
      while (prof.investigationsRemaining > 0) {
        botInvestigateOnce(bot, prof, clues, investigationHistory, 1, nowIso);
      }
    }
  } else if (phase === 'R1_DISCUSSION') {
    const speakers = bots.slice(0, Math.min(2, bots.length));
    for (const bot of speakers) {
      const prof = profiles[bot.id];
      if (!prof) continue;
      const visited = prof.locationsInvestigated[0];
      const msg = visited
        ? `I inspected the ${locName(visited)} and found something worth checking against our alibis.`
        : `I am sticking to my alibi for ${prof.alibi.timeWindow}. Let's compare notes.`;
      publicMessages.push({
        id: makeId('msg'),
        senderId: bot.id,
        senderName: bot.displayName,
        text: msg,
        sentAt: nowIso,
      });
    }
  } else if (phase === 'R2_INVESTIGATION') {
    for (const bot of bots) {
      const prof = profiles[bot.id];
      if (!prof) continue;
      botInvestigateOnce(bot, prof, clues, investigationHistory, 2, nowIso);
    }
  } else if (phase === 'R2_MANIPULATION_TRADING') {
    const humanPlayer = room.players.find((p) => !p.isBot);

    for (const bot of bots) {
      const prof = profiles[bot.id];
      if (!prof) continue;

      // Culprit bot forges a clue and transfers it to try deceiving the group
      if (prof.isCulprit && prof.forgeryTokens > 0) {
        const idx = clues.findIndex(
          (c) =>
            c.ownerPlayerId === bot.id &&
            c.manipulable &&
            c.authenticity === 'GENUINE' &&
            c.verificationStatus === 'UNVERIFIED' &&
            c.approvedAlternatives.length > 0
        );
        if (idx !== -1) {
          const clue = clues[idx];
          const altText = clue.approvedAlternatives[0];
          prof.forgeryTokens -= 1;
          const target = humanPlayer ?? room.players.find((p) => p.id !== bot.id);
          clues[idx] = {
            ...clue,
            currentText: altText,
            authenticity: 'MANIPULATED',
            manipulatedByPlayerId: bot.id,
            manipulatedAt: nowIso,
            ownerPlayerId: target ? target.id : bot.id,
            history: [
              ...clue.history,
              {
                type: 'MANIPULATE',
                byPlayerId: bot.id,
                byDisplayName: bot.displayName,
                at: nowIso,
                note: 'Evidence wording altered using forgery token (original preserved).',
              },
              ...(target
                ? [
                    {
                      type: 'TRANSFER' as const,
                      byPlayerId: bot.id,
                      byDisplayName: bot.displayName,
                      toPlayerId: target.id,
                      toDisplayName: target.displayName,
                      at: nowIso,
                      note: `Ownership transferred directly from ${bot.displayName} to ${target.displayName}.`,
                    },
                  ]
                : []),
            ],
          };
          if (target) {
            prof.hasSharedOrTransferred = true;
          }
          continue;
        }
      }

      // Innocent bot checks if it holds a contradicting genuine clue -> challenge false alibi
      if (!prof.isCulprit && prof.alibiChallengesRemaining > 0) {
        const contra = clues.find(
          (c) =>
            c.ownerPlayerId === bot.id &&
            c.authenticity === 'GENUINE' &&
            c.contradictsPlayerId &&
            c.contradictsPlayerId !== bot.id &&
            !prof.challengedTargets.includes(c.contradictsPlayerId)
        );
        if (contra && contra.contradictsPlayerId) {
          const targetProf = profiles[contra.contradictsPlayerId];
          if (targetProf && randomInt(0, 10) < 7) {
            prof.alibiChallengesRemaining -= 1;
            prof.challengedTargets.push(contra.contradictsPlayerId);
            const isFalse = targetProf.alibi.truthfulness === 'FABRICATED';
            if (isFalse) {
              prof.hasChallengedFalseAlibi = true;
              addScore(
                prof,
                SCORING_RULES.CHALLENGE_FALSE_ALIBI_CORRECT,
                `Correctly challenged ${targetProf.alibi.displayName}'s false alibi`,
                nowIso
              );
              targetProf.alibi.confirmedFalse = true;
            } else {
              addScore(
                prof,
                SCORING_RULES.CHALLENGE_ALIBI_INCORRECT,
                `Incorrect alibi challenge against ${targetProf.alibi.displayName}`,
                nowIso
              );
            }
            targetProf.alibi.challengedByPlayerIds.push(bot.id);
          }
        }
      }

      // Detective bot or standard bot verifies an owned unverified clue
      if (prof.verificationsRemaining > 0) {
        const cIdx = clues.findIndex(
          (c) =>
            c.ownerPlayerId === bot.id &&
            c.verificationStatus === 'UNVERIFIED' &&
            c.manipulatedByPlayerId !== bot.id
        );
        if (cIdx !== -1 && randomInt(0, 10) < 6) {
          const c = clues[cIdx];
          prof.verificationsRemaining -= 1;
          const verifiedStatus =
            c.authenticity === 'MANIPULATED' ? 'VERIFIED_MANIPULATED' : 'VERIFIED_GENUINE';
          const guessedRight = randomInt(0, 10) < 8;
          if (guessedRight) {
            prof.hasVerifiedCorrectly = true;
            addScore(
              prof,
              c.authenticity === 'MANIPULATED'
                ? SCORING_RULES.VERIFY_MANIPULATED_CLUE
                : SCORING_RULES.VERIFY_GENUINE_CLUE,
              `Correctly verified ${c.authenticity.toLowerCase()} clue (${c.title})`,
              nowIso
            );
          }
          clues[cIdx] = {
            ...c,
            verificationStatus: verifiedStatus,
            verifiedByPlayerId: bot.id,
            history: [
              ...c.history,
              {
                type: 'VERIFY',
                byPlayerId: bot.id,
                byDisplayName: bot.displayName,
                at: nowIso,
                note: `Verified as ${verifiedStatus}.`,
              },
            ],
          };
        }
      }
    }
  } else if (phase === 'R2_DISCUSSION') {
    const exposed = Object.values(profiles).find((p) => p.alibi.confirmedFalse);
    const speaker = bots[0];
    if (speaker) {
      publicMessages.push({
        id: makeId('msg'),
        senderId: speaker.id,
        senderName: speaker.displayName,
        text: exposed
          ? `Look closely at ${exposed.alibi.displayName}'s alibi—it already failed a challenge.`
          : 'Keep your eyes open for tampered evidence from Round 2 before we accuse anyone.',
        sentAt: nowIso,
      });
    }
  } else if (phase === 'R3_ACCUSATIONS') {
    const exposedEntry = Object.entries(profiles).find(([, p]) => p.alibi.confirmedFalse);
    const actors = bots.slice(0, Math.min(2, bots.length));
    for (const bot of actors) {
      const prof = profiles[bot.id];
      if (!prof) continue;
      const others = room.players.filter((p) => p.id !== bot.id);
      const target =
        !prof.isCulprit && exposedEntry && exposedEntry[0] !== bot.id
          ? room.players.find((p) => p.id === exposedEntry[0]) ?? pickRandom(others)
          : pickRandom(others.filter((p) => p.id !== room.game?.culpritPlayerId)) ??
            pickRandom(others);
      if (!target) continue;
      const ownClue = clues.find((c) => c.ownerPlayerId === bot.id);
      accusations.push({
        id: makeId('acc'),
        accuserId: bot.id,
        accuserName: bot.displayName,
        targetPlayerId: target.id,
        targetDisplayName: target.displayName,
        supportingClueId: ownClue?.id ?? null,
        supportingClueTitle: ownClue?.title ?? null,
        statement: `Based on timelines around ${locName(
          prof.locationsInvestigated[0] ?? 'GRAND_HALL'
        )}, ${target.displayName} looks most suspicious.`,
        createdAt: nowIso,
      });
    }
  } else if (phase === 'R3_VOTING') {
    const exposedCulpritId = Object.entries(profiles).find(([, p]) => p.alibi.confirmedFalse)?.[0];

    for (const bot of bots) {
      if (ballotsByPlayerId[bot.id]) continue;
      const prof = profiles[bot.id];
      if (!prof) continue;

      const others = room.players.filter((p) => p.id !== bot.id);
      let suspectId = others[0]?.id ?? '';

      if (prof.isCulprit) {
        const innocents = others.filter((p) => p.id !== room.game?.culpritPlayerId);
        suspectId = (pickRandom(innocents) ?? others[0]).id;
      } else {
        const botContra = clues.find(
          (c) =>
            c.ownerPlayerId === bot.id &&
            c.authenticity === 'GENUINE' &&
            c.contradictsPlayerId &&
            c.contradictsPlayerId !== bot.id
        );
        if (exposedCulpritId && exposedCulpritId !== bot.id) {
          suspectId = exposedCulpritId;
        } else if (botContra?.contradictsPlayerId) {
          suspectId = botContra.contradictsPlayerId;
        } else {
          // Slight imperfect deduction if no alibi was broken yet
          const accusedIds = accusations
            .map((a) => a.targetPlayerId)
            .filter((id) => id !== bot.id);
          suspectId = (pickRandom(accusedIds) ?? pickRandom(others)?.id) ?? suspectId;
        }
      }

      const botClues = clues
        .filter((c) => c.ownerPlayerId === bot.id)
        .slice(0, 2)
        .map((c) => c.id);
      const targetName =
        room.players.find((p) => p.id === suspectId)?.displayName ?? 'this suspect';

      ballotsByPlayerId[bot.id] = {
        suspectedPlayerId: suspectId,
        supportingClueIds: botClues,
        explanation: `Evidence and alibi timeline point directly to ${targetName}.`,
        lockedAt: nowIso,
      };
    }
  }

  return {
    ...room,
    players: room.players.map((p) => (p.isBot ? { ...p, lastSeenAt: nowIso } : p)),
    game: {
      ...room.game,
      profilesByPlayerId: profiles,
      clues,
      investigationHistory,
      publicMessages: publicMessages.slice(-120),
      accusations,
      ballotsByPlayerId,
    },
  };
}
