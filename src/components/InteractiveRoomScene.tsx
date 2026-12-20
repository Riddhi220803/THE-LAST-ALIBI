import { useState, type PointerEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  Hand,
  Loader2,
  MapPin,
  Search,
  Sparkles,
} from 'lucide-react';
import { playClickSfx } from '../lib/vfx';
import type {
  ClueAuthenticity,
  LocationId,
  MansionLocation,
  PrivateClueView,
  PublicGameView,
  PublicPlayer,
} from '../shared/types';
import { ItemOwnerMatcher } from './ItemOwnerMatcher';
import type { SuspicionLevel } from './SuspectGroupBar';

interface DetailedRoomProp {
  id: string;
  itemName: string;
  surface: string;
  suspiciousNote: string;
  xPct: number;
  yPct: number;
  iconKind: 'badge' | 'glass' | 'paper' | 'metal' | 'print';
}

const DETAILED_ROOM_PROPS: Record<LocationId, readonly DetailedRoomProp[]> = {
  GRAND_HALL: [
    {
      id: 'coat-tag',
      itemName: 'Dropped Velvet Coat Tag',
      surface: 'Coat Check Counter',
      suspiciousNote: 'A velvet guest coat tag lies half-tucked beneath the attendant ledger.',
      xPct: 18,
      yPct: 58,
      iconKind: 'paper',
    },
    {
      id: 'stair-reflection',
      itemName: 'Brass Banister Smudge',
      surface: 'Grand Staircase Rail',
      suspiciousNote: 'Fresh palm smudge and a mirror glare angle toward the upper landing.',
      xPct: 50,
      yPct: 40,
      iconKind: 'metal',
    },
    {
      id: 'muddy-print',
      itemName: 'Fresh Muddy Heel Print',
      surface: 'Marble Foyer Floor',
      suspiciousNote: 'Damp garden soil marks a hurried stride leading away from the study stairs.',
      xPct: 46,
      yPct: 78,
      iconKind: 'print',
    },
    {
      id: 'torn-invite',
      itemName: 'Torn Monogrammed Card',
      surface: 'Foyer Console Table',
      suspiciousNote: 'A torn invitation stub rests beside the brass lamp on the console table.',
      xPct: 81,
      yPct: 60,
      iconKind: 'paper',
    },
  ],
  PRIVATE_LIBRARY: [
    {
      id: 'pulled-book',
      itemName: 'Ash-Stained Bookmark',
      surface: 'Mahogany Bookshelf',
      suspiciousNote: 'A velvet bookmark sticks out from an estate latch folio.',
      xPct: 20,
      yPct: 43,
      iconKind: 'paper',
    },
    {
      id: 'folio-dust',
      itemName: 'Cleared Desk Dust Patch',
      surface: 'Rare Folio Alcove',
      suspiciousNote: 'Dust on the reading ledge looks recently disturbed or oddly untouched.',
      xPct: 50,
      yPct: 35,
      iconKind: 'print',
    },
    {
      id: 'lamp-timer',
      itemName: 'Brass Lamp Switch & Timer',
      surface: 'Library Reading Table',
      suspiciousNote: 'The brass reading lamp dial is warm and shows a recent manual override.',
      xPct: 74,
      yPct: 63,
      iconKind: 'metal',
    },
    {
      id: 'hearth-notes',
      itemName: 'Margin-Annotated Floorplan',
      surface: 'Fireplace Mantle',
      suspiciousNote: 'A rolled estate map sits near the hearth embers with pencil marks.',
      xPct: 33,
      yPct: 73,
      iconKind: 'paper',
    },
  ],
  SECURITY_ROOM: [
    {
      id: 'keycard-log',
      itemName: 'Cloned Keycard Badge Strip',
      surface: 'Badge Reader Console',
      suspiciousNote: 'An unreturned guest keycard strip is blinking on the audit tray.',
      xPct: 22,
      yPct: 53,
      iconKind: 'badge',
    },
    {
      id: 'motion-grid',
      itemName: 'Sensor #12 Jumper Log',
      surface: 'Corridor Sensor Board',
      suspiciousNote: 'Motion graph #12 displays a sudden dead-zone during the crime window.',
      xPct: 50,
      yPct: 35,
      iconKind: 'badge',
    },
    {
      id: 'cctv-still',
      itemName: 'Frozen Frame 11:24 PM',
      surface: 'Thermal CCTV Monitor Bank',
      suspiciousNote: 'One thermal monitor is paused on a figure crossing the corridor.',
      xPct: 80,
      yPct: 43,
      iconKind: 'badge',
    },
    {
      id: 'chime-relay',
      itemName: 'Muted Alarm Bypass Plug',
      surface: 'Security Desk Drawer',
      suspiciousNote: 'An internal chime mute toggle was flipped for 90 seconds.',
      xPct: 47,
      yPct: 74,
      iconKind: 'metal',
    },
  ],
  WINE_CELLAR: [
    {
      id: 'chilled-glasses',
      itemName: 'Two Untouched Chilled Glasses',
      surface: 'Oak Tasting Table',
      suspiciousNote: 'Two crystal wine glasses sit beaded with condensation on the oak table.',
      xPct: 27,
      yPct: 62,
      iconKind: 'glass',
    },
    {
      id: 'gate-latch',
      itemName: 'Freshly Oiled Gate Latch',
      surface: 'Iron Cellar Gate',
      suspiciousNote: 'Fresh oil glistens on the heavy iron gate hinges.',
      xPct: 52,
      yPct: 38,
      iconKind: 'metal',
    },
    {
      id: 'cufflink-back',
      itemName: 'Dropped Silver Cufflink Backing',
      surface: 'Dumbwaiter Ledge',
      suspiciousNote: 'Something metallic glints on the stone floor beside the dumbwaiter.',
      xPct: 79,
      yPct: 60,
      iconKind: 'metal',
    },
    {
      id: 'thermo-chart',
      itemName: 'Cellar Humidity Printout',
      surface: 'Thermostat Wall Box',
      suspiciousNote: 'A temperature log strip hangs open showing exact door pressure.',
      xPct: 16,
      yPct: 34,
      iconKind: 'paper',
    },
  ],
  OWNERS_OFFICE: [
    {
      id: 'letter-opener',
      itemName: 'Smudged Brass Letter Opener',
      surface: 'Mahogany Desk Surface',
      suspiciousNote: 'A brass letter opener lies askew with a visible dark glove fiber.',
      xPct: 45,
      yPct: 60,
      iconKind: 'metal',
    },
    {
      id: 'wall-safe-dial',
      itemName: 'Powdered Safe Dial Smudge',
      surface: 'Brass Wall Safe',
      suspiciousNote: 'Faint UV residue coats the combination dial on the open-panel safe.',
      xPct: 22,
      yPct: 39,
      iconKind: 'metal',
    },
    {
      id: 'balcony-shavings',
      itemName: 'Fresh Brass Lock Shavings',
      surface: 'Study Balcony French Door',
      suspiciousNote: 'Tiny metallic shavings glint along the balcony latch sill.',
      xPct: 81,
      yPct: 42,
      iconKind: 'print',
    },
    {
      id: 'shredder-strips',
      itemName: 'Reassembled Appointment Slip',
      surface: 'Desk Shredder Basket',
      suspiciousNote: 'Torn paper strips with a guest’s name sit right on top of the basket.',
      xPct: 70,
      yPct: 75,
      iconKind: 'paper',
    },
  ],
  BALLROOM: [
    {
      id: 'champagne-flute',
      itemName: 'Unclaimed Champagne Flute',
      surface: 'Reception Table',
      suspiciousNote: 'A numbered crystal flute sits abandoned at the edge of the reception bar.',
      xPct: 21,
      yPct: 60,
      iconKind: 'glass',
    },
    {
      id: 'quartet-sheet',
      itemName: 'Annotated Quartet Setlist',
      surface: 'Grand Piano Music Stand',
      suspiciousNote: 'Time notes scribbled on the sheet music mark a sudden 11:22 PM pause.',
      xPct: 50,
      yPct: 46,
      iconKind: 'paper',
    },
    {
      id: 'terrace-ash',
      itemName: 'Crystal Cigar Ashtray',
      surface: 'East Terrace Side Table',
      suspiciousNote: 'Fresh ash and a faint velvet thread sit beside the open balcony doors.',
      xPct: 81,
      yPct: 41,
      iconKind: 'glass',
    },
    {
      id: 'seating-cards',
      itemName: 'Table Four Seating Ledger',
      surface: 'Banquet Table Four',
      suspiciousNote: 'Place cards on table four show who sat together before 11:18 PM.',
      xPct: 55,
      yPct: 75,
      iconKind: 'paper',
    },
  ],
};

