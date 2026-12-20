import {
  MANSION_LOCATIONS,
  MAX_PLAYERS_PER_ROOM,
  MIN_PLAYERS_TO_START,
  ORDERED_GAME_PHASES,
  PHASE_DURATION_MS,
  PLAYER_CONNECTED_WINDOW_MS,
  SCORING_RULES,
  type ClueAuthenticity,
  type ErrorCode,
  type GamePhase,
  type JournalistQuestionId,
  type PrivatePlayerState,
  type PublicPlayer,
  type PublicRoomState,
  type RoomMutationResponse,
} from '../../src/shared/types';
import {
  isValidJournalistQuestionId,
  isValidLocationId,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizeShortText,
  validateDisplayName,
} from '../../src/shared/validation';
import type {
  IdempotencyAction,
  RoomBlobStore,
  StoredGameState,
  StoredIdempotencyEntry,
  StoredPlayer,
  StoredRoom,
} from './blobs';
import {
  constantTimeEqualHex,
  generatePlayerId,
  generateRoomCode,
  generateSessionToken,
  hashSessionToken,
} from './crypto';
import {
  addScore,
  advancePhasesIfExpired,
  buildJournalistAnswer,
  canPlayerAccessClue,
  GameRuleError,
  isClueConcealed,
  makeId,
  projectPrivatePlayerState,
  projectPublicGameView,
  resolveMatch,
  type PhaseDurationMap,
} from './gameEngine';
import { BOT_DISPLAY_NAMES, runBotTurnsOnPhaseEntry } from './botEngine';
import { generateMatchSetup, type StoredPlayerGameProfile } from './mysteryGenerator';

const MAX_CODE_ALLOCATION_ATTEMPTS = 12;
const MAX_CAS_RETRIES = 14;
const MAX_IDEMPOTENCY_HISTORY = 128;
const HEARTBEAT_WRITE_THRESHOLD_MS = 4_000;
const MAX_PUBLIC_MESSAGES = 120;
const MAX_PRIVATE_MESSAGES = 200;

export class RoomServiceError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'RoomServiceError';
    this.status = status;
    this.code = code;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordRequest(
  history: StoredIdempotencyEntry[],
  entry: StoredIdempotencyEntry
): StoredIdempotencyEntry[] {
  const next = [...history, entry];
  if (next.length > MAX_IDEMPOTENCY_HISTORY) {
    return next.slice(next.length - MAX_IDEMPOTENCY_HISTORY);
  }
  return next;
}

function findPlayerByToken(room: StoredRoom, token: string | null): StoredPlayer | null {
  if (!token) return null;
  const incomingHash = hashSessionToken(token);
  for (const player of room.players) {
    if (constantTimeEqualHex(player.tokenHash, incomingHash)) {
      return player;
    }
  }
  return null;
}

function locationName(locId: string): string {
  return MANSION_LOCATIONS.find((l) => l.id === locId)?.name ?? locId;
}

export function projectPublicRoomState(
  room: StoredRoom,
  viewerPlayerId: string | null,
  nowMs: number = Date.now()
): PublicRoomState {
  const players: PublicPlayer[] = room.players.map((p) => {
    const lastSeenMs = Date.parse(p.lastSeenAt);
    const isConnected = p.isBot
      ? true
      : Number.isFinite(lastSeenMs) && nowMs - lastSeenMs <= PLAYER_CONNECTED_WINDOW_MS;
    const prof = room.game?.profilesByPlayerId[p.id];
    const hasVoted = Boolean(room.game?.ballotsByPlayerId[p.id]);

    return {
      id: p.id,
      displayName: p.displayName,
      isHost: p.id === room.hostPlayerId,
      isBot: Boolean(p.isBot),
      isReady: p.isReady,
      isConnected,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
      score: prof?.score ?? 0,
      hasVoted,
    };
  });

  const readyCount = players.filter((p) => p.isReady).length;
  const viewerRecord = viewerPlayerId
    ? players.find((p) => p.id === viewerPlayerId) ?? null
    : null;

  return {
    code: room.code,
    status: room.status,
    isSoloMatch: Boolean(room.isSoloMatch),
    hostPlayerId: room.hostPlayerId,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    startedAt: room.startedAt,
    version: room.version,
    minPlayers: MIN_PLAYERS_TO_START,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    readyCount,
    canStart:
      room.status === 'LOBBY' &&
      players.length >= MIN_PLAYERS_TO_START &&
      readyCount >= MIN_PLAYERS_TO_START,
    players,
    viewer: viewerRecord
      ? {
          playerId: viewerRecord.id,
          displayName: viewerRecord.displayName,
          isHost: viewerRecord.isHost,
          isReady: viewerRecord.isReady,
        }
      : null,
    game: projectPublicGameView(room),
  };
}

export interface RoomServiceOptions {
  codeGenerator?: () => string;
  now?: () => number;
  phaseDurations?: PhaseDurationMap;
}

export class RoomService {
  private readonly store: RoomBlobStore;
  private readonly codeGenerator: () => string;
  private readonly now: () => number;
  private readonly phaseDurations: PhaseDurationMap;

  constructor(store: RoomBlobStore, options: RoomServiceOptions = {}) {
    this.store = store;
    this.codeGenerator = options.codeGenerator ?? generateRoomCode;
    this.now = options.now ?? (() => Date.now());
    this.phaseDurations = options.phaseDurations ?? PHASE_DURATION_MS;
  }

  private async mutateRoomWithRetry<T>(
    rawCode: string,
    mutator: (room: StoredRoom, nowIso: string, nowMs: number) => {
      nextRoom: StoredRoom | null;
      deleteRoom?: boolean;
      result: T;
    }
  ): Promise<T> {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new RoomServiceError(
        400,
        'INVALID_ROOM_CODE',
        'Room code must be 6 valid uppercase letters or numbers.'
      );
    }

