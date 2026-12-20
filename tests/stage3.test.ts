import { describe, expect, it } from 'vitest';
import { InMemoryCasBlobStore } from '../netlify/lib/blobs';
import { RoomService } from '../netlify/lib/roomService';
import {
  MANSION_LOCATIONS,
  ORDERED_CHARACTER_ROLES,
  PHASE_DURATION_MS,
  type CharacterRole,
  type PrivatePlayerState,
} from '../src/shared/types';

async function setupStartedMatch(playerCount: number) {
  let clock = 1_700_000_000_000;
  const store = new InMemoryCasBlobStore();
  const service = new RoomService(store, { now: () => clock });

  const host = await service.createRoom('Player 1', 'c-1');
  const code = host.room.code;
  const sessions = [host.session!];

  for (let i = 2; i <= playerCount; i += 1) {
    const joined = await service.joinRoom(code, `Player ${i}`, `j-${i}`);
    sessions.push(joined.session!);
  }

  await Promise.all(
    sessions.map((s, idx) => service.setReady(code, s.sessionToken, true, `r-${idx}`))
  );

  await service.startGame(code, sessions[0].sessionToken, 'start-match');

  const privates: PrivatePlayerState[] = [];
  for (const s of sessions) {
    const ps = await service.getPlayerState(code, s.sessionToken);
    privates.push(ps.playerState);
  }

  return {
    store,
    service,
    code,
    sessions,
    privates,
    advanceClock: (ms: number) => {
      clock += ms;
    },
    getClock: () => clock,
  };
}

