# THE LAST ALIBI — Full Multiplayer Mystery Game (Stages 1–3)

**THE LAST ALIBI** is a 4–8-player competitive online social deduction mystery game set in a modern luxury mansion, built with React, Vite, TypeScript, Tailwind CSS, Netlify Functions, and Netlify Blobs.

---

## Architecture & Project Structure

```text
├── netlify.toml                  # Build, functions bundler, /api/* & SPA redirects
├── package.json                  # App dependencies & scripts
├── vite.config.ts                # Vite + Tailwind CSS v4 + /api local proxy
├── index.html                    # Entry HTML with noir mystery typography
├── netlify/
│   ├── lib/                      # Server-only helpers (kept OUTSIDE netlify/functions)
│   │   ├── blobs.ts              # Netlify Blobs store (strong consistency + ETag CAS)
│   │   ├── crypto.ts             # 6-char room codes, guest tokens, SHA-256 hashing
│   │   ├── gameEngine.ts         # Phase deadlines, scoring, resolution & projections
│   │   ├── handler.ts            # Shared Netlify Function request wrapper
│   │   ├── http.ts               # JSON responses, no-store headers, header/body parsing
│   │   ├── mysteryGenerator.ts   # Coherent roles, culprit, alibis, objectives & clues
│   │   └── roomService.ts        # Server-authoritative room & gameplay state machine
│   └── functions/                # Netlify Function endpoints (/api/*)
│       ├── health.ts
│       ├── room-create.ts
│       ├── room-join.ts
│       ├── room-state.ts         # Public room state (strictly sanitized)
│       ├── room-ready.ts
│       ├── room-start.ts
│       ├── room-reconnect.ts
│       ├── room-leave.ts
│       ├── player-state.ts       # Private authenticated player dossier & whispers
│       ├── game-investigate.ts
│       ├── game-ability.ts
│       ├── game-forge.ts
│       ├── game-verify.ts
│       ├── game-challenge-alibi.ts
│       ├── game-transfer.ts
│       ├── game-chat.ts
│       ├── game-accuse.ts
│       └── game-vote.ts
├── src/
│   ├── shared/                   # Shared pure types & validation
│   │   ├── types.ts
│   │   └── validation.ts
│   ├── lib/
│   │   ├── api.ts                # Typed API client with idempotency keys
│   │   └── session.ts            # Per-tab sessionStorage persistence for reconnect
│   └── components/
│       ├── MysteryVfxBackdrop.tsx # Ambient canvas particles, fog, grain & spotlight
│       ├── LandingPage.tsx
│       ├── LobbyView.tsx
│       ├── GameView.tsx
│       ├── PhaseHeader.tsx
│       ├── PrivateDossierPanel.tsx
│       ├── MansionInvestigationPanel.tsx
│       ├── EvidenceInventoryPanel.tsx
│       ├── ChatPanel.tsx
│       ├── VerdictAndResultsPanel.tsx
│       ├── PlayerCard.tsx
│       ├── ConnectionBadge.tsx
│       └── ToastBanner.tsx
└── tests/
    ├── multiplayer.test.ts       # Stage 1–2 lobby, concurrency & security tests
    └── stage3.test.ts            # Stage 3 4–8 player full match & scoring tests
```

---

## Netlify Blobs State Schema

Stored in `last-alibi-rooms` store with `{ consistency: 'strong' }`:

- Key `room:<CODE>`: `StoredRoom` JSON protected by ETag conditional writes (`onlyIfNew` on create, `onlyIfMatch` on all updates):
  - `code`, `status` (`'LOBBY' | 'STARTED'`), `hostPlayerId`, `createdAt`, `updatedAt`, `startedAt`, `version`
  - `players[]`: `{ id, displayName, tokenHash, isReady, joinedAt, lastSeenAt, secretRole, secretObjective }`
  - `recentRequests[]`: bounded ring buffer (`128`) of `{ key, action, playerId, createdAt }` for idempotency
  - `game`: `StoredGameState | null`
    - `phase` & server deadlines (`phaseStartedAt`, `phaseEndsAt`)
    - `crimeScene`, `crimeWindow`, `stolenArtifact`, `culpritPlayerId`
    - `witnessStatement`, `securityRecordText`
    - `profilesByPlayerId[playerId]`: `characterRole`, `isCulprit`, `objectiveType`, `secretObjectiveText`, `objectiveCompleted`, `alibi` (`TRUTHFUL | INCOMPLETE | FABRICATED`), `abilityUsed`, `investigationsRemaining`, `forgeryTokens`, `verificationsRemaining`, `alibiChallengesRemaining`, `score`, `scoreBreakdown[]`, `privateIntel[]`
    - `clues[]`: `id`, `location`, `title`, `originalText`, `currentText`, `authenticity`, `verificationStatus`, `manipulable`, `approvedAlternatives[]`, `contradictsPlayerId`, `discoveredByPlayerId`, `ownerPlayerId`, `sharedWithPlayerIds[]`, `concealedUntilPhase`, `manipulatedByPlayerId`, `manipulatedAt`, `verifiedByPlayerId`, `history[]`
    - `investigationHistory[]`, `publicMessages[]`, `privateMessages[]`, `accusations[]`, `ballotsByPlayerId`, `resolution`
