export const MIN_PLAYERS_TO_START = 4;
export const MAX_PLAYERS_PER_ROOM = 8;
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PLAYER_CONNECTED_WINDOW_MS = 12_000;
export const POLL_INTERVAL_MS = 1_500;

export type RoomStatus = 'LOBBY' | 'STARTED';

export type GamePhase =
  | 'PRIVATE_REVEAL'
  | 'R1_INVESTIGATION'
  | 'R1_DISCUSSION'
  | 'R2_INVESTIGATION'
  | 'R2_MANIPULATION_TRADING'
  | 'R2_DISCUSSION'
  | 'R3_ACCUSATIONS'
  | 'R3_VOTING'
  | 'R3_RESULTS'
  | 'RESULTS'
  | 'COMPLETED';

export const ORDERED_GAME_PHASES: readonly GamePhase[] = [
  'PRIVATE_REVEAL',
  'R1_INVESTIGATION',
  'R1_DISCUSSION',
  'R2_INVESTIGATION',
  'R2_MANIPULATION_TRADING',
  'R2_DISCUSSION',
  'R3_ACCUSATIONS',
  'R3_VOTING',
  'R3_RESULTS',
  'RESULTS',
  'COMPLETED',
] as const;

export const PHASE_DURATION_MS: Record<Exclude<GamePhase, 'COMPLETED'>, number> = {
  PRIVATE_REVEAL: 60_000,
  R1_INVESTIGATION: 180_000,
  R1_DISCUSSION: 120_000,
  R2_INVESTIGATION: 120_000,
  R2_MANIPULATION_TRADING: 120_000,
  R2_DISCUSSION: 120_000,
  R3_ACCUSATIONS: 120_000,
  R3_VOTING: 120_000,
  R3_RESULTS: 60_000,
  RESULTS: 60_000,
};

export const PHASE_LABELS: Record<GamePhase, string> = {
  PRIVATE_REVEAL: 'Private Dossier Reveal',
  R1_INVESTIGATION: 'Round 1: Investigation',
  R1_DISCUSSION: 'Round 1: Parlor Discussion',
  R2_INVESTIGATION: 'Round 2: Investigation',
  R2_MANIPULATION_TRADING: 'Round 2: Manipulation & Trading',
  R2_DISCUSSION: 'Round 2: Parlor Discussion',
  R3_ACCUSATIONS: 'Round 3: Formal Accusations',
  R3_VOTING: 'Round 3: Sealed Voting',
  R3_RESULTS: 'Round 3: Verdict Reveal',
  RESULTS: 'Final Results & Scoreboard',
  COMPLETED: 'Case Closed',
};

export type CharacterRole =
  | 'THE_HEIR'
  | 'THE_EXECUTIVE'
  | 'THE_DETECTIVE'
  | 'THE_COLLECTOR'
  | 'THE_INSIDER'
  | 'THE_JOURNALIST'
  | 'THE_HACKER'
  | 'THE_SOCIALITE';

export const ORDERED_CHARACTER_ROLES: readonly CharacterRole[] = [
  'THE_HEIR',
  'THE_EXECUTIVE',
  'THE_DETECTIVE',
  'THE_COLLECTOR',
  'THE_INSIDER',
  'THE_JOURNALIST',
  'THE_HACKER',
  'THE_SOCIALITE',
] as const;

export interface CharacterMeta {
  role: CharacterRole;
  name: string;
  title: string;
  abilityName: string;
  abilityDescription: string;
}