function DetailedRoomArtwork({ location }: { location: LocationId }) {
  switch (location) {
    case 'GRAND_HALL':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="gh-wall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1b2132" />
              <stop offset="68%" stopColor="#111521" />
              <stop offset="100%" stopColor="#0b0e16" />
            </linearGradient>
            <radialGradient id="gh-lamp" cx="50%" cy="22%" r="55%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="960" height="500" fill="url(#gh-wall)" />
          <rect width="960" height="500" fill="url(#gh-lamp)" />
          {/* Tall arched windows & paneling */}
          <rect x="45" y="45" width="150" height="230" rx="75" fill="#101829" stroke="#856333" strokeWidth="3" />
          <rect x="765" y="45" width="150" height="230" rx="75" fill="#101829" stroke="#856333" strokeWidth="3" />
          {/* Grand Staircase */}
          <path d="M235 420 L365 185 L595 185 L725 420 Z" fill="#171b27" stroke="#b68a4a" strokeWidth="3" />
          {[220, 260, 300, 340, 380].map((y) => (
            <line key={y} x1="320" y1={y} x2="640" y2={y} stroke="#4b3c26" strokeWidth="2" />
          ))}
          {/* Chandelier */}
          <line x1="480" y1="0" x2="480" y2="75" stroke="#eab308" strokeWidth="3" />
          <ellipse cx="480" cy="96" rx="115" ry="28" fill="none" stroke="#d4a259" strokeWidth="3.5" />
          {[390, 435, 480, 525, 570].map((cx) => (
            <circle key={cx} cx={cx} cy="85" r="7" fill="#fde68a" />
          ))}
          {/* Marble floor */}
          <polygon points="0,375 960,375 960,500 0,500" fill="#141925" stroke="#334155" strokeWidth="1.5" />
          {/* Coat Check Counter (left) & Console Table (right) */}
          <rect x="70" y="255" width="210" height="145" rx="8" fill="#231915" stroke="#a1763d" strokeWidth="2.5" />
          <rect x="78" y="245" width="194" height="18" rx="4" fill="#3a281d" />
          <rect x="685" y="275" width="210" height="125" rx="8" fill="#221916" stroke="#a1763d" strokeWidth="2.5" />
          <rect x="693" y="265" width="194" height="16" rx="4" fill="#3d2a1f" />
          {/* Visible suspicious prop silhouettes */}
          <rect x="155" y="262" width="38" height="24" rx="3" fill="#991b1b" stroke="#fbbf24" strokeWidth="1.5" />
          <ellipse cx="445" cy="400" rx="22" ry="11" fill="#451a03" stroke="#d97706" strokeWidth="1.5" />
          <rect x="765" y="268" width="36" height="20" rx="2" fill="#e7e5e4" stroke="#f59e0b" strokeWidth="1.5" />
        </svg>
      );

    case 'PRIVATE_LIBRARY':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="960" height="500" fill="#141118" />
          {/* Warm fireplace glow */}
          <radialGradient id="lib-fire" cx="35%" cy="72%" r="45%">
            <stop offset="0%" stopColor="#f97316" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
          </radialGradient>
          <rect width="960" height="500" fill="url(#lib-fire)" />
          {/* Bookcases */}
          {[55, 365, 675].map((x) => (
            <g key={x}>
              <rect x={x} y="40" width="230" height="310" rx="6" fill="#211613" stroke="#85582e" strokeWidth="3" />
              {[95, 155, 215, 275].map((y) => (
                <line key={y} x1={x + 12} y1={y} x2={x + 218} y2={y} stroke="#593a1e" strokeWidth="4" />
              ))}
              <rect x={x + 42} y="102" width="18" height="48" fill="#7f1d1d" />
              <rect x={x + 66} y="106" width="16" height="44" fill="#1e3a8a" />
              <rect x={x + 110} y="162" width="20" height="48" fill="#14532d" />
            </g>
          ))}
          {/* Floor */}
          <rect x="0" y="370" width="960" height="130" fill="#100d13" />
          {/* Fireplace */}
          <rect x="230" y="305" width="175" height="145" rx="8" fill="#1c1917" stroke="#92400e" strokeWidth="3" />
          <ellipse cx="318" cy="400" rx="45" ry="26" fill="#ea580c" opacity="0.55" />
          {/* Library Reading Table */}
          <rect x="575" y="285" width="265" height="125" rx="10" fill="#2c1d15" stroke="#b47b3d" strokeWidth="3" />
          <circle cx="715" cy="285" r="18" fill="#fbbf24" opacity="0.85" />
          <rect x="645" y="305" width="44" height="28" rx="3" fill="#e7e5e4" opacity="0.85" />
        </svg>
      );

    case 'SECURITY_ROOM':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="960" height="500" fill="#09101a" />
          <radialGradient id="sec-glow" cx="65%" cy="40%" r="55%">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
          </radialGradient>
          <rect width="960" height="500" fill="url(#sec-glow)" />
          {/* Keycard Server Rack */}
          <rect x="75" y="85" width="215" height="305" rx="8" fill="#111a2b" stroke="#475569" strokeWidth="3" />
          <rect x="105" y="220" width="155" height="65" rx="6" fill="#0f292e" stroke="#2dd4bf" strokeWidth="2" />
          {/* Motion Sensor Array */}
          <rect x="345" y="75" width="275" height="175" rx="8" fill="#0d1726" stroke="#38bdf8" strokeOpacity="0.65" strokeWidth="2.5" />
          <polyline points="370,185 425,135 475,190 535,120 595,165" fill="none" stroke="#38bdf8" strokeWidth="3" />
          {/* CCTV Monitor Bank */}
          <rect x="665" y="85" width="235" height="185" rx="8" fill="#0f172a" stroke="#64748b" strokeWidth="3" />
          <rect x="685" y="105" width="90" height="65" fill="#064e3b" stroke="#34d399" strokeWidth="1.5" />
          <rect x="790" y="105" width="90" height="65" fill="#1e293b" stroke="#94a3b8" strokeWidth="1" />
          <rect x="685" y="185" width="195" height="65" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.5" />
          {/* Security Console Desk */}
          <rect x="295" y="325" width="380" height="115" rx="10" fill="#162033" stroke="#64748b" strokeWidth="2.5" />
          <rect x="435" y="352" width="52" height="32" rx="4" fill="#fbbf24" opacity="0.85" />
        </svg>
      );

    case 'WINE_CELLAR':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="960" height="500" fill="#120e15" />
          {/* Stone vault arch */}
          <path d="M90 450 L90 155 Q480 25 870 155 L870 450" fill="none" stroke="#57534e" strokeWidth="5" opacity="0.55" />
          {/* Thermostat Box */}
          <rect x="95" y="135" width="110" height="90" rx="6" fill="#1c1917" stroke="#38bdf8" strokeWidth="2" />
          {/* Iron Gate */}
          <rect x="415" y="95" width="155" height="260" rx="75" fill="#090a0f" stroke="#78716c" strokeWidth="3.5" />
          {[445, 475, 505, 535].map((x) => (
            <line key={x} x1={x} y1="115" x2={x} y2="352" stroke="#57534e" strokeWidth="3" />
          ))}
          {/* Oak Tasting Table with 2 glasses */}
          <rect x="135" y="295" width="245" height="125" rx="10" fill="#2a1916" stroke="#991b1b" strokeWidth="3" />
          <circle cx="235" cy="310" r="14" fill="#bae6fd" opacity="0.7" stroke="#f43f5e" strokeWidth="2" />
          <circle cx="278" cy="314" r="14" fill="#bae6fd" opacity="0.7" />
          {/* Dumbwaiter Shaft */}
          <rect x="665" y="195" width="185" height="215" rx="6" fill="#1a1721" stroke="#a8a29e" strokeWidth="2.5" />
          <circle cx="758" cy="302" r="10" fill="#e2e8f0" stroke="#fbbf24" strokeWidth="2" />
        </svg>
      );

    case 'OWNERS_OFFICE':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="960" height="500" fill="#14111a" />
          <radialGradient id="off-lamp" cx="48%" cy="48%" r="48%">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
          <rect width="960" height="500" fill="url(#off-lamp)" />
          {/* Wall Safe */}
          <rect x="115" y="110" width="185" height="185" rx="10" fill="#1c2230" stroke="#d4a259" strokeWidth="3.5" />
          <circle cx="208" cy="202" r="34" fill="#0d111a" stroke="#fbbf24" strokeWidth="2.5" />
          {/* Balcony French Doors */}
          <rect x="675" y="75" width="215" height="285" rx="6" fill="#0f1b33" stroke="#64748b" strokeWidth="3" />
          <line x1="782" y1="75" x2="782" y2="360" stroke="#475569" strokeWidth="2.5" />
          {/* Mahogany Desk */}
          <rect x="305" y="255" width="320" height="145" rx="10" fill="#2c1913" stroke="#b47b3d" strokeWidth="3" />
          <rect x="375" y="275" width="145" height="60" rx="4" fill="#f5f5f4" opacity="0.22" />
          {/* Brass letter opener on desk */}
          <line x1="415" y1="300" x2="465" y2="282" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
          {/* Shredder Basket */}
          <rect x="625" y="330" width="115" height="95" rx="8" fill="#1e293b" stroke="#64748b" strokeWidth="2.5" />
          <rect x="650" y="340" width="60" height="14" fill="#f5f5f4" opacity="0.7" />
        </svg>
      );

    case 'BALLROOM':
      return (
        <svg viewBox="0 0 960 500" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
          <rect width="960" height="500" fill="#101524" />
          {/* Moonlit terrace doors */}
          <rect x="665" y="70" width="225" height="275" rx="112" fill="#162647" stroke="#d4a259" strokeWidth="3" />
          <circle cx="775" cy="145" r="34" fill="#fde68a" opacity="0.32" />
          {/* Grand Piano */}
          <path d="M345 275 Q445 145 585 195 Q625 240 585 305 L360 305 Z" fill="#090b10" stroke="#d4a259" strokeWidth="2.5" />
          <rect x="445" y="218" width="64" height="32" rx="3" fill="#fef3c7" opacity="0.85" />
          {/* Champagne Reception Table */}
          <rect x="95" y="265" width="215" height="125" rx="10" fill="#1d2233" stroke="#d4a259" strokeWidth="2.5" />
          <circle cx="202" cy="295" r="14" fill="#fde68a" opacity="0.75" />
          {/* Banquet Table Four */}
          <ellipse cx="525" cy="395" rx="125" ry="48" fill="#1f2538" stroke="#94a3b8" strokeWidth="2" />
          <rect x="495" y="375" width="60" height="24" rx="4" fill="#f5f5f4" opacity="0.8" />
        </svg>
      );
  }
}