- Key `idem:create:<requestId>`: `StoredCreateReceipt` for idempotent room creation.

---

## Gameplay Rules & Schedule (18 Minutes Total)

| Phase | Duration | Actions |
| --- | --- | --- |
| `PRIVATE_REVEAL` | 1 min | View private character, culprit status, secret objective, and preset alibi |
| `R1_INVESTIGATION` | 3 min | 2 location investigations per player, abilities, verification, alibi challenges |
| `R1_DISCUSSION` | 2 min | Public/private chat, transfers, abilities, verification, alibi challenges |
| `R2_INVESTIGATION` | 2 min | +1 investigation action per player (+1 extra for The Collector), abilities |
| `R2_MANIPULATION_TRADING` | 2 min | Spend 1 forgery token (server-approved alternatives), direct ownership transfers |
| `R2_DISCUSSION` | 2 min | Public/private chat, transfers, verification, alibi challenges |
| `R3_ACCUSATIONS` | 2 min | Publish formal Round 3 accusations with optional supporting clue |
| `R3_VOTING` | 2 min | Lock final ballot (1 suspect, up to 2 clues, short explanation) |
| `R3_RESULTS` | 1 min | Culprit reveal, collective verdict, unsealed ballots, server scoreboard |
| `RESULTS` -> `COMPLETED` | 1 min | Final winner announcement & match archive |

### Scoring Rules (Server-Authoritative)
- Discover unique genuine evidence: **+10**
- Correctly verify manipulated evidence: **+15**
- Correctly verify genuine evidence: **+5**
- Correctly challenge a false alibi: **+10** (Incorrect challenge: **-5**)
- Complete secret objective: **+25**
- Successful deception (forged clue misleads voter or stays unverified after transfer/share): **+15**
- Correct final accusation: **+40** (+ **+10** per genuine supporting clue)
- Incorrect final accusation (non-culprit): **-10**
- Defend against a supported accusation: **+15**
- Culprit escapes collective identification: **+30**

---

## API Endpoints (`/api/*` -> `/.netlify/functions/*`)

Authenticated endpoints require `x-session-token` and support `x-idempotency-key` / `body.requestId`.

- `GET /api/health` — Service health check.
- `POST /api/room-create` — Create a 6-character room (`{ displayName }`).
- `POST /api/room-join` — Join an existing lobby (`{ code, displayName }`).
- `GET /api/room-state?code=XXXXXX` — Public sanitized room state (never exposes private roles, culprit, private clues, private messages, or alibi truthfulness).
- `GET /api/player-state?code=XXXXXX` — Private authenticated dossier, clues, and private whispers for the caller.
- `POST /api/room-ready` — Toggle caller's ready status (`{ code, ready }`).
- `POST /api/room-start` — Host-only match start once 4+ players are ready (`{ code }`).
- `POST /api/room-reconnect` — Restore session & update connection heartbeat (`{ code }`).
- `POST /api/room-leave` — Leave lobby (`{ code }`).
- `POST /api/game-investigate` — Search one of the 6 mansion locations (`{ code, location }`).
- `POST /api/game-ability` — Activate once-per-match character ability (`{ code, targetPlayerId?, clueId?, questionId? }`).
- `POST /api/game-forge` — Alter an owned manipulable clue using a server-approved alternative (`{ code, clueId, alternativeIndex }`).
- `POST /api/game-verify` — Forensically verify an accessible unverified clue (`{ code, clueId, claimedAuthenticity }`).
- `POST /api/game-challenge-alibi` — Challenge another suspect's alibi with a clue (`{ code, targetPlayerId, supportingClueId }`).
- `POST /api/game-transfer` — Directly transfer clue ownership to another suspect (`{ code, clueId, recipientPlayerId }`).
- `POST /api/game-chat` — Send public chat (`recipientPlayerId: null`) or private whisper (`recipientPlayerId: string`).
- `POST /api/game-accuse` — Publish Round 3 accusation (`{ code, targetPlayerId, supportingClueId?, statement }`).
- `POST /api/game-vote` — Submit & lock final Round 3 ballot (`{ code, suspectedPlayerId, supportingClueIds, explanation }`).

---

## Local Development & Deployment

```bash
npm install
npm run dev:netlify   # Local frontend + Netlify Functions + Netlify Blobs at http://localhost:8888
npm test              # Run Stage 1–3 automated tests
npm run typecheck     # TypeScript verification
npm run build         # Production bundle
```

Deploy directly to Netlify with `netlify.toml` (no database credentials or external env vars required).