export const CHARACTER_CATALOG: Record<CharacterRole, CharacterMeta> = {
  THE_HEIR: {
    role: 'THE_HEIR',
    name: 'The Heir',
    title: 'Estate Scion',
    abilityName: 'Audit Trails',
    abilityDescription: "Inspect one player's public investigation history.",
  },
  THE_EXECUTIVE: {
    role: 'THE_EXECUTIVE',
    name: 'The Executive',
    title: 'Managing Director',
    abilityName: 'Executive Seal',
    abilityDescription: 'Temporarily conceal one eligible clue from other suspects.',
  },
  THE_DETECTIVE: {
    role: 'THE_DETECTIVE',
    name: 'The Detective',
    title: 'Private Investigator',
    abilityName: 'Forensic Assay',
    abilityDescription: 'Authoritatively verify one clue without spending standard verifications.',
  },
  THE_COLLECTOR: {
    role: 'THE_COLLECTOR',
    name: 'The Collector',
    title: 'Antiquities Patron',
    abilityName: 'Secret Passage',
    abilityDescription: 'Gain one additional location investigation action this match.',
  },
  THE_INSIDER: {
    role: 'THE_INSIDER',
    name: 'The Insider',
    title: 'Household Confidant',
    abilityName: 'Staff Whisper',
    abilityDescription: 'Receive one private, match-specific witness statement.',
  },
  THE_JOURNALIST: {
    role: 'THE_JOURNALIST',
    name: 'The Journalist',
    title: 'Investigative Reporter',
    abilityName: 'Press Inquiry',
    abilityDescription: 'Ask one system-generated question and receive a private truthful answer.',
  },
  THE_HACKER: {
    role: 'THE_HACKER',
    name: 'The Hacker',
    title: 'Security Architect',
    abilityName: 'Backdoor Override',
    abilityDescription: 'Access one additional private Security Room access log.',
  },
  THE_SOCIALITE: {
    role: 'THE_SOCIALITE',
    name: 'The Socialite',
    title: 'High-Society Hostess',
    abilityName: 'Whispered Copy',
    abilityDescription: 'Privately share one clue with another player while keeping ownership.',
  },
};

export type LocationId =
  | 'GRAND_HALL'
  | 'PRIVATE_LIBRARY'
  | 'SECURITY_ROOM'
  | 'WINE_CELLAR'
  | 'OWNERS_OFFICE'
  | 'BALLROOM';

export interface MansionLocation {
  id: LocationId;
  name: string;
  wing: string;
  description: string;
}

export const MANSION_LOCATIONS: readonly MansionLocation[] = [
  {
    id: 'GRAND_HALL',
    name: 'Grand Hall',
    wing: 'Central Atrium',
    description: 'Marble staircase, chandelier gallery, and guest coat check.',
  },
  {
    id: 'PRIVATE_LIBRARY',
    name: 'Private Library',
    wing: 'West Wing',
    description: 'Floor-to-ceiling mahogany shelves, rare manuscripts, and fireplace.',
  },
  {
    id: 'SECURITY_ROOM',
    name: 'Security Room',
    wing: 'Lower Mezzanine',
    description: 'Keycard terminals, CCTV archive servers, and motion logs.',
  },
  {
    id: 'WINE_CELLAR',
    name: 'Wine Cellar',
    wing: 'Sub-Level',
    description: 'Climate-locked vintage racks and service corridor stairs.',
  },
  {
    id: 'OWNERS_OFFICE',
    name: "Owner's Office",
    wing: 'Upper Study',
    description: 'Wall safe, mahogany desk, and private financial ledgers.',
  },
  {
    id: 'BALLROOM',
    name: 'Ballroom',
    wing: 'East Wing',
    description: 'Balcony terrace, grand piano, and champagne reception tables.',
  },
] as const;

export const SCORING_RULES = {
  DISCOVER_GENUINE_CLUE: 10,
  VERIFY_MANIPULATED_CLUE: 15,
  VERIFY_GENUINE_CLUE: 5,
  CHALLENGE_FALSE_ALIBI_CORRECT: 10,
  CHALLENGE_ALIBI_INCORRECT: -5,
  COMPLETE_SECRET_OBJECTIVE: 25,
  SUCCESSFUL_DECEPTION: 15,
  FINAL_ACCUSATION_CORRECT: 40,
  CORRECT_SUPPORTING_CLUE: 10,
  FINAL_ACCUSATION_INCORRECT: -10,
  DEFEND_SUPPORTED_ACCUSATION: 15,
  CULPRIT_ESCAPES_VERDICT: 30,
} as const;

export type ClueAuthenticity = 'GENUINE' | 'MANIPULATED';
export type ClueVerificationStatus =
  | 'UNVERIFIED'
  | 'VERIFIED_GENUINE'
  | 'VERIFIED_MANIPULATED';