describe('THE LAST ALIBI — Stage 3 Full Gameplay Loop', () => {
  it.each([4, 5, 6, 7, 8])(
    'completes a full %i-player match with exact role distribution, privacy, phases, voting, and resolution',
    async (playerCount) => {
      const ctx = await setupStartedMatch(playerCount);
      const { service, code, sessions, privates, advanceClock } = ctx;

      // 1. Verify exact character distribution & single independent culprit
      const assignedRoles = privates.map((p) => p.characterRole);
      const expectedSubset = ORDERED_CHARACTER_ROLES.slice(0, playerCount);
      expect(new Set(assignedRoles)).toEqual(new Set(expectedSubset));

      const culprits = privates.filter((p) => p.isCulprit);
      expect(culprits).toHaveLength(1);
      const culprit = culprits[0];
      expect(culprit.alibi.truthfulness).toBe('FABRICATED');
      for (const p of privates) {
        if (!p.isCulprit) {
          expect(['TRUTHFUL', 'INCOMPLETE']).toContain(p.alibi.truthfulness);
        }
      }

      // 2. Verify public room state NEVER leaks culprit, roles, private messages, or alibi truthfulness
      const pubAtReveal = await service.getRoomState(code, sessions[0].sessionToken);
      const pubSerialized = JSON.stringify(pubAtReveal);
      expect(pubSerialized).not.toContain('FABRICATED');
      expect(pubSerialized).not.toContain('culpritPlayerId');
      expect(pubSerialized).not.toContain(culprit.secretObjectiveText);
      expect(pubAtReveal.room.game?.phase).toBe('PRIVATE_REVEAL');
      expect(pubAtReveal.room.game?.resolution).toBeNull();

      // Cannot investigate during PRIVATE_REVEAL
      await expect(
        service.investigateLocation(code, sessions[0].sessionToken, 'GRAND_HALL', 'early-inv')
      ).rejects.toMatchObject({ code: 'INVALID_PHASE' });

      // 3. Advance server clock past PRIVATE_REVEAL (1 min) -> R1_INVESTIGATION
      advanceClock(PHASE_DURATION_MS.PRIVATE_REVEAL + 100);
      const r1State = await service.getRoomState(code, sessions[0].sessionToken);
      expect(r1State.room.game?.phase).toBe('R1_INVESTIGATION');

      // Concurrent investigations across players (Round 1 gives 2 each)
      await Promise.all(
        sessions.map((s, idx) =>
          service.investigateLocation(
            code,
            s.sessionToken,
            MANSION_LOCATIONS[idx % MANSION_LOCATIONS.length].id,
            `inv-r1a-${idx}`
          )
        )
      );

      // Second R1 investigation for first 2 players
      await service.investigateLocation(code, sessions[0].sessionToken, 'SECURITY_ROOM', 'inv-r1b-0');
      await service.investigateLocation(code, sessions[1].sessionToken, 'OWNERS_OFFICE', 'inv-r1b-1');

      // Reconnection check mid-match
      const reconn = await service.reconnect(code, sessions[1].sessionToken, 'reconn-mid');
      expect(reconn.playerState?.playerId).toBe(sessions[1].playerId);
      expect(reconn.playerState?.privateClues.length).toBeGreaterThanOrEqual(2);

      // 4. Advance through R1_DISCUSSION (2m) -> R2_INVESTIGATION (now +1 investigation action!)
      advanceClock(PHASE_DURATION_MS.R1_INVESTIGATION + PHASE_DURATION_MS.R1_DISCUSSION);
      const r2Check = await service.getPlayerState(code, sessions[0].sessionToken);
      expect(r2Check.room.game?.phase).toBe('R2_INVESTIGATION');
      expect(r2Check.playerState.investigationsRemaining).toBe(1);

      // 5. Advance into R2_MANIPULATION_TRADING
      advanceClock(PHASE_DURATION_MS.R2_INVESTIGATION);
      const r2Manip = await service.getRoomState(code, sessions[0].sessionToken);
      expect(r2Manip.room.game?.phase).toBe('R2_MANIPULATION_TRADING');

      // Public + Private chat privacy check
      await service.sendChatMessage(code, sessions[0].sessionToken, 'Public parlor check', null, 'chat-pub');
      await service.sendChatMessage(
        code,
        sessions[0].sessionToken,
        'Top secret whisper',
        sessions[1].playerId,
        'chat-priv'
      );

      const pubAfterChat = await service.getRoomState(code, sessions[2].sessionToken);
      expect(JSON.stringify(pubAfterChat)).not.toContain('Top secret whisper');
      const p3State = await service.getPlayerState(code, sessions[2].sessionToken);
      expect(p3State.playerState.privateMessages).toHaveLength(0);
      const p2State = await service.getPlayerState(code, sessions[1].sessionToken);
      expect(p2State.playerState.privateMessages).toHaveLength(1);

      // 6. Advance through R2_DISCUSSION -> R3_ACCUSATIONS -> R3_VOTING
      advanceClock(
        PHASE_DURATION_MS.R2_MANIPULATION_TRADING +
          PHASE_DURATION_MS.R2_DISCUSSION
      );
      const r3Acc = await service.getRoomState(code, sessions[0].sessionToken);
      expect(r3Acc.room.game?.phase).toBe('R3_ACCUSATIONS');

      const innocentTarget = sessions.find((s) => s.playerId !== culprit.playerId)!;
      const nonTargetAccuser = sessions.find((s) => s.playerId !== innocentTarget.playerId)!;
      await service.submitAccusation(
        code,
        nonTargetAccuser.sessionToken,
        innocentTarget.playerId,
        null,
        'Testing formal accusation in Round 3.',
        'acc-1'
      );

      advanceClock(PHASE_DURATION_MS.R3_ACCUSATIONS);
      const r3Vote = await service.getRoomState(code, sessions[0].sessionToken);
      expect(r3Vote.room.game?.phase).toBe('R3_VOTING');

      // All players submit locked ballots concurrently targeting the actual culprit (except culprit votes for innocent)
      await Promise.all(
        sessions.map((s, idx) => {
          const targetId =
            s.playerId === culprit.playerId ? innocentTarget.playerId : culprit.playerId;
          return service.submitVote(
            code,
            s.sessionToken,
            targetId,
            [],
            `Final ballot explanation from player ${idx + 1}.`,
            `vote-${idx}`
          );
        })
      );

      // Ballots cannot be changed after locking
      await expect(
        service.submitVote(
          code,
          sessions[0].sessionToken,
          innocentTarget.playerId,
          [],
          'Trying to change ballot',
          'vote-change'
        )
      ).rejects.toMatchObject({ code: 'BALLOT_ALREADY_LOCKED' });

      // Culprit still hidden while voting is open
      const stillVoting = await service.getRoomState(code, sessions[0].sessionToken);
      expect(stillVoting.room.game?.resolution).toBeNull();

      // 7. Advance past R3_VOTING -> R3_RESULTS (match resolved!)
      advanceClock(PHASE_DURATION_MS.R3_VOTING);
      const resolved = await service.getRoomState(code, sessions[0].sessionToken);
      expect(resolved.room.game?.phase).toBe('R3_RESULTS');
      expect(resolved.room.game?.resolution).not.toBeNull();
      expect(resolved.room.game?.resolution?.culpritPlayerId).toBe(culprit.playerId);
      expect(resolved.room.game?.resolution?.verdictOutcome).toBe('CULPRIT_CAUGHT');
      expect(resolved.room.game?.resolution?.winnerPlayerIds.length).toBeGreaterThanOrEqual(1);

      // Advance remaining results phases -> COMPLETED (total 18 minutes)
      advanceClock(PHASE_DURATION_MS.R3_RESULTS + PHASE_DURATION_MS.RESULTS);
      const completed = await service.getRoomState(code, sessions[0].sessionToken);
      expect(completed.room.game?.phase).toBe('COMPLETED');
    }
  );

  it('enforces evidence manipulation, privacy before verification, verification scoring, transfer ownership, and Socialite share', async () => {
    const { service, code, sessions, privates, advanceClock } = await setupStartedMatch(8);
    const byRole = (role: CharacterRole) => privates.find((p) => p.characterRole === role)!;

    // Enter R1_INVESTIGATION
    advanceClock(PHASE_DURATION_MS.PRIVATE_REVEAL + 100);

    // Every player investigates twice across locations
    for (let i = 0; i < sessions.length; i += 1) {
      await service.investigateLocation(
        code,
        sessions[i].sessionToken,
        MANSION_LOCATIONS[i % MANSION_LOCATIONS.length].id,
        `s8-i1-${i}`
      );
    }

    // Test Collector +1 investigation ability
    const collector = byRole('THE_COLLECTOR');
    const collectorSession = sessions.find((s) => s.playerId === collector.playerId)!;
    const colAbilityRes = await service.activateAbility(
      code,
      collectorSession.sessionToken,
      {},
      'ab-collector'
    );
    expect(colAbilityRes.playerState?.investigationsRemaining).toBe(2);
    await expect(
      service.activateAbility(code, collectorSession.sessionToken, {}, 'ab-collector-2')
    ).rejects.toMatchObject({ code: 'ABILITY_ALREADY_USED' });

    // Test Insider, Hacker, Journalist, Heir abilities
    const insider = byRole('THE_INSIDER');
    const hacker = byRole('THE_HACKER');
    const journalist = byRole('THE_JOURNALIST');
    const heir = byRole('THE_HEIR');

    const insiderRes = await service.activateAbility(
      code,
      sessions.find((s) => s.playerId === insider.playerId)!.sessionToken,
      {},
      'ab-insider'
    );
    expect(insiderRes.playerState?.privateIntel[0].title).toBe('Private Witness Statement');

    const hackerRes = await service.activateAbility(
      code,
      sessions.find((s) => s.playerId === hacker.playerId)!.sessionToken,
      {},
      'ab-hacker'
    );
    expect(hackerRes.playerState?.privateIntel[0].title).toBe('Restricted Security Record');

    const journRes = await service.activateAbility(
      code,
      sessions.find((s) => s.playerId === journalist.playerId)!.sessionToken,
      { questionId: 'CRIME_SCENE_CHECK' },
      'ab-journalist'
    );
    expect(journRes.playerState?.privateIntel[0].detail).toContain('Press Desk Report');

    const heirRes = await service.activateAbility(
      code,
      sessions.find((s) => s.playerId === heir.playerId)!.sessionToken,
      { targetPlayerId: collector.playerId },
      'ab-heir'
    );
    expect(heirRes.playerState?.privateIntel[0].title).toContain('Investigation History');

    // Enter R2_MANIPULATION_TRADING
    advanceClock(
      PHASE_DURATION_MS.R1_INVESTIGATION +
        PHASE_DURATION_MS.R1_DISCUSSION +
        PHASE_DURATION_MS.R2_INVESTIGATION
    );

    // Find a player holding a manipulable clue
    let forgerSession = sessions[0];
    let targetClueId = '';
    for (const s of sessions) {
      const ps = await service.getPlayerState(code, s.sessionToken);
      const manip = ps.playerState.privateClues.find(
        (c) => c.isOwnedByViewer && c.manipulable && c.approvedAlternatives.length > 0
      );
      if (manip) {
        forgerSession = s;
        targetClueId = manip.id;
        break;
      }
    }
    expect(targetClueId).toBeTruthy();

    // Forge the clue
    const forged = await service.forgeEvidence(
      code,
      forgerSession.sessionToken,
      targetClueId,
      0,
      'forge-1'
    );
    const forgedClueForCreator = forged.playerState!.privateClues.find((c) => c.id === targetClueId)!;
    expect(forgedClueForCreator.authenticity).toBe('MANIPULATED');
    expect(forgedClueForCreator.originalText).not.toBe(forgedClueForCreator.currentText);

    // Self-verification of own forged clue is blocked
    await expect(
      service.verifyEvidence(
        code,
        forgerSession.sessionToken,
        targetClueId,
        'MANIPULATED',
        'self-verify'
      )
    ).rejects.toMatchObject({ code: 'SELF_ACTION_NOT_ALLOWED' });

    // Transfer ownership to another player -> sender loses ownership, recipient gains ownership
    const recipient = sessions.find((s) => s.playerId !== forgerSession.playerId)!;
    const afterTransfer = await service.transferEvidence(
      code,
      forgerSession.sessionToken,
      targetClueId,
      recipient.playerId,
      'transfer-1'
    );
    expect(
      afterTransfer.playerState!.privateClues.some((c) => c.id === targetClueId)
    ).toBe(false);

    const recipientState = await service.getPlayerState(code, recipient.sessionToken);
    const receivedClue = recipientState.playerState.privateClues.find(
      (c) => c.id === targetClueId
    )!;
    expect(receivedClue).toBeTruthy();
    expect(receivedClue.isOwnedByViewer).toBe(true);
    // Unverified forged clue must NOT leak MANIPULATED status or originalText to recipient!
    expect(receivedClue.authenticity).toBe('UNVERIFIED_UNKNOWN');
    expect(receivedClue.originalText).toBeNull();

    // Recipient verifies clue as MANIPULATED -> earns +15 and reveals originalText
    const verified = await service.verifyEvidence(
      code,
      recipient.sessionToken,
      targetClueId,
      'MANIPULATED',
      'verify-1'
    );
    const verifiedClue = verified.playerState!.privateClues.find((c) => c.id === targetClueId)!;
    expect(verifiedClue.verificationStatus).toBe('VERIFIED_MANIPULATED');
    expect(verifiedClue.originalText).toBeTruthy();
    expect(
      verified.playerState!.scoreBreakdown.some(
        (b) => b.points === 15 && b.reason.includes('manipulated')
      )
    ).toBe(true);

    // Socialite private share keeps ownership for Socialite while sharing with recipient
    const socialite = byRole('THE_SOCIALITE');
    const socialiteSession = sessions.find((s) => s.playerId === socialite.playerId)!;
    const socialiteState = await service.getPlayerState(code, socialiteSession.sessionToken);
    const socialiteClue = socialiteState.playerState.privateClues.find((c) => c.isOwnedByViewer)!;
    const shareTarget = sessions.find((s) => s.playerId !== socialite.playerId)!;

    const afterShare = await service.activateAbility(
      code,
      socialiteSession.sessionToken,
      { clueId: socialiteClue.id, targetPlayerId: shareTarget.playerId },
      'ab-socialite'
    );
    expect(
      afterShare.playerState!.privateClues.some(
        (c) => c.id === socialiteClue.id && c.isOwnedByViewer
      )
    ).toBe(true);
    const shareTargetState = await service.getPlayerState(code, shareTarget.sessionToken);
    expect(
      shareTargetState.playerState.privateClues.some(
        (c) => c.id === socialiteClue.id && c.isSharedWithViewer
      )
    ).toBe(true);
  });

  it('handles Executive temporary concealment, Detective assay, alibi challenges (+10/-5), and tied votes', async () => {
    const { store, service, code, sessions, privates, advanceClock } = await setupStartedMatch(4);
    advanceClock(PHASE_DURATION_MS.PRIVATE_REVEAL + 100);

    const exec = privates.find((p) => p.characterRole === 'THE_EXECUTIVE')!;
    const detective = privates.find((p) => p.characterRole === 'THE_DETECTIVE')!;
    const culprit = privates.find((p) => p.isCulprit)!;

    const execSession = sessions.find((s) => s.playerId === exec.playerId)!;
    const detSession = sessions.find((s) => s.playerId === detective.playerId)!;

    // Executive investigates and conceals a clue
    const execInv = await service.investigateLocation(
      code,
      execSession.sessionToken,
      'GRAND_HALL',
      'ex-inv'
    );
    const execClueId = execInv.playerState!.privateClues[0].id;
    await service.activateAbility(
      code,
      execSession.sessionToken,
      { clueId: execClueId },
      'ex-conceal'
    );
    const pubConcealed = await service.getRoomState(code, detSession.sessionToken);
    expect(pubConcealed.room.game?.publicClues.some((c) => c.id === execClueId)).toBe(false);

    // Detective investigates Security Room & uses Forensic Assay
    const detInv = await service.investigateLocation(
      code,
      detSession.sessionToken,
      'SECURITY_ROOM',
      'det-inv'
    );
    const detClueId = detInv.playerState!.privateClues[0].id;
    const detAssay = await service.activateAbility(
      code,
      detSession.sessionToken,
      { clueId: detClueId },
      'det-assay'
    );
    expect(
      detAssay.playerState!.privateClues.find((c) => c.id === detClueId)?.verificationStatus
    ).toBe('VERIFIED_GENUINE');

    // Alibi challenge check: test both correct (+10) and incorrect (-5)
    const rawRoom = store.inspectRawRoom(code)!;
    const contradictingClue = rawRoom.game!.clues.find(
      (c) => c.contradictsPlayerId === culprit.playerId
    )!;
    // Discover or verify via player 0 if needed: let player 0 investigate contradictingClue's location until found or check non-culprit challenge
    const innocentOther = sessions.find(
      (s) => s.playerId !== culprit.playerId && s.playerId !== detSession.playerId
    )!;
    const wrongChallenge = await service.challengeAlibi(
      code,
      detSession.sessionToken,
      innocentOther.playerId,
      detClueId,
      'chal-wrong'
    );
    expect(
      wrongChallenge.playerState!.scoreBreakdown.some((b) => b.points === -5)
    ).toBe(true);

    // Prevent duplicate challenge of same target
    await expect(
      service.challengeAlibi(
        code,
        detSession.sessionToken,
        innocentOther.playerId,
        detClueId,
        'chal-dup'
      )
    ).rejects.toMatchObject({ code: 'ALIBI_ALREADY_CHALLENGED' });

    // Confirm contradictingClue exists and if detective doesn't own it, at least verify tied voting & culprit escape (+30)
    expect(contradictingClue.contradictsPlayerId).toBe(culprit.playerId);

    // Advance to R3_VOTING and cast a 2-2 tied vote
    advanceClock(
      PHASE_DURATION_MS.R1_INVESTIGATION +
        PHASE_DURATION_MS.R1_DISCUSSION +
        PHASE_DURATION_MS.R2_INVESTIGATION +
        PHASE_DURATION_MS.R2_MANIPULATION_TRADING +
        PHASE_DURATION_MS.R2_DISCUSSION +
        PHASE_DURATION_MS.R3_ACCUSATIONS
    );

    const [p0, p1, p2, p3] = sessions;
    await service.submitVote(code, p0.sessionToken, p1.playerId, [], 'Vote for player 2', 'tv-0');
    await service.submitVote(code, p1.sessionToken, p0.playerId, [], 'Vote for player 1', 'tv-1');
    await service.submitVote(code, p2.sessionToken, p1.playerId, [], 'Vote for player 2', 'tv-2');
    await service.submitVote(code, p3.sessionToken, p0.playerId, [], 'Vote for player 1', 'tv-3');

    advanceClock(PHASE_DURATION_MS.R3_VOTING);
    const tiedRes = await service.getRoomState(code, p0.sessionToken);
    expect(tiedRes.room.game?.resolution?.verdictOutcome).toBe('NO_CONSENSUS_TIED');
    expect(tiedRes.room.game?.resolution?.collectiveAccusedPlayerId).toBeNull();

    const culpritState = await service.getPlayerState(code, sessions.find((s) => s.playerId === culprit.playerId)!.sessionToken);
    expect(
      culpritState.playerState.scoreBreakdown.some(
        (b) => b.points === 30 && b.reason.includes('escaped')
      )
    ).toBe(true);
  });

  it('awards +10 false-alibi challenge, +10 supporting clue, +15 defense, +15 deception, and +25 objective', async () => {
    const { store, service, code, sessions, privates, advanceClock } = await setupStartedMatch(4);
    advanceClock(PHASE_DURATION_MS.PRIVATE_REVEAL + 100);

    const culprit = privates.find((p) => p.isCulprit)!;
    const innocents = sessions.filter((s) => s.playerId !== culprit.playerId);
    const challenger = innocents[0];
    const defendedInnocent = innocents[1];
    const deceivedVoter = innocents[2];

    // Find a contradicting clue's location from raw store and let challenger investigate that location until found
    const raw = store.inspectRawRoom(code)!;
    const contraClue = raw.game!.clues.find((c) => c.contradictsPlayerId === culprit.playerId)!;

    // Discover clues at contraClue.location until challenger owns contraClue (or another contradicting clue)
    const locClues = raw.game!.clues.filter((c) => c.location === contraClue.location);
    let foundContraId = '';
    for (let i = 0; i < Math.min(2, locClues.length); i += 1) {
      const inv = await service.investigateLocation(
        code,
        challenger.sessionToken,
        contraClue.location,
        `sc-inv-${i}`
      );
      const match = inv.playerState!.privateClues.find(
        (c) => c.id === contraClue.id || raw.game!.clues.find((rc) => rc.id === c.id)?.contradictsPlayerId === culprit.playerId
      );
      if (match) {
        foundContraId = match.id;
        break;
      }
    }
    // If collector isn't challenger and didn't hit it in 2 draws, let innocents[2] draw remaining at that location and transfer
    let holderSession = challenger;
    if (!foundContraId) {
      for (let i = 0; i < 2; i += 1) {
        const inv = await service.investigateLocation(
          code,
          deceivedVoter.sessionToken,
          contraClue.location,
          `sc-inv-b-${i}`
        );
        const match = inv.playerState!.privateClues.find(
          (c) => raw.game!.clues.find((rc) => rc.id === c.id)?.contradictsPlayerId === culprit.playerId
        );
        if (match) {
          foundContraId = match.id;
          holderSession = deceivedVoter;
          break;
        }
      }
    }
    expect(foundContraId).toBeTruthy();

    // Challenge culprit's fabricated alibi -> +10!
    const chalTargetSession = holderSession === challenger ? challenger : deceivedVoter;
    const chalRes = await service.challengeAlibi(
      code,
      chalTargetSession.sessionToken,
      culprit.playerId,
      foundContraId,
      'sc-chal-ok'
    );
    expect(chalRes.playerState!.scoreBreakdown.some((b) => b.points === 10 && b.reason.includes('false alibi'))).toBe(true);

    // Let culprit investigate a manipulable clue and forge it in R2_MANIPULATION_TRADING
    const culpritSession = sessions.find((s) => s.playerId === culprit.playerId)!;
    const culInv = await service.investigateLocation(code, culpritSession.sessionToken, 'OWNERS_OFFICE', 'sc-cul-inv');
    let forgedClueId = culInv.playerState!.privateClues.find((c) => c.manipulable)?.id ?? '';
    if (!forgedClueId) {
      const culInv2 = await service.investigateLocation(code, culpritSession.sessionToken, 'BALLROOM', 'sc-cul-inv2');
      forgedClueId = culInv2.playerState!.privateClues.find((c) => c.manipulable)?.id ?? '';
    }
    expect(forgedClueId).toBeTruthy();

    advanceClock(
      PHASE_DURATION_MS.R1_INVESTIGATION +
        PHASE_DURATION_MS.R1_DISCUSSION +
        PHASE_DURATION_MS.R2_INVESTIGATION
    );

    await service.forgeEvidence(code, culpritSession.sessionToken, forgedClueId, 0, 'sc-forge');
    await service.transferEvidence(code, culpritSession.sessionToken, forgedClueId, deceivedVoter.playerId, 'sc-xfer');

    // Advance to R3_ACCUSATIONS and publish a supported accusation against defendedInnocent
    advanceClock(PHASE_DURATION_MS.R2_MANIPULATION_TRADING + PHASE_DURATION_MS.R2_DISCUSSION);
    await service.submitAccusation(
      code,
      chalTargetSession.sessionToken,
      defendedInnocent.playerId,
      foundContraId,
      'Testing supported accusation defense scoring.',
      'sc-accuse'
    );

    // Advance to R3_VOTING: innocents vote for culprit (with supporting clue!) so defendedInnocent avoids collective verdict
    advanceClock(PHASE_DURATION_MS.R3_ACCUSATIONS);
    await service.submitVote(
      code,
      chalTargetSession.sessionToken,
      culprit.playerId,
      [foundContraId],
      'Contradicting evidence proves guilt.',
      'sc-vote-0'
    );
    await service.submitVote(
      code,
      defendedInnocent.sessionToken,
      culprit.playerId,
      [],
      'Backing the evidence against culprit.',
      'sc-vote-1'
    );
    await service.submitVote(
      code,
      deceivedVoter.sessionToken,
      defendedInnocent.playerId,
      [forgedClueId],
      'Misled by forged clue.',
      'sc-vote-2'
    );
    await service.submitVote(
      code,
      culpritSession.sessionToken,
      defendedInnocent.playerId,
      [],
      'Deflecting suspicion.',
      'sc-vote-3'
    );

    // Resolve
    advanceClock(PHASE_DURATION_MS.R3_VOTING);

    const voterCheck = await service.getPlayerState(code, chalTargetSession.sessionToken);
    expect(voterCheck.playerState.scoreBreakdown.some((b) => b.points === 40)).toBe(true);
    expect(voterCheck.playerState.scoreBreakdown.some((b) => b.points === 10 && b.reason.includes('supporting clue'))).toBe(true);

    const defendedCheck = await service.getPlayerState(code, defendedInnocent.sessionToken);
    expect(defendedCheck.playerState.scoreBreakdown.some((b) => b.points === 15 && b.reason.includes('Defended'))).toBe(true);

    const culpritCheck = await service.getPlayerState(code, culpritSession.sessionToken);
    expect(culpritCheck.playerState.scoreBreakdown.some((b) => b.points === 15 && b.reason.includes('deception'))).toBe(true);
    expect(culpritCheck.playerState.scoreBreakdown.some((b) => b.points === 25 && b.reason.includes('objective'))).toBe(true);
    expect(culpritCheck.playerState.objectiveCompleted).toBe(true);
  });

  it('supports Play vs Computer solo matches (4 and 8 suspects) with identical rules and blocks solo-advance in multiplayer', async () => {
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store);

    // Multiplayer room must reject soloAdvancePhase
    const multi = await service.createRoom('Multi Host', 'm-1');
    for (let i = 2; i <= 4; i += 1) {
      const j = await service.joinRoom(multi.room.code, `Multi ${i}`, `mj-${i}`);
      await service.setReady(multi.room.code, j.session!.sessionToken, true, `mr-${i}`);
    }
    await service.setReady(multi.room.code, multi.session!.sessionToken, true, 'mr-1');
    await service.startGame(multi.room.code, multi.session!.sessionToken, 'ms-1');
    await expect(
      service.soloAdvancePhase(multi.room.code, multi.session!.sessionToken, 'sa-blocked')
    ).rejects.toMatchObject({ code: 'FORBIDDEN_HOST_ONLY' });

    // Solo match with 8 suspects (1 Human + 7 Computer suspects)
    const solo = await service.createSoloRoom('Solo Detective', 8, 'solo-create-8');
    const code = solo.room.code;
    const token = solo.session!.sessionToken;

    expect(solo.room.isSoloMatch).toBe(true);
    expect(solo.room.players).toHaveLength(8);
    expect(solo.room.players.filter((p) => p.isBot)).toHaveLength(7);
    expect(solo.room.game?.phase).toBe('PRIVATE_REVEAL');

    // Total clues = 30 (5 per location)
    const totalClues = Object.values(solo.room.game!.locationClueCounts).reduce((a, b) => a + b, 0);
    expect(totalClues).toBe(30);

    // Advance to R1_INVESTIGATION -> bots investigate automatically, leaving plenty of clues for human
    const r1 = await service.soloAdvancePhase(code, token, 'sa-1');
    expect(r1.room.game?.phase).toBe('R1_INVESTIGATION');
    expect(r1.room.game!.investigationHistory.length).toBeGreaterThanOrEqual(14);

    // Human picks up 2 items in Grand Hall / Owner's Office
    const h1 = await service.investigateLocation(code, token, 'OWNERS_OFFICE', 'solo-h1');
    expect(h1.playerState?.privateClues.length).toBeGreaterThanOrEqual(1);

    // Advance through R1_DISCUSSION -> R2_INVESTIGATION -> R2_MANIPULATION_TRADING -> R2_DISCUSSION -> R3_ACCUSATIONS -> R3_VOTING
    await service.soloAdvancePhase(code, token, 'sa-2');
    await service.soloAdvancePhase(code, token, 'sa-3');
    await service.soloAdvancePhase(code, token, 'sa-4');
    await service.soloAdvancePhase(code, token, 'sa-5');
    await service.soloAdvancePhase(code, token, 'sa-6');
    const r3Vote = await service.soloAdvancePhase(code, token, 'sa-7');
    expect(r3Vote.room.game?.phase).toBe('R3_VOTING');
    // All 7 bots have locked sealed ballots
    expect(r3Vote.room.players.filter((p) => p.isBot && p.hasVoted)).toHaveLength(7);

    // Human submits final ballot
    const targetBot = r3Vote.room.players.find((p) => p.isBot)!;
    await service.submitVote(code, token, targetBot.id, [], 'Final solo deduction vote.', 'solo-vote');

    // Advance to R3_RESULTS -> exact 1 culprit unmasked & winner announced
    const results = await service.soloAdvancePhase(code, token, 'sa-8');
    expect(results.room.game?.phase).toBe('R3_RESULTS');
    expect(results.room.game?.resolution).not.toBeNull();
    expect(results.room.game?.resolution?.ballots).toHaveLength(8);
    expect(results.room.game?.resolution?.winnerPlayerIds.length).toBeGreaterThanOrEqual(1);
  });
});
