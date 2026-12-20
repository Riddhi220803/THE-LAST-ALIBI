import { randomBytes, randomInt } from 'node:crypto';
import {
  MANSION_LOCATIONS,
  ORDERED_CHARACTER_ROLES,
  PHASE_DURATION_MS,
  type AlibiTruthfulness,
  type CharacterRole,
  type LocationId,
  type PrivateAlibi,
} from '../../src/shared/types';

export type ObjectiveType =
  | 'CULPRIT_MISDIRECTION'
  | 'DISCOVER_TWO_GENUINE'
  | 'VERIFY_ONE_CLUE'
  | 'CHALLENGE_FALSE_ALIBI'
  | 'SHARE_OR_TRANSFER_CLUE'
  | 'ACCUSE_TRUE_CULPRIT'
  | 'INVESTIGATE_KEY_WINGS'
  | 'HOLD_TWO_GENUINE_AT_END';

export interface StoredClue {
  id: string;
  location: LocationId;
  title: string;
  originalText: string;
  currentText: string;
  authenticity: 'GENUINE' | 'MANIPULATED';
  verificationStatus: 'UNVERIFIED' | 'VERIFIED_GENUINE' | 'VERIFIED_MANIPULATED';
  manipulable: boolean;
  approvedAlternatives: string[];
  contradictsPlayerId: string | null;
  discoveredByPlayerId: string | null;
  ownerPlayerId: string | null;
  sharedWithPlayerIds: string[];
  concealedUntilPhase: string | null;
  manipulatedByPlayerId: string | null;
  manipulatedAt: string | null;
  verifiedByPlayerId: string | null;
  history: Array<{
    type: 'DISCOVER' | 'MANIPULATE' | 'VERIFY' | 'TRANSFER' | 'PRIVATE_SHARE' | 'CONCEAL';
    byPlayerId: string;
    byDisplayName: string;
    toPlayerId?: string;
    toDisplayName?: string;
    at: string;
    note: string;
  }>;
}

export interface StoredPlayerGameProfile {
  characterRole: CharacterRole;
  isCulprit: boolean;
  objectiveType: ObjectiveType;
  secretObjectiveText: string;
  objectiveCompleted: boolean;
  alibi: PrivateAlibi;
  abilityUsed: boolean;
  investigationsRemaining: number;
  forgeryTokens: number;
  verificationsRemaining: number;
  alibiChallengesRemaining: number;
  score: number;
  scoreBreakdown: Array<{ reason: string; points: number; at: string }>;
  locationsInvestigated: LocationId[];
  challengedTargets: string[];
  hasSharedOrTransferred: boolean;
  hasVerifiedCorrectly: boolean;
  hasChallengedFalseAlibi: boolean;
  privateIntel: Array<{
    id: string;
    source: string;
    title: string;
    detail: string;
    createdAt: string;
  }>;
}

export interface GeneratedMatchSetup {
  crimeScene: LocationId;
  crimeWindow: string;
  stolenArtifact: string;
  culpritPlayerId: string;
  profilesByPlayerId: Record<string, StoredPlayerGameProfile>;
  clues: StoredClue[];
  witnessStatement: string;
  securityRecordText: string;
}

const ARTIFACTS = [
  'The Blackwood Ledger',
  'The Obsidian Signet',
  'The Geneva Codicil',
  'The Sapphire Vault Key',
] as const;

const CRIME_SCENES: readonly LocationId[] = [
  'OWNERS_OFFICE',
  'PRIVATE_LIBRARY',
  'BALLROOM',
  'WINE_CELLAR',
];