interface InteractiveRoomSceneProps {
  game: PublicGameView;
  players: PublicPlayer[];
  viewerId: string;
  location: MansionLocation;
  remainingClues: number;
  investigationsRemaining: number;
  alibiChallengesRemaining: number;
  verificationsRemaining: number;
  canInvestigatePhase: boolean;
  busy: boolean;
  discoveredHere: PrivateClueView[];
  suspicionMap: Record<string, SuspicionLevel>;
  onSelectLocation: (locId: LocationId) => void;
  onBack: () => void;
  onInvestigate: (location: LocationId) => Promise<void>;
  onMarkSuspect: (playerId: string) => void;
  onChallengeAlibi: (targetPlayerId: string, clueId: string) => Promise<void>;
  onVerifyClue: (clueId: string, claimed: ClueAuthenticity) => Promise<void>;
}

export function InteractiveRoomScene({
  game,
  players,
  viewerId,
  location,
  remainingClues,
  investigationsRemaining,
  alibiChallengesRemaining,
  verificationsRemaining,
  canInvestigatePhase,
  busy,
  discoveredHere,
  suspicionMap,
  onSelectLocation,
  onBack,
  onInvestigate,
  onMarkSuspect,
  onChallengeAlibi,
  onVerifyClue,
}: InteractiveRoomSceneProps) {
  const [beam, setBeam] = useState({ x: 50, y: 50, active: false });
  const [selectedPropId, setSelectedPropId] = useState<string>(
    DETAILED_ROOM_PROPS[location.id][0].id
  );
  const [pickedPropIds, setPickedPropIds] = useState<Record<string, boolean>>({});
  const [activeClueId, setActiveClueId] = useState<string | null>(
    discoveredHere[0]?.id ?? null
  );

  const props = DETAILED_ROOM_PROPS[location.id];
  const selectedProp = props.find((p) => p.id === selectedPropId) ?? props[0];
  const activeClue =
    discoveredHere.find((c) => c.id === activeClueId) ??
    discoveredHere[discoveredHere.length - 1] ??
    null;

  const canPickUp =
    canInvestigatePhase && investigationsRemaining > 0 && remainingClues > 0 && !busy;

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setBeam({ x, y, active: true });
  };

  const handlePickUpProp = async () => {
    if (!canPickUp) return;
    playClickSfx();
    const beforeCount = discoveredHere.length;
    await onInvestigate(location.id);
    setPickedPropIds((prev) => ({ ...prev, [`${location.id}:${selectedProp.id}`]: true }));
    if (discoveredHere.length >= beforeCount) {
      setActiveClueId(null);
    }
  };

  return (
    <section className="dossier-card vfx-card-enter space-y-4 rounded-2xl border border-amber-500/45 p-4 sm:p-6">
      {/* Room Header + Quick Room Switcher across whole window */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              playClickSfx();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0e15] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-amber-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All 6 Rooms</span>
          </button>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-400">
              {location.wing} • Full Room View
            </p>
            <h3 className="font-display flex items-center gap-1.5 text-lg font-bold text-stone-100">
              <MapPin className="h-4 w-4 text-amber-400" />
              {location.name}
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-lg border border-slate-700 bg-[#090b10] px-3 py-1.5 text-slate-300">
            Hidden Items Left: <strong className="text-amber-300">{remainingClues}</strong>
          </span>
          <span className="rounded-lg border border-emerald-500/35 bg-[#090b10] px-3 py-1.5 text-slate-300">
            Pickups Left: <strong className="text-emerald-300">{investigationsRemaining}</strong>
          </span>
        </div>
      </div>

      {/* Quick Switch Rooms Pill Strip */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {game.locations.map((loc) => {
          const isCurrent = loc.id === location.id;
          const count = game.locationClueCounts[loc.id] ?? 0;
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => {
                playClickSfx();
                setSelectedPropId(DETAILED_ROOM_PROPS[loc.id][0].id);
                onSelectLocation(loc.id);
              }}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                isCurrent
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-800 bg-[#090b10] text-slate-400 hover:border-slate-600 hover:text-stone-200'
              }`}
            >
              {loc.name} <span className="opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* FULL-WINDOW ROOM SCENE (Whole room clearly visible + selectable items on tables/desks) */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setBeam((b) => ({ ...b, active: false }))}
        className="relative h-[360px] w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0a0d14] select-none sm:h-[470px] lg:h-[520px]"
      >
        <DetailedRoomArtwork location={location.id} />

        {/* Gentle warm lantern highlight that keeps the WHOLE room clearly visible */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: beam.active
              ? `radial-gradient(240px circle at ${beam.x}% ${beam.y}%, rgba(251, 191, 36, 0.16), rgba(9, 11, 16, 0.18) 65%, rgba(6, 8, 13, 0.34) 100%)`
              : 'radial-gradient(circle at 50% 45%, rgba(251, 191, 36, 0.08), rgba(6, 8, 13, 0.28) 100%)',
          }}
        />

        {/* Top Instruction Banner */}
        <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-black/75 px-3 py-1 text-[11px] text-amber-200 backdrop-blur">
          <Eye className="h-3.5 w-3.5 text-amber-400" />
          <span>
            Click any suspicious item on a table, desk, or floor to inspect it and pick it up.
          </span>
        </div>

        {/* Selectable Suspicious Items placed directly on tables/surfaces */}
        {props.map((prop) => {
          const isSelected = prop.id === selectedProp.id;
          const wasPicked = Boolean(pickedPropIds[`${location.id}:${prop.id}`]);

          return (
            <button
              key={prop.id}
              type="button"
              onClick={() => {
                playClickSfx();
                setSelectedPropId(prop.id);
              }}
              style={{ left: `${prop.xPct}%`, top: `${prop.yPct}%` }}
              aria-label={`Select ${prop.itemName}`}
              className="group absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none"
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition duration-200 ${
                  wasPicked
                    ? 'border-emerald-400 bg-emerald-950/85 text-emerald-300'
                    : isSelected
                      ? 'scale-115 border-amber-300 bg-amber-500 text-slate-950 shadow-[0_0_24px_rgba(245,188,92,0.85)]'
                      : 'vfx-hotspot-ping border-amber-400/85 bg-[#121622]/90 text-amber-300 group-hover:scale-110 group-hover:bg-amber-400 group-hover:text-slate-950'
                }`}
              >
                {wasPicked ? <Check className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </span>
              <span
                className={`mt-1 block rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shadow-lg ${
                  isSelected
                    ? 'border-amber-400 bg-amber-950/95 text-amber-100'
                    : 'border-slate-700/85 bg-black/85 text-stone-100'
                }`}
              >
                {prop.itemName}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom Split: Selected Table Item Pickup + Search Whose It Is */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Selected Table/Room Item Inspector & Pickup */}
        <div className="space-y-3 rounded-xl border border-slate-700/70 bg-[#0b0e15] p-4 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                Selected Surface: {selectedProp.surface}
              </p>
              <h4 className="mt-0.5 text-base font-bold text-stone-100">
                {selectedProp.itemName}
              </h4>
            </div>
            {pickedPropIds[`${location.id}:${selectedProp.id}`] && (
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                Picked Up
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-300">{selectedProp.suspiciousNote}</p>

          <button
            type="button"
            disabled={!canPickUp}
            onClick={handlePickUpProp}
            className="vfx-shimmer-btn inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-950 shadow transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Picking Up Item...</span>
              </>
            ) : (
              <>
                <Hand className="h-4 w-4" />
                <span>
                  {remainingClues === 0
                    ? 'Room Already Searched Clean'
                    : !canInvestigatePhase
                      ? 'Pickups Open in Investigation Phase'
                      : investigationsRemaining <= 0
                        ? 'No Pickups Left This Round'
                        : 'Pick Up & Inspect Evidence'}
                </span>
              </>
            )}
          </button>

          {discoveredHere.length > 0 && (
            <div className="border-t border-slate-800 pt-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Items You Picked Up in {location.name} ({discoveredHere.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {discoveredHere.map((c) => {
                  const active = activeClue?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        playClickSfx();
                        setActiveClueId(c.id);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-[#090b10] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <Sparkles className="h-3 w-3 text-amber-400" />
                      <span>{c.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Search Whose Item It Is! */}
        <div className="lg:col-span-7">
          {activeClue ? (
            <ItemOwnerMatcher
              clue={activeClue}
              game={game}
              players={players}
              viewerId={viewerId}
              alibiChallengesRemaining={alibiChallengesRemaining}
              verificationsRemaining={verificationsRemaining}
              busy={busy}
              suspicionMap={suspicionMap}
              onMarkSuspect={onMarkSuspect}
              onChallengeAlibi={onChallengeAlibi}
              onVerifyClue={onVerifyClue}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#0b0e15]/60 p-6 text-center">
              <Search className="h-7 w-7 text-amber-400/70" />
              <p className="mt-2 text-sm font-semibold text-stone-200">
                Select & Pick Up an Item to Search Whose It Is
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Click any glowing item in the room above and pick it up. Once bagged, you can
                cross-check it against every member of the suspect group right here.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