export type AlibiTruthfulness = 'FABRICATED' | 'TRUTHFUL' | 'INCOMPLETE';

export interface ClueHistoryEvent {
  type: 'DISCOVER' | 'MANIPULATE' | 'VERIFY' | 'TRANSFER' | 'PRIVATE_SHARE' | 'CONCEAL';
  byPlayerId: string;
  byDisplayName: string;
  toPlayerId?: string;
  toDisplayName?: string;
  at: string;
  note: string;
}

export interface PublicAlibi {
  playerId: string;
  displayName: string;
  statement: string;
  timeWindow: string;
  locationClaim: LocationId;
  challengedByPlayerIds: string[];
  confirmedFalse: boolean;
}

export interface PrivateAlibi extends PublicAlibi {
  truthfulness: AlibiTruthfulness;
}

export interface PublicInvestigationEntry {
  playerId: string;
  displayName: string;
  location: LocationId;
  round: 1 | 2;
  at: string;
}

export interface PublicClueSummary {
  id: string;
  location: LocationId;
  title: string;
  currentText: string;
  verificationStatus: ClueVerificationStatus;
  ownerPlayerId: string | null;
  ownerDisplayName: string | null;
  isConcealed: boolean;
  history: ClueHistoryEvent[];
}

export interface PrivateClueView {
  id: string;
  location: LocationId;
  title: string;
  originalText: string | null;
  currentText: string;
  authenticity: ClueAuthenticity | 'UNVERIFIED_UNKNOWN';
  verificationStatus: ClueVerificationStatus;
  manipulable: boolean;
  approvedAlternatives: string[];
  ownerPlayerId: string | null;
  sharedWithPlayerIds: string[];
  isOwnedByViewer: boolean;
  isSharedWithViewer: boolean;
  isConcealed: boolean;
  concealedUntilPhase: GamePhase | null;
  manipulatedByPlayerId: string | null;
  manipulatedAt: string | null;
  verifiedByPlayerId: string | null;
  history: ClueHistoryEvent[];
}

export interface PublicChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: string;
}

export interface PrivateChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  text: string;
  sentAt: string;
}

export interface PublicAccusation {
  id: string;
  accuserId: string;
  accuserName: string;
  targetPlayerId: string;
  targetDisplayName: string;
  supportingClueId: string | null;
  supportingClueTitle: string | null;
  statement: string;
  createdAt: string;
}

export interface PublicBallotReveal {
  voterId: string;
  voterName: string;
  suspectedPlayerId: string;
  suspectedDisplayName: string;
  supportingClueIds: string[];
  explanation: string;
  lockedAt: string;
}

export interface PrivateBallotView {
  suspectedPlayerId: string;
  supportingClueIds: string[];
  explanation: string;
  lockedAt: string;
}

export interface ScoreBreakdownItem {
  reason: string;
  points: number;
  at: string;
}

export interface PublicScoreEntry {
  playerId: string;
  displayName: string;
  score: number;
  characterRole?: CharacterRole;
  characterName?: string;
  isCulprit?: boolean;
  objectiveCompleted?: boolean;
  breakdown?: ScoreBreakdownItem[];
}

export interface PublicResolutionSummary {
  resolvedAt: string;
  culpritPlayerId: string;
  culpritDisplayName: string;
  culpritCharacterName: string;
  collectiveAccusedPlayerId: string | null;
  collectiveAccusedDisplayName: string | null;
  verdictOutcome: 'CULPRIT_CAUGHT' | 'INNOCENT_ACCUSED' | 'NO_CONSENSUS_TIED';
  winnerPlayerIds: string[];
  winnerDisplayNames: string[];
  voteCounts: Record<string, number>;
  ballots: PublicBallotReveal[];
  crimeScene: LocationId;
  crimeWindow: string;
  stolenArtifact: string;
}

export interface PrivateIntelEntry {
  id: string;
  source: string;
  title: string;
  detail: string;
  createdAt: string;
}

export type JournalistQuestionId =
  | 'TAMPERED_LOCATION'
  | 'CRIME_SCENE_CHECK'
  | 'FABRICATED_ALIBI_CHECK';