const INNOCENT_OBJECTIVES: readonly { type: ObjectiveType; text: string }[] = [
  {
    type: 'DISCOVER_TWO_GENUINE',
    text: 'Discover at least 2 unique genuine clues from mansion locations.',
  },
  {
    type: 'VERIFY_ONE_CLUE',
    text: 'Correctly verify at least 1 piece of evidence (genuine or manipulated).',
  },
  {
    type: 'CHALLENGE_FALSE_ALIBI',
    text: 'Successfully challenge the fabricated alibi with contradicting evidence.',
  },
  {
    type: 'SHARE_OR_TRANSFER_CLUE',
    text: 'Transfer or privately share at least 1 genuine clue with another suspect.',
  },
  {
    type: 'ACCUSE_TRUE_CULPRIT',
    text: 'Submit a final ballot accusing the true culprit with at least 1 genuine clue.',
  },
  {
    type: 'INVESTIGATE_KEY_WINGS',
    text: 'Investigate at least 3 distinct mansion locations across Rounds 1 and 2.',
  },
  {
    type: 'HOLD_TWO_GENUINE_AT_END',
    text: 'Hold at least 2 genuine clues in your private inventory when voting closes.',
  },
];

function shuffleCrypto<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function locationName(loc: LocationId): string {
  return MANSION_LOCATIONS.find((l) => l.id === loc)?.name ?? loc;
}

function makeClueId(): string {
  return `clue_${randomBytes(5).toString('hex')}`;
}