    for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt += 1) {
      const current = await this.store.getRoomWithEtag(code);
      if (!current) {
        throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `No case room found for code ${code}.`);
      }

      const nowMs = this.now();
      const nowIso = new Date(nowMs).toISOString();

      // Advance any expired server-controlled game deadlines atomically before applying action
      const advanced = advancePhasesIfExpired(current.room, nowMs, this.phaseDurations);
      const workingRoom = advanced.room;

      const outcome = mutator(workingRoom, nowIso, nowMs);

      if (outcome.deleteRoom) {
        await this.store.deleteRoom(code);
        return outcome.result;
      }

      const roomToWrite = outcome.nextRoom ?? (advanced.changed ? workingRoom : null);
      if (!roomToWrite) {
        return outcome.result;
      }

      const writeRes = await this.store.updateRoomIfMatch(code, roomToWrite, current.etag);
      if (writeRes.modified) {
        return outcome.result;
      }

      const backoffMs = Math.min(50, 4 + attempt * 3 + Math.floor(Math.random() * 8));
      await sleep(backoffMs);
    }

    throw new RoomServiceError(
      409,
      'CONFLICT_RETRY_EXHAUSTED',
      'The room is busy with concurrent updates. Please try again.'
    );
  }

  private requireAuthInActiveGame(
    room: StoredRoom,
    sessionToken: string | null,
    allowedPhases: readonly GamePhase[] | null,
    action?: IdempotencyAction,
    requestId?: string | null
  ): {
    player: StoredPlayer;
    game: StoredGameState;
    profile: StoredPlayerGameProfile;
    replay: RoomMutationResponse | null;
  } {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }

    const player = findPlayerByToken(room, sessionToken);
    if (!player) {
      throw new RoomServiceError(
        403,
        'PLAYER_NOT_IN_ROOM',
        'Your session does not belong to a player in this room.'
      );
    }

    if (action && requestId) {
      const prior = room.recentRequests.find(
        (r) => r.key === requestId && r.action === action && r.playerId === player.id
      );
      if (prior) {
        return {
          player,
          game: room.game!,
          profile: room.game?.profilesByPlayerId[player.id]!,
          replay: {
            room: projectPublicRoomState(room, player.id, this.now()),
            playerState: projectPrivatePlayerState(room, player.id) ?? undefined,
            idempotentReplay: true,
          },
        };
      }
    }

    if (room.status !== 'STARTED' || !room.game) {
      throw new RoomServiceError(409, 'INVALID_PHASE', 'The match has not started yet.');
    }

    if (allowedPhases && !allowedPhases.includes(room.game.phase)) {
      throw new RoomServiceError(
        409,
        'INVALID_PHASE',
        `This action is not permitted during ${room.game.phase}.`
      );
    }

    const profile = room.game.profilesByPlayerId[player.id];
    if (!profile) {
      throw new RoomServiceError(403, 'PLAYER_NOT_IN_ROOM', 'Player match profile missing.');
    }

    return { player, game: room.game, profile, replay: null };
  }

  public async createRoom(
    rawDisplayName: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    const nameCheck = validateDisplayName(rawDisplayName);
    if (!nameCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', nameCheck.message);
    }

    if (requestId) {
      const existingReceipt = await this.store.getCreateReceipt(requestId);
      if (existingReceipt) {
        const existingRoom = await this.store.getRoomWithEtag(existingReceipt.roomCode);
        if (existingRoom) {
          return {
            room: projectPublicRoomState(existingRoom.room, existingReceipt.hostPlayerId, this.now()),
            idempotentReplay: true,
          };
        }
      }
    }

    const hostId = generatePlayerId();
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const nowIso = new Date(this.now()).toISOString();

    for (let attempt = 0; attempt < MAX_CODE_ALLOCATION_ATTEMPTS; attempt += 1) {
      const candidateCode = normalizeRoomCode(this.codeGenerator());
      if (!isValidRoomCode(candidateCode)) {
        continue;
      }

      const newRoom: StoredRoom = {
        code: candidateCode,
        status: 'LOBBY',
        isSoloMatch: false,
        hostPlayerId: hostId,
        createdAt: nowIso,
        updatedAt: nowIso,
        startedAt: null,
        version: 1,
        players: [
          {
            id: hostId,
            displayName: nameCheck.value,
            tokenHash,
            isReady: false,
            joinedAt: nowIso,
            lastSeenAt: nowIso,
            secretRole: null,
            secretObjective: null,
          },
        ],
        recentRequests: [],
        game: null,
      };

      const res = await this.store.createRoomIfNew(candidateCode, newRoom);
      if (res.created) {
        if (requestId) {
          await this.store.saveCreateReceiptIfNew(requestId, {
            roomCode: candidateCode,
            hostPlayerId: hostId,
            createdAt: nowIso,
          });
        }

        return {
          room: projectPublicRoomState(newRoom, hostId, this.now()),
          session: {
            roomCode: candidateCode,
            playerId: hostId,
            sessionToken,
            displayName: nameCheck.value,
          },
        };
      }
    }

    throw new RoomServiceError(
      503,
      'INTERNAL_ERROR',
      'Could not allocate a unique room code. Please try again.'
    );
  }

  public async createSoloRoom(
    rawDisplayName: unknown,
    rawTotalPlayers: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    const nameCheck = validateDisplayName(rawDisplayName);
    if (!nameCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', nameCheck.message);
    }

    const totalPlayers =
      typeof rawTotalPlayers === 'number' && Number.isInteger(rawTotalPlayers)
        ? rawTotalPlayers
        : MIN_PLAYERS_TO_START;
    if (totalPlayers < MIN_PLAYERS_TO_START || totalPlayers > MAX_PLAYERS_PER_ROOM) {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        `Total suspects must be between ${MIN_PLAYERS_TO_START} and ${MAX_PLAYERS_PER_ROOM}.`
      );
    }

    if (requestId) {
      const existingReceipt = await this.store.getCreateReceipt(requestId);
      if (existingReceipt) {
        const existingRoom = await this.store.getRoomWithEtag(existingReceipt.roomCode);
        if (existingRoom) {
          return {
            room: projectPublicRoomState(existingRoom.room, existingReceipt.hostPlayerId, this.now()),
            playerState:
              projectPrivatePlayerState(existingRoom.room, existingReceipt.hostPlayerId) ??
              undefined,
            idempotentReplay: true,
          };
        }
      }
    }

    const humanId = generatePlayerId();
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const availableBotNames = BOT_DISPLAY_NAMES.filter(
      (n) => n.toLowerCase() !== nameCheck.value.toLowerCase()
    );

    const botPlayers: StoredPlayer[] = [];
    for (let i = 0; i < totalPlayers - 1; i += 1) {
      const botId = `bot_${generatePlayerId().slice(4)}`;
      const botName = availableBotNames[i] ?? `Suspect Bot ${i + 2}`;
      botPlayers.push({
        id: botId,
        displayName: botName,
        tokenHash: 'bot-no-login',
        isBot: true,
        isReady: true,
        joinedAt: nowIso,
        lastSeenAt: nowIso,
        secretRole: null,
        secretObjective: null,
      });
    }

    const allPlayers: StoredPlayer[] = [
      {
        id: humanId,
        displayName: nameCheck.value,
        tokenHash,
        isBot: false,
        isReady: true,
        joinedAt: nowIso,
        lastSeenAt: nowIso,
        secretRole: null,
        secretObjective: null,
      },
      ...botPlayers,
    ];

    const matchSetup = generateMatchSetup(
      allPlayers.map((p) => ({ id: p.id, displayName: p.displayName })),
      nowIso
    );

    const populatedPlayers = allPlayers.map((p) => {
      const prof = matchSetup.profilesByPlayerId[p.id];
      return {
        ...p,
        secretRole: prof.characterRole,
        secretObjective: prof.secretObjectiveText,
      };
    });

    const phaseEndsAt = new Date(nowMs + this.phaseDurations.PRIVATE_REVEAL).toISOString();

    for (let attempt = 0; attempt < MAX_CODE_ALLOCATION_ATTEMPTS; attempt += 1) {
      const candidateCode = normalizeRoomCode(this.codeGenerator());
      if (!isValidRoomCode(candidateCode)) {
        continue;
      }

      const newRoom: StoredRoom = {
        code: candidateCode,
        status: 'STARTED',
        isSoloMatch: true,
        hostPlayerId: humanId,
        createdAt: nowIso,
        updatedAt: nowIso,
        startedAt: nowIso,
        version: 1,
        players: populatedPlayers,
        recentRequests: [],
        game: {
          phase: 'PRIVATE_REVEAL',
          phaseStartedAt: nowIso,
          phaseEndsAt,
          matchStartedAt: nowIso,
          crimeScene: matchSetup.crimeScene,
          crimeWindow: matchSetup.crimeWindow,
          stolenArtifact: matchSetup.stolenArtifact,
          culpritPlayerId: matchSetup.culpritPlayerId,
          witnessStatement: matchSetup.witnessStatement,
          securityRecordText: matchSetup.securityRecordText,
          profilesByPlayerId: matchSetup.profilesByPlayerId,
          clues: matchSetup.clues,
          investigationHistory: [],
          publicMessages: [
            {
              id: makeId('msg'),
              senderId: populatedPlayers[1].id,
              senderName: populatedPlayers[1].displayName,
              text: `All ${totalPlayers} of us are locked in the mansion. Remember: only one among us is the culprit.`,
              sentAt: nowIso,
            },
          ],
          privateMessages: [],
          accusations: [],
          ballotsByPlayerId: {},
          resolution: null,
        },
      };

      const res = await this.store.createRoomIfNew(candidateCode, newRoom);
      if (res.created) {
        if (requestId) {
          await this.store.saveCreateReceiptIfNew(requestId, {
            roomCode: candidateCode,
            hostPlayerId: humanId,
            createdAt: nowIso,
          });
        }

        return {
          room: projectPublicRoomState(newRoom, humanId, nowMs),
          playerState: projectPrivatePlayerState(newRoom, humanId) ?? undefined,
          session: {
            roomCode: candidateCode,
            playerId: humanId,
            sessionToken,
            displayName: nameCheck.value,
          },
        };
      }
    }

    throw new RoomServiceError(
      503,
      'INTERNAL_ERROR',
      'Could not allocate a unique solo match code. Please try again.'
    );
  }

  public async soloAdvancePhase(
    rawCode: unknown,
    sessionToken: string | null,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          null,
          'solo_advance',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (!room.isSoloMatch || room.players.filter((p) => !p.isBot).length !== 1) {
          throw new RoomServiceError(
            403,
            'FORBIDDEN_HOST_ONLY',
            'Manual phase advance is only permitted in single-player vs. computer matches.'
          );
        }

        if (game.phase === 'COMPLETED') {
          return {
            nextRoom: null,
            result: {
              room: projectPublicRoomState(room, player.id, nowMs),
              playerState: projectPrivatePlayerState(room, player.id) ?? undefined,
            },
          };
        }

        const curIdx = ORDERED_GAME_PHASES.indexOf(game.phase);
        const nextPhase = ORDERED_GAME_PHASES[Math.min(curIdx + 1, ORDERED_GAME_PHASES.length - 1)];

        const nextProfiles: Record<string, StoredPlayerGameProfile> = {};
        for (const [pid, prof] of Object.entries(game.profilesByPlayerId)) {
          nextProfiles[pid] = {
            ...prof,
            investigationsRemaining:
              nextPhase === 'R2_INVESTIGATION'
                ? prof.investigationsRemaining + 1
                : prof.investigationsRemaining,
          };
        }

        const nextIdx = ORDERED_GAME_PHASES.indexOf(nextPhase);
        const nextClues = game.clues.map((c) => {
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
                nowMs + this.phaseDurations[nextPhase as Exclude<GamePhase, 'COMPLETED'>]
              ).toISOString();

        let nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id || p.isBot ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            phase: nextPhase,
            phaseStartedAt: nowIso,
            phaseEndsAt: nextEndsAt,
            profilesByPlayerId: nextProfiles,
            clues: nextClues,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'solo_advance',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        if (nextPhase === 'R3_RESULTS' || nextPhase === 'RESULTS' || nextPhase === 'COMPLETED') {
          nextRoom = resolveMatch(nextRoom, nowIso);
        } else {
          nextRoom = runBotTurnsOnPhaseEntry(nextRoom, nextPhase, nowIso);
        }

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async joinRoom(
    rawCode: unknown,
    rawDisplayName: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new RoomServiceError(
        400,
        'INVALID_ROOM_CODE',
        'Room code must be 6 valid uppercase letters or numbers.'
      );
    }

    const nameCheck = validateDisplayName(rawDisplayName);
    if (!nameCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', nameCheck.message);
    }

    const playerId = generatePlayerId();
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);

    return this.mutateRoomWithRetry<RoomMutationResponse>(code, (room, nowIso) => {
      if (requestId) {
        const prior = room.recentRequests.find(
          (r) => r.key === requestId && r.action === 'join'
        );
        if (prior) {
          return {
            nextRoom: null,
            result: {
              room: projectPublicRoomState(room, prior.playerId, this.now()),
              idempotentReplay: true,
            },
          };
        }
      }

      if (room.status !== 'LOBBY') {
        throw new RoomServiceError(
          409,
          'ROOM_ALREADY_STARTED',
          'This case room has already started and is locked to new suspects.'
        );
      }

      if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
        throw new RoomServiceError(
          409,
          'ROOM_FULL',
          `This room is already full (${MAX_PLAYERS_PER_ROOM}/${MAX_PLAYERS_PER_ROOM} suspects).`
        );
      }

      const nameTaken = room.players.some(
        (p) => p.displayName.toLowerCase() === nameCheck.value.toLowerCase()
      );
      if (nameTaken) {
        throw new RoomServiceError(
          409,
          'DUPLICATE_DISPLAY_NAME',
          `The alias "${nameCheck.value}" is already taken in this room.`
        );
      }

      const nextPlayer: StoredPlayer = {
        id: playerId,
        displayName: nameCheck.value,
        tokenHash,
        isReady: false,
        joinedAt: nowIso,
        lastSeenAt: nowIso,
        secretRole: null,
        secretObjective: null,
      };

      const nextRoom: StoredRoom = {
        ...room,
        updatedAt: nowIso,
        version: room.version + 1,
        players: [...room.players, nextPlayer],
        recentRequests: requestId
          ? recordRequest(room.recentRequests, {
              key: requestId,
              action: 'join',
              playerId,
              createdAt: nowIso,
            })
          : room.recentRequests,
      };

      return {
        nextRoom,
        result: {
          room: projectPublicRoomState(nextRoom, playerId, this.now()),
          session: {
            roomCode: nextRoom.code,
            playerId,
            sessionToken,
            displayName: nameCheck.value,
          },
        },
      };
    });
  }

  public async getRoomState(
    rawCode: unknown,
    sessionToken?: string | null
  ): Promise<{ room: PublicRoomState }> {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new RoomServiceError(
        400,
        'INVALID_ROOM_CODE',
        'Room code must be 6 valid uppercase letters or numbers.'
      );
    }

    const current = await this.store.getRoomWithEtag(code);
    if (!current) {
      throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `No case room found for code ${code}.`);
    }

    const nowMs = this.now();
    const viewer = findPlayerByToken(current.room, sessionToken ?? null);

    const needsPhaseAdvance =
      current.room.game !== null &&
      current.room.game.phase !== 'COMPLETED' &&
      current.room.game.phaseEndsAt !== null &&
      nowMs >= Date.parse(current.room.game.phaseEndsAt);

    const needsHeartbeat =
      viewer !== null &&
      (!Number.isFinite(Date.parse(viewer.lastSeenAt)) ||
        nowMs - Date.parse(viewer.lastSeenAt) >= HEARTBEAT_WRITE_THRESHOLD_MS);

    if (needsPhaseAdvance || needsHeartbeat) {
      try {
        const updatedRoom = await this.mutateRoomWithRetry<PublicRoomState>(code, (room, nowIso) => {
          const matched = findPlayerByToken(room, sessionToken ?? null);
          if (!matched) {
            return {
              nextRoom: null,
              result: projectPublicRoomState(room, null, this.now()),
            };
          }
          const refreshedPlayers = room.players.map((p) =>
            p.id === matched.id ? { ...p, lastSeenAt: nowIso } : p
          );
          const nextRoom: StoredRoom = {
            ...room,
            players: refreshedPlayers,
          };
          return {
            nextRoom,
            result: projectPublicRoomState(nextRoom, matched.id, this.now()),
          };
        });
        return { room: updatedRoom };
      } catch {
        // Fall through with latest read if concurrent heartbeat/advance lost race
      }
    }

    const advancedRead = advancePhasesIfExpired(current.room, nowMs, this.phaseDurations);
    return {
      room: projectPublicRoomState(advancedRead.room, viewer?.id ?? null, nowMs),
    };
  }

  public async getPlayerState(
    rawCode: unknown,
    sessionToken: string | null
  ): Promise<{ room: PublicRoomState; playerState: PrivatePlayerState }> {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }

    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new RoomServiceError(
        400,
        'INVALID_ROOM_CODE',
        'Room code must be 6 valid uppercase letters or numbers.'
      );
    }

    const current = await this.store.getRoomWithEtag(code);
    if (!current) {
      throw new RoomServiceError(404, 'ROOM_NOT_FOUND', `No case room found for code ${code}.`);
    }

    const viewer = findPlayerByToken(current.room, sessionToken);
    if (!viewer) {
      throw new RoomServiceError(
        403,
        'PLAYER_NOT_IN_ROOM',
        'Your session does not belong to a player in this room.'
      );
    }

    const nowMs = this.now();
    const needsPhaseAdvance =
      current.room.game !== null &&
      current.room.game.phase !== 'COMPLETED' &&
      current.room.game.phaseEndsAt !== null &&
      nowMs >= Date.parse(current.room.game.phaseEndsAt);

    let effectiveRoom = current.room;
    if (needsPhaseAdvance) {
      return this.mutateRoomWithRetry(code, (room, nowIso) => {
        const matched = findPlayerByToken(room, sessionToken);
        if (!matched) {
          throw new RoomServiceError(403, 'PLAYER_NOT_IN_ROOM', 'Session not found in room.');
        }
        const playerState = projectPrivatePlayerState(room, matched.id);
        if (!playerState) {
          throw new RoomServiceError(409, 'INVALID_PHASE', 'The match has not started yet.');
        }
        const nextRoom: StoredRoom = {
          ...room,
          players: room.players.map((p) =>
            p.id === matched.id ? { ...p, lastSeenAt: nowIso } : p
          ),
        };
        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, matched.id, this.now()),
            playerState,
          },
        };
      });
    }

    effectiveRoom = advancePhasesIfExpired(current.room, nowMs, this.phaseDurations).room;
    const playerState = projectPrivatePlayerState(effectiveRoom, viewer.id);
    if (!playerState) {
      throw new RoomServiceError(409, 'INVALID_PHASE', 'The match has not started yet.');
    }

    return {
      room: projectPublicRoomState(effectiveRoom, viewer.id, nowMs),
      playerState,
    };
  }

  public async setReady(
    rawCode: unknown,
    sessionToken: string | null,
    ready: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }
    if (typeof ready !== 'boolean') {
      throw new RoomServiceError(400, 'INVALID_INPUT', 'Ready flag must be a boolean.');
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(String(rawCode ?? ''), (room, nowIso) => {
      const player = findPlayerByToken(room, sessionToken);
      if (!player) {
        throw new RoomServiceError(
          403,
          'PLAYER_NOT_IN_ROOM',
          'Your session does not belong to a player in this room.'
        );
      }

      if (requestId) {
        const prior = room.recentRequests.find(
          (r) => r.key === requestId && r.action === 'ready' && r.playerId === player.id
        );
        if (prior) {
          return {
            nextRoom: null,
            result: {
              room: projectPublicRoomState(room, player.id, this.now()),
              idempotentReplay: true,
            },
          };
        }
      }

      if (room.status !== 'LOBBY') {
        throw new RoomServiceError(
          409,
          'ROOM_ALREADY_STARTED',
          'Ready status cannot be changed after the mystery has started.'
        );
      }

      const nextPlayers = room.players.map((p) =>
        p.id === player.id ? { ...p, isReady: ready, lastSeenAt: nowIso } : p
      );

      const nextRoom: StoredRoom = {
        ...room,
        updatedAt: nowIso,
        version: room.version + 1,
        players: nextPlayers,
        recentRequests: requestId
          ? recordRequest(room.recentRequests, {
              key: requestId,
              action: 'ready',
              playerId: player.id,
              createdAt: nowIso,
            })
          : room.recentRequests,
      };

      return {
        nextRoom,
        result: {
          room: projectPublicRoomState(nextRoom, player.id, this.now()),
        },
      };
    });
  }

  public async startGame(
    rawCode: unknown,
    sessionToken: string | null,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(String(rawCode ?? ''), (room, nowIso, nowMs) => {
      const player = findPlayerByToken(room, sessionToken);
      if (!player) {
        throw new RoomServiceError(
          403,
          'PLAYER_NOT_IN_ROOM',
          'Your session does not belong to a player in this room.'
        );
      }

      if (player.id !== room.hostPlayerId) {
        throw new RoomServiceError(
          403,
          'FORBIDDEN_HOST_ONLY',
          'Only the room host can start the game.'
        );
      }

      if (requestId) {
        const prior = room.recentRequests.find(
          (r) => r.key === requestId && r.action === 'start' && r.playerId === player.id
        );
        if (prior) {
          return {
            nextRoom: null,
            result: {
              room: projectPublicRoomState(room, player.id, this.now()),
              playerState: projectPrivatePlayerState(room, player.id) ?? undefined,
              idempotentReplay: true,
            },
          };
        }
      }

      if (room.status !== 'LOBBY') {
        throw new RoomServiceError(
          409,
          'ROOM_ALREADY_STARTED',
          'The game has already started.'
        );
      }

      const readyCount = room.players.filter((p) => p.isReady).length;
      if (room.players.length < MIN_PLAYERS_TO_START || readyCount < MIN_PLAYERS_TO_START) {
        throw new RoomServiceError(
          409,
          'NOT_ENOUGH_READY_PLAYERS',
          `At least ${MIN_PLAYERS_TO_START} ready players are required to start (currently ${readyCount}).`
        );
      }

      const matchSetup = generateMatchSetup(
        room.players.map((p) => ({ id: p.id, displayName: p.displayName })),
        nowIso
      );

      const nextPlayers = room.players.map((p) => {
        const prof = matchSetup.profilesByPlayerId[p.id];
        const refreshed = p.id === player.id ? { ...p, lastSeenAt: nowIso } : p;
        return {
          ...refreshed,
          secretRole: prof.characterRole,
          secretObjective: prof.secretObjectiveText,
        };
      });

      const phaseEndsAt = new Date(nowMs + this.phaseDurations.PRIVATE_REVEAL).toISOString();

      const nextGame: StoredGameState = {
        phase: 'PRIVATE_REVEAL',
        phaseStartedAt: nowIso,
        phaseEndsAt,
        matchStartedAt: nowIso,
        crimeScene: matchSetup.crimeScene,
        crimeWindow: matchSetup.crimeWindow,
        stolenArtifact: matchSetup.stolenArtifact,
        culpritPlayerId: matchSetup.culpritPlayerId,
        witnessStatement: matchSetup.witnessStatement,
        securityRecordText: matchSetup.securityRecordText,
        profilesByPlayerId: matchSetup.profilesByPlayerId,
        clues: matchSetup.clues,
        investigationHistory: [],
        publicMessages: [],
        privateMessages: [],
        accusations: [],
        ballotsByPlayerId: {},
        resolution: null,
      };

      const nextRoom: StoredRoom = {
        ...room,
        status: 'STARTED',
        updatedAt: nowIso,
        startedAt: nowIso,
        version: room.version + 1,
        players: nextPlayers,
        game: nextGame,
        recentRequests: requestId
          ? recordRequest(room.recentRequests, {
              key: requestId,
              action: 'start',
              playerId: player.id,
              createdAt: nowIso,
            })
          : room.recentRequests,
      };

      return {
        nextRoom,
        result: {
          room: projectPublicRoomState(nextRoom, player.id, nowMs),
          playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
        },
      };
    });
  }

  public async investigateLocation(
    rawCode: unknown,
    sessionToken: string | null,
    rawLocation: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (!isValidLocationId(rawLocation)) {
      throw new RoomServiceError(400, 'INVALID_INPUT', 'Invalid mansion location selected.');
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          ['R1_INVESTIGATION', 'R2_INVESTIGATION'],
          'investigate',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (profile.investigationsRemaining <= 0) {
          throw new RoomServiceError(
            409,
            'NO_ACTIONS_REMAINING',
            'You have no investigation actions remaining in this round.'
          );
        }

        const availableClue = game.clues.find(
          (c) => c.location === rawLocation && c.discoveredByPlayerId === null
        );
        if (!availableClue) {
          throw new RoomServiceError(
            409,
            'LOCATION_EXHAUSTED',
            `No undiscovered clues remain in the ${locationName(rawLocation)}.`
          );
        }

        const round: 1 | 2 = game.phase === 'R1_INVESTIGATION' ? 1 : 2;
        const nextProfile: StoredPlayerGameProfile = {
          ...profile,
          investigationsRemaining: profile.investigationsRemaining - 1,
          locationsInvestigated: [...profile.locationsInvestigated, rawLocation],
          scoreBreakdown: [...profile.scoreBreakdown],
        };
        if (availableClue.authenticity === 'GENUINE') {
          addScore(
            nextProfile,
            SCORING_RULES.DISCOVER_GENUINE_CLUE,
            `Discovered genuine clue (${availableClue.title})`,
            nowIso
          );
        }

        const nextClues = game.clues.map((c) =>
          c.id === availableClue.id
            ? {
                ...c,
                discoveredByPlayerId: player.id,
                ownerPlayerId: player.id,
                history: [
                  ...c.history,
                  {
                    type: 'DISCOVER' as const,
                    byPlayerId: player.id,
                    byDisplayName: player.displayName,
                    at: nowIso,
                    note: `Discovered in ${locationName(rawLocation)} (Round ${round}).`,
                  },
                ],
              }
            : c
        );

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextProfile,
            },
            clues: nextClues,
            investigationHistory: [
              ...game.investigationHistory,
              {
                playerId: player.id,
                displayName: player.displayName,
                location: rawLocation,
                round,
                at: nowIso,
              },
            ],
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'investigate',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async activateAbility(
    rawCode: unknown,
    sessionToken: string | null,
    payload: {
      targetPlayerId?: unknown;
      clueId?: unknown;
      questionId?: unknown;
    },
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          [
            'R1_INVESTIGATION',
            'R1_DISCUSSION',
            'R2_INVESTIGATION',
            'R2_MANIPULATION_TRADING',
            'R2_DISCUSSION',
          ],
          'ability',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (profile.abilityUsed) {
          throw new RoomServiceError(
            409,
            'ABILITY_ALREADY_USED',
            'Your character ability can only be used once per match.'
          );
        }

        const nextProfile: StoredPlayerGameProfile = {
          ...profile,
          abilityUsed: true,
          scoreBreakdown: [...profile.scoreBreakdown],
          privateIntel: [...profile.privateIntel],
        };
        let nextClues = [...game.clues];

        switch (profile.characterRole) {
          case 'THE_HEIR': {
            if (typeof payload.targetPlayerId !== 'string') {
              throw new RoomServiceError(400, 'INVALID_INPUT', 'Select a suspect to inspect.');
            }
            if (payload.targetPlayerId === player.id) {
              throw new RoomServiceError(
                400,
                'SELF_ACTION_NOT_ALLOWED',
                'You cannot target yourself with Audit Trails.'
              );
            }
            const target = room.players.find((p) => p.id === payload.targetPlayerId);
            if (!target) {
              throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Target suspect not found.');
            }
            const logs = game.investigationHistory.filter((h) => h.playerId === target.id);
            const summary =
              logs.length === 0
                ? `${target.displayName} has not investigated any locations yet.`
                : logs
                    .map((l) => `Round ${l.round}: ${locationName(l.location)}`)
                    .join(' • ');
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Heir — Audit Trails',
              title: `Investigation History: ${target.displayName}`,
              detail: summary,
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_EXECUTIVE': {
            if (typeof payload.clueId !== 'string') {
              throw new RoomServiceError(400, 'INVALID_INPUT', 'Select a clue to conceal.');
            }
            const clue = game.clues.find((c) => c.id === payload.clueId);
            if (!clue) {
              throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
            }
            if (!canPlayerAccessClue(clue, player.id, game)) {
              throw new RoomServiceError(403, 'CLUE_ACCESS_DENIED', 'You cannot access this clue.');
            }
            if (clue.verificationStatus !== 'UNVERIFIED') {
              throw new RoomServiceError(
                409,
                'CLUE_ALREADY_VERIFIED',
                'Already-verified clues cannot be concealed.'
              );
            }
            const curIdx = ORDERED_GAME_PHASES.indexOf(game.phase);
            const untilPhase = ORDERED_GAME_PHASES[Math.min(curIdx + 1, ORDERED_GAME_PHASES.length - 1)];
            nextClues = game.clues.map((c) =>
              c.id === clue.id
                ? {
                    ...c,
                    concealedUntilPhase: untilPhase,
                    history: [
                      ...c.history,
                      {
                        type: 'CONCEAL' as const,
                        byPlayerId: player.id,
                        byDisplayName: player.displayName,
                        at: nowIso,
                        note: `Temporarily concealed through ${untilPhase}.`,
                      },
                    ],
                  }
                : c
            );
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Executive — Executive Seal',
              title: `Concealed: ${clue.title}`,
              detail: `Clue hidden from other suspects until after ${untilPhase}.`,
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_DETECTIVE': {
            if (typeof payload.clueId !== 'string') {
              throw new RoomServiceError(400, 'INVALID_INPUT', 'Select a clue to verify.');
            }
            const clue = game.clues.find((c) => c.id === payload.clueId);
            if (!clue) {
              throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
            }
            if (!canPlayerAccessClue(clue, player.id, game)) {
              throw new RoomServiceError(403, 'CLUE_ACCESS_DENIED', 'You cannot access this clue.');
            }
            if (isClueConcealed(clue, game.phase) && clue.ownerPlayerId !== player.id) {
              throw new RoomServiceError(409, 'CLUE_CONCEALED', 'This clue is currently concealed.');
            }
            if (clue.verificationStatus !== 'UNVERIFIED') {
              throw new RoomServiceError(
                409,
                'CLUE_ALREADY_VERIFIED',
                'This clue has already been verified.'
              );
            }
            if (clue.manipulatedByPlayerId === player.id) {
              throw new RoomServiceError(
                409,
                'SELF_ACTION_NOT_ALLOWED',
                'You cannot verify a clue you forged yourself.'
              );
            }
            const verifiedStatus =
              clue.authenticity === 'MANIPULATED'
                ? ('VERIFIED_MANIPULATED' as const)
                : ('VERIFIED_GENUINE' as const);
            const pts =
              clue.authenticity === 'MANIPULATED'
                ? SCORING_RULES.VERIFY_MANIPULATED_CLUE
                : SCORING_RULES.VERIFY_GENUINE_CLUE;
            addScore(
              nextProfile,
              pts,
              `Detective assay verified ${clue.authenticity.toLowerCase()} clue (${clue.title})`,
              nowIso
            );
            nextProfile.hasVerifiedCorrectly = true;

            nextClues = game.clues.map((c) =>
              c.id === clue.id
                ? {
                    ...c,
                    verificationStatus: verifiedStatus,
                    verifiedByPlayerId: player.id,
                    history: [
                      ...c.history,
                      {
                        type: 'VERIFY' as const,
                        byPlayerId: player.id,
                        byDisplayName: player.displayName,
                        at: nowIso,
                        note: `Forensic Assay confirmed: ${verifiedStatus}.`,
                      },
                    ],
                  }
                : c
            );
            break;
          }

          case 'THE_COLLECTOR': {
            nextProfile.investigationsRemaining += 1;
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Collector — Secret Passage',
              title: '+1 Bonus Investigation Action',
              detail: 'You unlocked one additional location investigation action for this match.',
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_INSIDER': {
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Insider — Staff Whisper',
              title: 'Private Witness Statement',
              detail: game.witnessStatement,
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_JOURNALIST': {
            if (!isValidJournalistQuestionId(payload.questionId)) {
              throw new RoomServiceError(
                400,
                'INVALID_INPUT',
                'Select one of the valid Press Inquiry questions.'
              );
            }
            const answer = buildJournalistAnswer(
              game,
              room.players,
              payload.questionId as JournalistQuestionId
            );
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Journalist — Press Inquiry',
              title: 'Confidential Source Answer',
              detail: answer,
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_HACKER': {
            nextProfile.privateIntel.push({
              id: makeId('intel'),
              source: 'The Hacker — Backdoor Override',
              title: 'Restricted Security Record',
              detail: game.securityRecordText,
              createdAt: nowIso,
            });
            break;
          }

          case 'THE_SOCIALITE': {
            if (typeof payload.clueId !== 'string' || typeof payload.targetPlayerId !== 'string') {
              throw new RoomServiceError(
                400,
                'INVALID_INPUT',
                'Select both a clue you own and a recipient suspect.'
              );
            }
            if (payload.targetPlayerId === player.id) {
              throw new RoomServiceError(
                400,
                'SELF_ACTION_NOT_ALLOWED',
                'You already hold this clue.'
              );
            }
            const target = room.players.find((p) => p.id === payload.targetPlayerId);
            if (!target) {
              throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Recipient suspect not found.');
            }
            const clue = game.clues.find((c) => c.id === payload.clueId);
            if (!clue) {
              throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
            }
            if (clue.ownerPlayerId !== player.id) {
              throw new RoomServiceError(
                403,
                'CLUE_ACCESS_DENIED',
                'You can only privately share clues you currently own.'
              );
            }
            if (isClueConcealed(clue, game.phase)) {
              throw new RoomServiceError(
                409,
                'CLUE_CONCEALED',
                'Concealed clues cannot be shared right now.'
              );
            }
            if (!clue.sharedWithPlayerIds.includes(target.id)) {
              nextClues = game.clues.map((c) =>
                c.id === clue.id
                  ? {
                      ...c,
                      sharedWithPlayerIds: [...c.sharedWithPlayerIds, target.id],
                      history: [
                        ...c.history,
                        {
                          type: 'PRIVATE_SHARE' as const,
                          byPlayerId: player.id,
                          byDisplayName: player.displayName,
                          toPlayerId: target.id,
                          toDisplayName: target.displayName,
                          at: nowIso,
                          note: `Privately shared copy with ${target.displayName} (Socialite kept ownership).`,
                        },
                      ],
                    }
                  : c
              );
            }
            nextProfile.hasSharedOrTransferred = true;
            break;
          }
        }

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextProfile,
            },
            clues: nextClues,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'ability',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async forgeEvidence(
    rawCode: unknown,
    sessionToken: string | null,
    clueId: unknown,
    alternativeIndex: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (typeof clueId !== 'string' || typeof alternativeIndex !== 'number' || !Number.isInteger(alternativeIndex)) {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'Valid clueId and server-approved alternativeIndex are required.'
      );
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          ['R2_MANIPULATION_TRADING'],
          'forge',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (profile.forgeryTokens <= 0) {
          throw new RoomServiceError(
            409,
            'NO_FORGERY_TOKENS',
            'You have already spent your forgery token for this match.'
          );
        }

        const clue = game.clues.find((c) => c.id === clueId);
        if (!clue) {
          throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
        }
        if (clue.ownerPlayerId !== player.id) {
          throw new RoomServiceError(
            403,
            'CLUE_ACCESS_DENIED',
            'You can only forge clues you currently own.'
          );
        }
        if (isClueConcealed(clue, game.phase)) {
          throw new RoomServiceError(409, 'CLUE_CONCEALED', 'Concealed clues cannot be altered.');
        }
        if (!clue.manipulable || clue.authenticity === 'MANIPULATED' || clue.verificationStatus !== 'UNVERIFIED') {
          throw new RoomServiceError(
            409,
            'CLUE_NOT_MANIPULABLE',
            'This clue cannot be forged (already verified or non-manipulable).'
          );
        }
        if (alternativeIndex < 0 || alternativeIndex >= clue.approvedAlternatives.length) {
          throw new RoomServiceError(
            400,
            'INVALID_INPUT',
            'Selected forgery option is out of bounds.'
          );
        }

        const nextText = clue.approvedAlternatives[alternativeIndex];
        const nextClues = game.clues.map((c) =>
          c.id === clue.id
            ? {
                ...c,
                currentText: nextText,
                authenticity: 'MANIPULATED' as const,
                manipulatedByPlayerId: player.id,
                manipulatedAt: nowIso,
                history: [
                  ...c.history,
                  {
                    type: 'MANIPULATE' as const,
                    byPlayerId: player.id,
                    byDisplayName: player.displayName,
                    at: nowIso,
                    note: 'Evidence wording altered using forgery token (original preserved).',
                  },
                ],
              }
            : c
        );

        const nextProfile: StoredPlayerGameProfile = {
          ...profile,
          forgeryTokens: profile.forgeryTokens - 1,
        };

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextProfile,
            },
            clues: nextClues,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'forge',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async verifyEvidence(
    rawCode: unknown,
    sessionToken: string | null,
    clueId: unknown,
    claimedAuthenticity: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (
      typeof clueId !== 'string' ||
      (claimedAuthenticity !== 'GENUINE' && claimedAuthenticity !== 'MANIPULATED')
    ) {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'Valid clueId and claimedAuthenticity (GENUINE or MANIPULATED) are required.'
      );
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          [
            'R1_INVESTIGATION',
            'R1_DISCUSSION',
            'R2_INVESTIGATION',
            'R2_MANIPULATION_TRADING',
            'R2_DISCUSSION',
            'R3_ACCUSATIONS',
          ],
          'verify',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (profile.verificationsRemaining <= 0) {
          throw new RoomServiceError(
            409,
            'NO_ACTIONS_REMAINING',
            'You have no forensic verifications remaining this match.'
          );
        }

        const clue = game.clues.find((c) => c.id === clueId);
        if (!clue) {
          throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
        }
        if (!canPlayerAccessClue(clue, player.id, game)) {
          throw new RoomServiceError(403, 'CLUE_ACCESS_DENIED', 'You cannot access this clue.');
        }
        if (isClueConcealed(clue, game.phase)) {
          throw new RoomServiceError(
            409,
            'CLUE_CONCEALED',
            'This clue is temporarily concealed and cannot be verified.'
          );
        }
        if (clue.verificationStatus !== 'UNVERIFIED') {
          throw new RoomServiceError(
            409,
            'CLUE_ALREADY_VERIFIED',
            'This clue has already been verified.'
          );
        }
        if (clue.manipulatedByPlayerId === player.id) {
          throw new RoomServiceError(
            409,
            'SELF_ACTION_NOT_ALLOWED',
            'You cannot verify a clue you forged yourself.'
          );
        }

        const verifiedStatus =
          clue.authenticity === 'MANIPULATED'
            ? ('VERIFIED_MANIPULATED' as const)
            : ('VERIFIED_GENUINE' as const);

        const nextProfile: StoredPlayerGameProfile = {
          ...profile,
          verificationsRemaining: profile.verificationsRemaining - 1,
          scoreBreakdown: [...profile.scoreBreakdown],
        };

        const isCorrectCall = (claimedAuthenticity as ClueAuthenticity) === clue.authenticity;
        if (isCorrectCall) {
          const pts =
            clue.authenticity === 'MANIPULATED'
              ? SCORING_RULES.VERIFY_MANIPULATED_CLUE
              : SCORING_RULES.VERIFY_GENUINE_CLUE;
          addScore(
            nextProfile,
            pts,
            `Correctly verified ${clue.authenticity.toLowerCase()} clue (${clue.title})`,
            nowIso
          );
          nextProfile.hasVerifiedCorrectly = true;
        }

        const nextClues = game.clues.map((c) =>
          c.id === clue.id
            ? {
                ...c,
                verificationStatus: verifiedStatus,
                verifiedByPlayerId: player.id,
                history: [
                  ...c.history,
                  {
                    type: 'VERIFY' as const,
                    byPlayerId: player.id,
                    byDisplayName: player.displayName,
                    at: nowIso,
                    note: `Verified as ${verifiedStatus}.`,
                  },
                ],
              }
            : c
        );

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextProfile,
            },
            clues: nextClues,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'verify',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async challengeAlibi(
    rawCode: unknown,
    sessionToken: string | null,
    targetPlayerId: unknown,
    supportingClueId: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (typeof targetPlayerId !== 'string' || typeof supportingClueId !== 'string') {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'Valid targetPlayerId and supportingClueId are required.'
      );
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          [
            'R1_INVESTIGATION',
            'R1_DISCUSSION',
            'R2_INVESTIGATION',
            'R2_MANIPULATION_TRADING',
            'R2_DISCUSSION',
            'R3_ACCUSATIONS',
          ],
          'challenge_alibi',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (targetPlayerId === player.id) {
          throw new RoomServiceError(
            400,
            'SELF_ACTION_NOT_ALLOWED',
            'You cannot challenge your own alibi.'
          );
        }

        if (profile.alibiChallengesRemaining <= 0) {
          throw new RoomServiceError(
            409,
            'NO_ACTIONS_REMAINING',
            'You have no alibi challenges remaining.'
          );
        }

        if (profile.challengedTargets.includes(targetPlayerId)) {
          throw new RoomServiceError(
            409,
            'ALIBI_ALREADY_CHALLENGED',
            'You have already challenged this suspect’s alibi.'
          );
        }

        const targetProfile = game.profilesByPlayerId[targetPlayerId];
        if (!targetProfile) {
          throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Target suspect not found.');
        }

        const clue = game.clues.find((c) => c.id === supportingClueId);
        if (!clue) {
          throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Supporting clue not found.');
        }
        if (!canPlayerAccessClue(clue, player.id, game)) {
          throw new RoomServiceError(403, 'CLUE_ACCESS_DENIED', 'You cannot access this clue.');
        }
        if (isClueConcealed(clue, game.phase)) {
          throw new RoomServiceError(409, 'CLUE_CONCEALED', 'Concealed clue cannot be cited.');
        }

        const isCorrectChallenge =
          targetProfile.alibi.truthfulness === 'FABRICATED' &&
          clue.authenticity === 'GENUINE' &&
          clue.contradictsPlayerId === targetPlayerId;

        const nextChallengerProfile: StoredPlayerGameProfile = {
          ...profile,
          alibiChallengesRemaining: profile.alibiChallengesRemaining - 1,
          challengedTargets: [...profile.challengedTargets, targetPlayerId],
          hasChallengedFalseAlibi: profile.hasChallengedFalseAlibi || isCorrectChallenge,
          scoreBreakdown: [...profile.scoreBreakdown],
        };

        if (isCorrectChallenge) {
          addScore(
            nextChallengerProfile,
            SCORING_RULES.CHALLENGE_FALSE_ALIBI_CORRECT,
            `Correctly challenged ${targetProfile.alibi.displayName}'s false alibi`,
            nowIso
          );
        } else {
          addScore(
            nextChallengerProfile,
            SCORING_RULES.CHALLENGE_ALIBI_INCORRECT,
            `Incorrect alibi challenge against ${targetProfile.alibi.displayName}`,
            nowIso
          );
        }

        const nextTargetProfile: StoredPlayerGameProfile = {
          ...targetProfile,
          alibi: {
            ...targetProfile.alibi,
            challengedByPlayerIds: [...targetProfile.alibi.challengedByPlayerIds, player.id],
            confirmedFalse: targetProfile.alibi.confirmedFalse || isCorrectChallenge,
          },
        };

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextChallengerProfile,
              [targetPlayerId]: nextTargetProfile,
            },
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'challenge_alibi',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async transferEvidence(
    rawCode: unknown,
    sessionToken: string | null,
    clueId: unknown,
    recipientPlayerId: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (typeof clueId !== 'string' || typeof recipientPlayerId !== 'string') {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'Valid clueId and recipientPlayerId are required.'
      );
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, profile, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          ['R1_DISCUSSION', 'R2_MANIPULATION_TRADING', 'R2_DISCUSSION'],
          'transfer',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (recipientPlayerId === player.id) {
          throw new RoomServiceError(
            400,
            'SELF_ACTION_NOT_ALLOWED',
            'You already own this clue.'
          );
        }

        const recipient = room.players.find((p) => p.id === recipientPlayerId);
        if (!recipient) {
          throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Recipient suspect not found.');
        }

        const clue = game.clues.find((c) => c.id === clueId);
        if (!clue) {
          throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Clue not found.');
        }
        if (clue.ownerPlayerId !== player.id) {
          throw new RoomServiceError(
            403,
            'CLUE_ACCESS_DENIED',
            'You can only transfer clues you currently own.'
          );
        }
        if (isClueConcealed(clue, game.phase)) {
          throw new RoomServiceError(
            409,
            'CLUE_CONCEALED',
            'Concealed clues cannot be transferred right now.'
          );
        }

        const nextClues = game.clues.map((c) =>
          c.id === clue.id
            ? {
                ...c,
                ownerPlayerId: recipient.id,
                sharedWithPlayerIds: c.sharedWithPlayerIds.filter((id) => id !== player.id),
                history: [
                  ...c.history,
                  {
                    type: 'TRANSFER' as const,
                    byPlayerId: player.id,
                    byDisplayName: player.displayName,
                    toPlayerId: recipient.id,
                    toDisplayName: recipient.displayName,
                    at: nowIso,
                    note: `Ownership transferred directly from ${player.displayName} to ${recipient.displayName}.`,
                  },
                ],
              }
            : c
        );

        const nextProfile: StoredPlayerGameProfile = {
          ...profile,
          hasSharedOrTransferred: true,
        };

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            profilesByPlayerId: {
              ...game.profilesByPlayerId,
              [player.id]: nextProfile,
            },
            clues: nextClues,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'transfer',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async sendChatMessage(
    rawCode: unknown,
    sessionToken: string | null,
    rawText: unknown,
    rawRecipientPlayerId?: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    const textCheck = sanitizeShortText(rawText, 1, 300, 'Chat message');
    if (!textCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', textCheck.message);
    }

    const recipientId =
      typeof rawRecipientPlayerId === 'string' && rawRecipientPlayerId.trim().length > 0
        ? rawRecipientPlayerId.trim()
        : null;

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          null,
          'chat',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        let nextPublicMessages = game.publicMessages;
        let nextPrivateMessages = game.privateMessages;

        if (recipientId) {
          if (recipientId === player.id) {
            throw new RoomServiceError(
              400,
              'SELF_ACTION_NOT_ALLOWED',
              'You cannot send a private whisper to yourself.'
            );
          }
          const recipient = room.players.find((p) => p.id === recipientId);
          if (!recipient) {
            throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Recipient suspect not found.');
          }
          nextPrivateMessages = [
            ...game.privateMessages,
            {
              id: makeId('pmsg'),
              senderId: player.id,
              senderName: player.displayName,
              recipientId: recipient.id,
              recipientName: recipient.displayName,
              text: textCheck.value,
              sentAt: nowIso,
            },
          ].slice(-MAX_PRIVATE_MESSAGES);
        } else {
          nextPublicMessages = [
            ...game.publicMessages,
            {
              id: makeId('msg'),
              senderId: player.id,
              senderName: player.displayName,
              text: textCheck.value,
              sentAt: nowIso,
            },
          ].slice(-MAX_PUBLIC_MESSAGES);
        }

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            publicMessages: nextPublicMessages,
            privateMessages: nextPrivateMessages,
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'chat',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async submitAccusation(
    rawCode: unknown,
    sessionToken: string | null,
    targetPlayerId: unknown,
    supportingClueId: unknown,
    rawStatement: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (typeof targetPlayerId !== 'string') {
      throw new RoomServiceError(400, 'INVALID_INPUT', 'Select a suspected culprit.');
    }
    const stmtCheck = sanitizeShortText(rawStatement, 5, 240, 'Accusation statement');
    if (!stmtCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', stmtCheck.message);
    }

    const clueId =
      typeof supportingClueId === 'string' && supportingClueId.trim().length > 0
        ? supportingClueId.trim()
        : null;

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          ['R3_ACCUSATIONS'],
          'accuse',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (targetPlayerId === player.id) {
          throw new RoomServiceError(
            400,
            'SELF_ACTION_NOT_ALLOWED',
            'You cannot formally accuse yourself.'
          );
        }
        const target = room.players.find((p) => p.id === targetPlayerId);
        if (!target) {
          throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Accused suspect not found.');
        }

        const myCount = game.accusations.filter((a) => a.accuserId === player.id).length;
        if (myCount >= 2) {
          throw new RoomServiceError(
            409,
            'NO_ACTIONS_REMAINING',
            'You can publish at most 2 formal accusations.'
          );
        }

        let clueTitle: string | null = null;
        if (clueId) {
          const clue = game.clues.find((c) => c.id === clueId);
          if (!clue) {
            throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Supporting clue not found.');
          }
          if (!canPlayerAccessClue(clue, player.id, game)) {
            throw new RoomServiceError(
              403,
              'CLUE_ACCESS_DENIED',
              'You cannot cite a private clue you do not have access to.'
            );
          }
          if (isClueConcealed(clue, game.phase)) {
            throw new RoomServiceError(409, 'CLUE_CONCEALED', 'Concealed clues cannot be cited.');
          }
          clueTitle = clue.title;
        }

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            accusations: [
              ...game.accusations,
              {
                id: makeId('acc'),
                accuserId: player.id,
                accuserName: player.displayName,
                targetPlayerId: target.id,
                targetDisplayName: target.displayName,
                supportingClueId: clueId,
                supportingClueTitle: clueTitle,
                statement: stmtCheck.value,
                createdAt: nowIso,
              },
            ],
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'accuse',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async submitVote(
    rawCode: unknown,
    sessionToken: string | null,
    suspectedPlayerId: unknown,
    rawSupportingClueIds: unknown,
    rawExplanation: unknown,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (typeof suspectedPlayerId !== 'string') {
      throw new RoomServiceError(400, 'INVALID_INPUT', 'Select a suspected culprit to vote for.');
    }
    const expCheck = sanitizeShortText(rawExplanation, 5, 240, 'Vote explanation');
    if (!expCheck.ok) {
      throw new RoomServiceError(400, 'INVALID_INPUT', expCheck.message);
    }

    if (!Array.isArray(rawSupportingClueIds)) {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'supportingClueIds must be an array of up to 2 clue IDs.'
      );
    }
    const uniqueClueIds = Array.from(
      new Set(rawSupportingClueIds.filter((x): x is string => typeof x === 'string' && x.length > 0))
    );
    if (uniqueClueIds.length > 2) {
      throw new RoomServiceError(
        400,
        'INVALID_INPUT',
        'You may attach at most 2 supporting clues to your ballot.'
      );
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const { player, game, replay } = this.requireAuthInActiveGame(
          room,
          sessionToken,
          ['R3_VOTING'],
          'vote',
          requestId
        );
        if (replay) return { nextRoom: null, result: replay };

        if (game.ballotsByPlayerId[player.id]) {
          throw new RoomServiceError(
            409,
            'BALLOT_ALREADY_LOCKED',
            'Your final ballot is already locked and cannot be changed.'
          );
        }

        if (suspectedPlayerId === player.id) {
          throw new RoomServiceError(
            400,
            'SELF_ACTION_NOT_ALLOWED',
            'You cannot cast your final ballot against yourself.'
          );
        }
        const target = room.players.find((p) => p.id === suspectedPlayerId);
        if (!target) {
          throw new RoomServiceError(404, 'TARGET_NOT_FOUND', 'Suspected player not found.');
        }

        for (const cid of uniqueClueIds) {
          const clue = game.clues.find((c) => c.id === cid);
          if (!clue) {
            throw new RoomServiceError(404, 'CLUE_NOT_FOUND', 'Supporting clue not found.');
          }
          if (!canPlayerAccessClue(clue, player.id, game)) {
            throw new RoomServiceError(
              403,
              'CLUE_ACCESS_DENIED',
              'You cannot cite a clue you do not have access to.'
            );
          }
          if (isClueConcealed(clue, game.phase)) {
            throw new RoomServiceError(409, 'CLUE_CONCEALED', 'Concealed clues cannot be cited.');
          }
        }

        const nextRoom: StoredRoom = {
          ...room,
          updatedAt: nowIso,
          version: room.version + 1,
          players: room.players.map((p) =>
            p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
          ),
          game: {
            ...game,
            ballotsByPlayerId: {
              ...game.ballotsByPlayerId,
              [player.id]: {
                suspectedPlayerId: target.id,
                supportingClueIds: uniqueClueIds,
                explanation: expCheck.value,
                lockedAt: nowIso,
              },
            },
          },
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'vote',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async reconnect(
    rawCode: unknown,
    sessionToken: string | null,
    requestId?: string | null
  ): Promise<RoomMutationResponse> {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }

    return this.mutateRoomWithRetry<RoomMutationResponse>(
      String(rawCode ?? ''),
      (room, nowIso, nowMs) => {
        const player = findPlayerByToken(room, sessionToken);
        if (!player) {
          throw new RoomServiceError(
            403,
            'PLAYER_NOT_IN_ROOM',
            'Your guest session was not found in this room.'
          );
        }

        if (requestId) {
          const prior = room.recentRequests.find(
            (r) => r.key === requestId && r.action === 'reconnect' && r.playerId === player.id
          );
          if (prior) {
            return {
              nextRoom: null,
              result: {
                room: projectPublicRoomState(room, player.id, nowMs),
                playerState: projectPrivatePlayerState(room, player.id) ?? undefined,
                idempotentReplay: true,
              },
            };
          }
        }

        const nextPlayers = room.players.map((p) =>
          p.id === player.id ? { ...p, lastSeenAt: nowIso } : p
        );

        const nextRoom: StoredRoom = {
          ...room,
          players: nextPlayers,
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'reconnect',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: {
            room: projectPublicRoomState(nextRoom, player.id, nowMs),
            playerState: projectPrivatePlayerState(nextRoom, player.id) ?? undefined,
          },
        };
      }
    );
  }

  public async leaveRoom(
    rawCode: unknown,
    sessionToken: string | null,
    requestId?: string | null
  ): Promise<{ ok: boolean; idempotentReplay?: boolean }> {
    if (!sessionToken) {
      throw new RoomServiceError(401, 'UNAUTHORIZED', 'A valid guest session token is required.');
    }

    return this.mutateRoomWithRetry<{ ok: boolean; idempotentReplay?: boolean }>(
      String(rawCode ?? ''),
      (room, nowIso) => {
        const player = findPlayerByToken(room, sessionToken);
        if (!player) {
          if (requestId) {
            const prior = room.recentRequests.find(
              (r) => r.key === requestId && r.action === 'leave'
            );
            if (prior) {
              return {
                nextRoom: null,
                result: { ok: true, idempotentReplay: true },
              };
            }
          }
          throw new RoomServiceError(
            403,
            'PLAYER_NOT_IN_ROOM',
            'Your session is not part of this room.'
          );
        }

        if (room.status !== 'LOBBY') {
          throw new RoomServiceError(
            409,
            'ROOM_ALREADY_STARTED',
            'Cannot leave lobby after the mystery has started.'
          );
        }

        const remainingPlayers = room.players.filter((p) => p.id !== player.id);
        if (remainingPlayers.length === 0) {
          return {
            nextRoom: null,
            deleteRoom: true,
            result: { ok: true },
          };
        }

        const nextHostId =
          room.hostPlayerId === player.id ? remainingPlayers[0].id : room.hostPlayerId;

        const nextRoom: StoredRoom = {
          ...room,
          hostPlayerId: nextHostId,
          updatedAt: nowIso,
          version: room.version + 1,
          players: remainingPlayers,
          recentRequests: requestId
            ? recordRequest(room.recentRequests, {
                key: requestId,
                action: 'leave',
                playerId: player.id,
                createdAt: nowIso,
              })
            : room.recentRequests,
        };

        return {
          nextRoom,
          result: { ok: true },
        };
      }
    );
  }
}

export function mapServiceErrorToStatusAndBody(err: unknown): {
  status: number;
  code: ErrorCode;
  message: string;
} {
  if (err instanceof RoomServiceError || err instanceof GameRuleError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
    };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected server error occurred.',
  };
}