export interface JournalistQuestionOption {
  id: JournalistQuestionId;
  prompt: string;
}

export const JOURNALIST_QUESTIONS: readonly JournalistQuestionOption[] = [
  {
    id: 'TAMPERED_LOCATION',
    prompt: 'Which mansion location currently holds tampered evidence (or is tampering absent)?',
  },
  {
    id: 'CRIME_SCENE_CHECK',
    prompt: 'Which wing and time window align with the main crime incident?',
  },
  {
    id: 'FABRICATED_ALIBI_CHECK',
    prompt: 'Which location claim in a suspect alibi contradicts security timestamps?',
  },
] as const;

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_ROOM_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_ALREADY_STARTED'
  | 'NOT_ENOUGH_READY_PLAYERS'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN_HOST_ONLY'
  | 'PLAYER_NOT_IN_ROOM'
  | 'DUPLICATE_DISPLAY_NAME'
  | 'CONFLICT_RETRY_EXHAUSTED'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL_ERROR'
  | 'INVALID_PHASE'
  | 'NO_ACTIONS_REMAINING'
  | 'LOCATION_EXHAUSTED'
  | 'ABILITY_ALREADY_USED'
  | 'CLUE_NOT_FOUND'
  | 'CLUE_ACCESS_DENIED'
  | 'CLUE_CONCEALED'
  | 'CLUE_NOT_MANIPULABLE'
  | 'CLUE_ALREADY_VERIFIED'
  | 'NO_FORGERY_TOKENS'
  | 'SELF_ACTION_NOT_ALLOWED'
  | 'ALIBI_ALREADY_CHALLENGED'
  | 'BALLOT_ALREADY_LOCKED'
  | 'TARGET_NOT_FOUND';

export interface PublicPlayer {
  id: string;
  displayName: string;
  isHost: boolean;
  isBot: boolean;
  isReady: boolean;
  isConnected: boolean;
  joinedAt: string;
  lastSeenAt: string;
  score: number;
  hasVoted: boolean;
}

export interface ViewerContext {
  playerId: string;
  displayName: string;
  isHost: boolean;
  isReady: boolean;
}

export interface PublicGameView {
  phase: GamePhase;
  phaseLabel: string;
  phaseStartedAt: string;
  phaseEndsAt: string | null;
  matchStartedAt: string;
  crimeWindow: string;
  stolenArtifact: string;
  locations: readonly MansionLocation[];
  locationClueCounts: Record<LocationId, number>;
  alibis: PublicAlibi[];
  publicClues: PublicClueSummary[];
  investigationHistory: PublicInvestigationEntry[];
  publicMessages: PublicChatMessage[];
  accusations: PublicAccusation[];
  scores: PublicScoreEntry[];
  resolution: PublicResolutionSummary | null;
}

export interface PublicRoomState {
  code: string;
  status: RoomStatus;
  isSoloMatch: boolean;
  hostPlayerId: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  version: number;
  minPlayers: number;
  maxPlayers: number;
  readyCount: number;
  canStart: boolean;
  players: PublicPlayer[];
  viewer: ViewerContext | null;
  game: PublicGameView | null;
}

export interface PrivatePlayerState {
  roomCode: string;
  playerId: string;
  displayName: string;
  characterRole: CharacterRole;
  characterMeta: CharacterMeta;
  isCulprit: boolean;
  secretObjectiveText: string;
  objectiveCompleted: boolean;
  alibi: PrivateAlibi;
  abilityUsed: boolean;
  investigationsRemaining: number;
  forgeryTokens: number;
  verificationsRemaining: number;
  alibiChallengesRemaining: number;
  score: number;
  scoreBreakdown: ScoreBreakdownItem[];
  privateClues: PrivateClueView[];
  privateMessages: PrivateChatMessage[];
  privateIntel: PrivateIntelEntry[];
  ballot: PrivateBallotView | null;
}

export interface AuthSessionPayload {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  displayName: string;
}

export interface RoomMutationResponse {
  room: PublicRoomState;
  playerState?: PrivatePlayerState;
  session?: AuthSessionPayload;
  idempotentReplay?: boolean;
}

export interface ApiErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
  };
}