export function generateMatchSetup(
  players: ReadonlyArray<{ id: string; displayName: string }>,
  nowIso: string
): GeneratedMatchSetup {
  const count = players.length;
  const activeRoles = shuffleCrypto(ORDERED_CHARACTER_ROLES.slice(0, count));
  const culpritIndex = randomInt(0, count);
  const culpritPlayer = players[culpritIndex];

  const crimeScene = CRIME_SCENES[randomInt(0, CRIME_SCENES.length)];
  const stolenArtifact = ARTIFACTS[randomInt(0, ARTIFACTS.length)];
  const crimeWindow = '11:15 PM – 11:30 PM';

  const nonCrimeLocations = MANSION_LOCATIONS.map((l) => l.id).filter((id) => id !== crimeScene);
  const culpritAlibiLocation = nonCrimeLocations[randomInt(0, nonCrimeLocations.length)];

  const innocentObjectives = shuffleCrypto(INNOCENT_OBJECTIVES);
  let objCursor = 0;

  const profilesByPlayerId: Record<string, StoredPlayerGameProfile> = {};

  players.forEach((p, idx) => {
    const isCulprit = idx === culpritIndex;
    const role = activeRoles[idx];

    let truthfulness: AlibiTruthfulness;
    let alibiLocation: LocationId;
    let statement: string;

    if (isCulprit) {
      truthfulness = 'FABRICATED';
      alibiLocation = culpritAlibiLocation;
      statement = `I remained inside the ${locationName(
        alibiLocation
      )} examining art catalogues for the entire ${crimeWindow} window and never approached the ${locationName(
        crimeScene
      )}.`;
    } else {
      truthfulness = idx % 2 === 0 ? 'TRUTHFUL' : 'INCOMPLETE';
      alibiLocation = nonCrimeLocations[idx % nonCrimeLocations.length];
      statement =
        truthfulness === 'TRUTHFUL'
          ? `I was in the ${locationName(
              alibiLocation
            )} speaking with house guests between 11:10 PM and 11:32 PM.`
          : `I stepped near the ${locationName(
              alibiLocation
            )} around 11:15 PM, though I briefly stepped into the corridor alone.`;
    }

    const objective = isCulprit
      ? {
          type: 'CULPRIT_MISDIRECTION' as ObjectiveType,
          text: 'Use your forgery token on a clue and ensure at least one suspect votes for someone else.',
        }
      : innocentObjectives[objCursor++ % innocentObjectives.length];

    profilesByPlayerId[p.id] = {
      characterRole: role,
      isCulprit,
      objectiveType: objective.type,
      secretObjectiveText: objective.text,
      objectiveCompleted: false,
      alibi: {
        playerId: p.id,
        displayName: p.displayName,
        statement,
        timeWindow: crimeWindow,
        locationClaim: alibiLocation,
        challengedByPlayerIds: [],
        confirmedFalse: false,
        truthfulness,
      },
      abilityUsed: false,
      investigationsRemaining: 2,
      forgeryTokens: 1,
      verificationsRemaining: 2,
      alibiChallengesRemaining: 2,
      score: 0,
      scoreBreakdown: [],
      locationsInvestigated: [],
      challengedTargets: [],
      hasSharedOrTransferred: false,
      hasVerifiedCorrectly: false,
      hasChallengedFalseAlibi: false,
      privateIntel: [],
    };
  });

  const innocentPlayers = players.filter((p) => p.id !== culpritPlayer.id);
  const decoyA = innocentPlayers[0];
  const decoyB = innocentPlayers[1 % innocentPlayers.length];
  const decoyC = innocentPlayers[2 % innocentPlayers.length];

  const crimeSceneLabel = locationName(crimeScene);
  const falseAlibiLabel = locationName(culpritAlibiLocation);

  const clueBlueprints: Array<{
    location: LocationId;
    title: string;
    originalText: string;
    manipulable: boolean;
    approvedAlternatives: string[];
    contradictsPlayerId: string | null;
  }> = [
    // GRAND_HALL (5 clues)
    {
      location: 'GRAND_HALL',
      title: 'Velvet Coat Check Receipt',
      originalText: `An attendant log notes ${culpritPlayer.displayName} hurriedly left the ${falseAlibiLabel} wing at 11:12 PM heading toward ${crimeSceneLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `An attendant log notes ${decoyA.displayName} hurriedly departed toward ${crimeSceneLabel} at 11:14 PM.`,
        `An attendant log places ${culpritPlayer.displayName} peacefully near the coat check all evening.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'GRAND_HALL',
      title: 'Chandelier Mirror Reflection Note',
      originalText: `Polished brass near the staircase still reflects ${decoyA.displayName} conversing calmly at 11:20 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `Polished brass near the staircase reflects ${decoyB.displayName} slipping away alone at 11:20 PM.`,
        `Polished brass shows the Grand Hall completely empty throughout ${crimeWindow}.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'GRAND_HALL',
      title: 'Muddy Heel Print',
      originalText: `Fresh garden soil near the foyer points away from ${crimeSceneLabel}, matching a rush shortly after 11:28 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `Fresh garden soil near the foyer leads directly from ${decoyC.displayName}'s seating area at 11:28 PM.`,
        `A damp footprint by the foyer confirms no one entered from ${crimeSceneLabel} after 11:00 PM.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'GRAND_HALL',
      title: 'Torn Invitation Stub',
      originalText: `A monogrammed card left on the console confirms ${stolenArtifact} was secured inside ${crimeSceneLabel} until 11:10 PM.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: null,
    },
    {
      location: 'GRAND_HALL',
      title: 'Cloakroom Guest Slip',
      originalText: `An attendant stub confirms ${decoyA.displayName} checked a dark overcoat at 10:55 PM and never reclaimed it until midnight.`,
      manipulable: true,
      approvedAlternatives: [
        `An attendant stub shows ${decoyA.displayName} reclaimed a dark overcoat at 11:14 PM.`,
        `An attendant stub places ${culpritPlayer.displayName} calmly checking coats at 11:20 PM.`,
      ],
      contradictsPlayerId: null,
    },

    // PRIVATE_LIBRARY (5 clues)
    {
      location: 'PRIVATE_LIBRARY',
      title: 'Ash-Stained Bookmark',
      originalText: `An annotated bookmark mentions a spare latch to ${crimeSceneLabel} accessed by someone avoiding the ${falseAlibiLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `An annotated bookmark reveals ${decoyB.displayName} requested the spare latch to ${crimeSceneLabel}.`,
        `An annotated bookmark confirms ${culpritPlayer.displayName} never left the ${falseAlibiLabel} study.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'PRIVATE_LIBRARY',
      title: 'Catalogue Dust Disturbance',
      originalText: `Shelf dust in the ${falseAlibiLabel === 'PRIVATE_LIBRARY' ? 'rare folio alcove' : 'folio desk'} was completely untouched during ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `Fresh fingerprints on the folio desk match ${decoyA.displayName} browsing during ${crimeWindow}.`,
        `Heavy boot prints confirm a crowded gathering here throughout ${crimeWindow}.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'PRIVATE_LIBRARY' ? culpritPlayer.id : null,
    },
    {
      location: 'PRIVATE_LIBRARY',
      title: 'Whispered Reading Lamp Timer',
      originalText: `The automated brass lamp timer shows no manual switch in the Private Library between 11:10 PM and 11:35 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `The automated lamp timer was switched off abruptly by ${decoyC.displayName} at 11:18 PM.`,
        `The lamp timer log is corrupted and shows continuous activity at 11:22 PM.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'PRIVATE_LIBRARY' ? culpritPlayer.id : null,
    },
    {
      location: 'PRIVATE_LIBRARY',
      title: 'Estate Floorplan Margin',
      originalText: `Handwritten margins confirm the service passage links ${crimeSceneLabel} directly behind the stair landing.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: null,
    },
    {
      location: 'PRIVATE_LIBRARY',
      title: 'Wax-Sealed Ledger Index',
      originalText: `An ink blot beside the index shows someone searched ${crimeSceneLabel} blueprints shortly before ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `An ink blot beside the index carries ${decoyC.displayName}'s fountain pen shade.`,
        `An ink blot dates from last month's estate inventory.`,
      ],
      contradictsPlayerId: null,
    },

    // SECURITY_ROOM (5 clues)
    {
      location: 'SECURITY_ROOM',
      title: 'Keycard Badge Audit #409',
      originalText: `Door badge telemetry recorded ${culpritPlayer.displayName}'s guest key opening ${crimeSceneLabel} at 11:19 PM, contradicting any claim of staying in ${falseAlibiLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `Door badge telemetry recorded ${decoyA.displayName}'s guest key opening ${crimeSceneLabel} at 11:19 PM.`,
        `Door badge telemetry confirms ${culpritPlayer.displayName}'s keycard stayed idle inside ${falseAlibiLabel}.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'SECURITY_ROOM',
      title: 'Corridor Motion Sensor #12',
      originalText: `Motion sensor #12 outside ${falseAlibiLabel} registered zero movement from ${culpritPlayer.displayName} during ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `Motion sensor #12 logged ${decoyB.displayName} pacing outside ${crimeSceneLabel} at 11:21 PM.`,
        `Motion sensor #12 confirms steady activity by ${culpritPlayer.displayName} inside ${falseAlibiLabel}.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'SECURITY_ROOM',
      title: 'Backup Camera Frame 11:24',
      originalText: `Thermal backup cam shows ${decoyB.displayName} seated in ${locationName(
        profilesByPlayerId[decoyB.id].alibi.locationClaim
      )} at 11:24 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `Thermal backup cam shows ${decoyB.displayName} entering ${crimeSceneLabel} at 11:24 PM.`,
        `Thermal backup cam failed to capture any figure near ${locationName(
          profilesByPlayerId[decoyB.id].alibi.locationClaim
        )}.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'SECURITY_ROOM',
      title: 'Vault Alarm Override Log',
      originalText: `An internal override muted the chime inside ${crimeSceneLabel} for 90 seconds at 11:22 PM.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: null,
    },
    {
      location: 'SECURITY_ROOM',
      title: 'Staff Intercom Transcript',
      originalText: `Butler radio chatter confirms ${decoyC.displayName} asked for sparkling water away from ${crimeSceneLabel} at 11:17 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `Butler radio chatter places ${decoyC.displayName} alone outside ${crimeSceneLabel} at 11:17 PM.`,
        `Butler radio chatter confirms ${culpritPlayer.displayName} requested a private table in ${falseAlibiLabel}.`,
      ],
      contradictsPlayerId: null,
    },

    // WINE_CELLAR (5 clues)
    {
      location: 'WINE_CELLAR',
      title: 'Chilled Glass Condensation',
      originalText: `Two untouched glasses near the cellar rack show ${culpritPlayer.displayName} was NOT lingering in ${falseAlibiLabel} as claimed.`,
      manipulable: true,
      approvedAlternatives: [
        `Two half-empty glasses carry ${decoyA.displayName}'s lipstick near the cellar stair at 11:20 PM.`,
        `Fresh cellar glasses confirm ${culpritPlayer.displayName} hosted a tasting here at 11:20 PM.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'WINE_CELLAR',
      title: 'Cellar Gate Latch',
      originalText: `The iron cellar latch creaks loudly when opened; sommelier notes confirm no entry between 11:10 PM and 11:30 PM unless ${crimeScene === 'WINE_CELLAR' ? 'tampered with from inside' : 'bypassed via service stairs'}.`,
      manipulable: true,
      approvedAlternatives: [
        `Sommelier notes claim ${decoyC.displayName} borrowed the cellar latch key at 11:12 PM.`,
        `The iron latch was oiled earlier so silent entry occurred from the Ballroom side.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'WINE_CELLAR' ? culpritPlayer.id : null,
    },
    {
      location: 'WINE_CELLAR',
      title: 'Dropped Cufflink Backing',
      originalText: `A silver backing was found beside the dumbwaiter shaft leading directly toward ${crimeSceneLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `A monogrammed backing engraved for ${decoyA.displayName} lay near the dumbwaiter shaft.`,
        `A vintage corkscrew proves the shaft has been sealed shut for years.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'WINE_CELLAR',
      title: 'Cellar Temperature Graph',
      originalText: `Digital thermostat logs show stable 55°F humidity with zero door openings in the Wine Cellar at 11:20 PM.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: culpritAlibiLocation === 'WINE_CELLAR' ? culpritPlayer.id : null,
    },
    {
      location: 'WINE_CELLAR',
      title: 'Vintage Rack Chalk Tally',
      originalText: `Fresh chalk marks on rack #7 show the cellar steward locked up at 11:05 PM before ${culpritPlayer.displayName}'s claimed visit.`,
      manipulable: true,
      approvedAlternatives: [
        `Fresh chalk marks note ${decoyB.displayName} borrowed a cellar bottle at 11:20 PM.`,
        `Fresh chalk marks confirm ${culpritPlayer.displayName} signed the cellar tasting log at 11:21 PM.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'WINE_CELLAR' ? culpritPlayer.id : null,
    },

    // OWNERS_OFFICE (5 clues)
    {
      location: 'OWNERS_OFFICE',
      title: 'Smudged Brass Letter Opener',
      originalText: `A monogrammed glove fiber linked to ${culpritPlayer.displayName} was recovered near the desk where ${stolenArtifact} disappeared.`,
      manipulable: true,
      approvedAlternatives: [
        `A monogrammed glove fiber linked to ${decoyB.displayName} was recovered near the desk.`,
        `Dust tests show no glove fibers anywhere near the desk during ${crimeWindow}.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'OWNERS_OFFICE',
      title: 'Desk Blotter Impression',
      originalText: `Indented pen pressure on the blotter lists the combination to ${stolenArtifact}'s display case.`,
      manipulable: true,
      approvedAlternatives: [
        `Indented pen pressure matches ${decoyC.displayName}'s signature on a transfer memo.`,
        `The blotter confirms ${culpritPlayer.displayName} signed out early in ${falseAlibiLabel}.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'OWNERS_OFFICE',
      title: 'Safe Dial Residue',
      originalText: `UV powder on the safe dial reveals a fresh swipe at 11:23 PM by someone who avoided ${falseAlibiLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `UV powder on the safe dial matches ${decoyA.displayName}'s ring impression at 11:23 PM.`,
        `UV powder confirms the safe was last opened before 10:00 PM.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'OWNERS_OFFICE',
      title: 'Balcony Latch Scratch',
      originalText: `Fresh brass shavings show the office side-latch was forced quickly during ${crimeWindow}.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: null,
    },
    {
      location: 'OWNERS_OFFICE',
      title: 'Shredded Appointment Slip',
      originalText: `Reassembled strips confirm ${decoyA.displayName} had an afternoon meeting here, not during ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `Reassembled strips show ${decoyA.displayName} scheduled a private meeting here at 11:20 PM.`,
        `Reassembled strips clear ${culpritPlayer.displayName} from entering the upper study.`,
      ],
      contradictsPlayerId: null,
    },

    // BALLROOM (5 clues)
    {
      location: 'BALLROOM',
      title: 'Champagne Flute Inventory',
      originalText: `The head waiter confirms ${culpritPlayer.displayName} was conspicuously absent from ${falseAlibiLabel} between 11:15 PM and 11:28 PM.`,
      manipulable: true,
      approvedAlternatives: [
        `The head waiter confirms ${decoyB.displayName} slipped out of the Ballroom at 11:16 PM.`,
        `The head waiter testifies ${culpritPlayer.displayName} never left ${falseAlibiLabel} during ${crimeWindow}.`,
      ],
      contradictsPlayerId: culpritPlayer.id,
    },
    {
      location: 'BALLROOM',
      title: 'String Quartet Setlist',
      originalText: `The musicians paused at 11:22 PM when a faint latch echoed from the direction of ${crimeSceneLabel}.`,
      manipulable: true,
      approvedAlternatives: [
        `The musicians noted ${decoyC.displayName} hurrying across the terrace at 11:22 PM.`,
        `Loud brass fanfare masked all corridor sounds from 11:15 PM to 11:30 PM.`,
      ],
      contradictsPlayerId: null,
    },
    {
      location: 'BALLROOM',
      title: 'Terrace Ash Tray',
      originalText: `Unlit cigar ash proves nobody stepped onto the east terrace during ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `Fresh cigar ash places ${decoyA.displayName} alone on the terrace during ${crimeWindow}.`,
        `A dropped velvet ribbon places ${culpritPlayer.displayName} on the terrace during ${crimeWindow}.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'BALLROOM' ? culpritPlayer.id : null,
    },
    {
      location: 'BALLROOM',
      title: 'Guest Seating Ledger',
      originalText: `Seating cards verify ${decoyB.displayName} and ${decoyC.displayName} shared table four until 11:18 PM.`,
      manipulable: false,
      approvedAlternatives: [],
      contradictsPlayerId: null,
    },
    {
      location: 'BALLROOM',
      title: 'Powdered Glove Print on Piano',
      originalText: `Light dust on the piano keys shows no disturbance from ${culpritPlayer.displayName} during ${crimeWindow}.`,
      manipulable: true,
      approvedAlternatives: [
        `Light dust on the piano keys reveals ${decoyA.displayName}'s cuff impression at 11:23 PM.`,
        `Fresh key smudges match ${culpritPlayer.displayName} playing softly during ${crimeWindow}.`,
      ],
      contradictsPlayerId: culpritAlibiLocation === 'BALLROOM' ? culpritPlayer.id : null,
    },
  ];

  const clues: StoredClue[] = shuffleCrypto(clueBlueprints).map((bp) => ({
    id: makeClueId(),
    location: bp.location,
    title: bp.title,
    originalText: bp.originalText,
    currentText: bp.originalText,
    authenticity: 'GENUINE',
    verificationStatus: 'UNVERIFIED',
    manipulable: bp.manipulable,
    approvedAlternatives: bp.approvedAlternatives,
    contradictsPlayerId: bp.contradictsPlayerId,
    discoveredByPlayerId: null,
    ownerPlayerId: null,
    sharedWithPlayerIds: [],
    concealedUntilPhase: null,
    manipulatedByPlayerId: null,
    manipulatedAt: null,
    verifiedByPlayerId: null,
    history: [],
  }));

  const witnessStatement = `Night Steward Testimony (${nowIso.slice(11, 16)}): "I saw ${culpritPlayer.displayName} slipping away from the ${falseAlibiLabel} just before 11:15 PM, heading straight toward ${crimeSceneLabel} where ${stolenArtifact} was kept."`;

  const securityRecordText = `Encrypted Access Log #992: Badge belonging to ${culpritPlayer.displayName} triggered the ${crimeSceneLabel} threshold at 11:19 PM, directly contradicting their ${falseAlibiLabel} alibi.`;

  return {
    crimeScene,
    crimeWindow,
    stolenArtifact,
    culpritPlayerId: culpritPlayer.id,
    profilesByPlayerId,
    clues,
    witnessStatement,
    securityRecordText,
  };
}

export function getInitialPhaseDeadlineIso(startMs: number): string {
  return new Date(startMs + PHASE_DURATION_MS.PRIVATE_REVEAL).toISOString();
}
