import { describe, expect, it } from 'vitest';
import { InMemoryCasBlobStore } from '../netlify/lib/blobs';
import { RoomService, RoomServiceError } from '../netlify/lib/roomService';

async function expectServiceError(
  fn: Promise<unknown>,
  expectedCode: string,
  expectedStatus?: number
): Promise<void> {
  let caught: unknown;
  try {
    await fn;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(RoomServiceError);
  const serviceErr = caught as RoomServiceError;
  expect(serviceErr.code).toBe(expectedCode);
  if (expectedStatus !== undefined) {
    expect(serviceErr.status).toBe(expectedStatus);
  }
}

describe('THE LAST ALIBI — Stage 2 Multiplayer Server', () => {
  it('supports host room creation, 3 additional players joining, ready/unready, and host start', async () => {
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store);

    // 1. Host creates room
    const hostRes = await service.createRoom('Inspector Noir', 'req-create-1');
    const code = hostRes.room.code;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(hostRes.room.players).toHaveLength(1);
    expect(hostRes.room.players[0].isHost).toBe(true);
    expect(hostRes.session?.sessionToken).toBeTruthy();

    // 2. Three additional players join from separate sessions
    const p2 = await service.joinRoom(code, 'Lady Scarlet', 'req-join-2');
    const p3 = await service.joinRoom(code, 'Doctor Plum', 'req-join-3');
    const p4 = await service.joinRoom(code, 'Colonel Brass', 'req-join-4');

    const ids = new Set([
      hostRes.session!.playerId,
      p2.session!.playerId,
      p3.session!.playerId,
      p4.session!.playerId,
    ]);
    expect(ids.size).toBe(4);
    expect(p4.room.players).toHaveLength(4);

    // 3. Ready/unready changes & start blocked until 4 are ready
    await service.setReady(code, hostRes.session!.sessionToken, true, 'req-r1');
    await service.setReady(code, p2.session!.sessionToken, true, 'req-r2');
    await service.setReady(code, p3.session!.sessionToken, true, 'req-r3');

    // Only 3 ready -> host cannot start yet
    await expectServiceError(
      service.startGame(code, hostRes.session!.sessionToken, 'req-start-early'),
      'NOT_ENOUGH_READY_PLAYERS',
      409
    );

    // Player 3 toggles unready then back to ready
    const afterUnready = await service.setReady(code, p3.session!.sessionToken, false, 'req-r3-off');
    expect(afterUnready.room.readyCount).toBe(2);
    await service.setReady(code, p3.session!.sessionToken, true, 'req-r3-on');

    // Player 4 marks ready -> 4 ready
    const ready4 = await service.setReady(code, p4.session!.sessionToken, true, 'req-r4');
    expect(ready4.room.readyCount).toBe(4);
    expect(ready4.room.canStart).toBe(true);

    // 4. Host starts the game
    const started = await service.startGame(code, hostRes.session!.sessionToken, 'req-start-ok');
    expect(started.room.status).toBe('STARTED');
    expect(started.room.startedAt).toBeTruthy();

    // 5a. Fifth player attempting to join a started room is rejected
    await expectServiceError(
      service.joinRoom(code, 'Late Arrival', 'req-join-5'),
      'ROOM_ALREADY_STARTED',
      409
    );
  });

  it('rejects a 9th player attempting to join a full 8-player room', async () => {
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store);

    const host = await service.createRoom('Host One', 'c1');
    const code = host.room.code;

    for (let i = 2; i <= 8; i += 1) {
      await service.joinRoom(code, `Suspect ${i}`, `j-${i}`);
    }

    const state = await service.getRoomState(code, host.session!.sessionToken);
    expect(state.room.players).toHaveLength(8);

    await expectServiceError(
      service.joinRoom(code, 'Suspect 9', 'j-9'),
      'ROOM_FULL',
      409
    );
  });

  it('handles duplicate room code collisions atomically and rejects invalid/non-existent codes', async () => {
    const store = new InMemoryCasBlobStore();
    const sequence = ['ABC234', 'ABC234', 'XYZ789'];
    let idx = 0;
    const service = new RoomService(store, {
      codeGenerator: () => sequence[idx++] ?? 'MNP456',
    });

    const first = await service.createRoom('First Host', 'create-a');
    expect(first.room.code).toBe('ABC234');

    // Second create attempts ABC234 first, sees collision via onlyIfNew, allocates XYZ789
    const second = await service.createRoom('Second Host', 'create-b');
    expect(second.room.code).toBe('XYZ789');
    expect(store.conflictCount).toBeGreaterThanOrEqual(1);

    // Invalid codes
    await expectServiceError(service.joinRoom('123', 'Bad Code'), 'INVALID_ROOM_CODE', 400);
    await expectServiceError(service.joinRoom('00000O', 'Ambiguous'), 'INVALID_ROOM_CODE', 400);
    await expectServiceError(service.getRoomState('!@#$%^'), 'INVALID_ROOM_CODE', 400);

    // Non-existent valid code
    await expectServiceError(service.joinRoom('K7M4XP', 'Ghost'), 'ROOM_NOT_FOUND', 404);
  });

  it('resolves two simultaneous updates cleanly via optimistic concurrency control (ETag)', async () => {
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store);

    const host = await service.createRoom('Host Alpha', 'create-occ');
    const code = host.room.code;

    // Simultaneous joins
    const [j2, j3, j4] = await Promise.all([
      service.joinRoom(code, 'Player Two', 'occ-j2'),
      service.joinRoom(code, 'Player Three', 'occ-j3'),
      service.joinRoom(code, 'Player Four', 'occ-j4'),
    ]);

    expect(j2.session?.playerId).toBeTruthy();
    expect(j3.session?.playerId).toBeTruthy();
    expect(j4.session?.playerId).toBeTruthy();

    // Simultaneous ready toggles
    await Promise.all([
      service.setReady(code, host.session!.sessionToken, true, 'occ-r1'),
      service.setReady(code, j2.session!.sessionToken, true, 'occ-r2'),
      service.setReady(code, j3.session!.sessionToken, true, 'occ-r3'),
      service.setReady(code, j4.session!.sessionToken, true, 'occ-r4'),
    ]);

    const finalState = await service.getRoomState(code, host.session!.sessionToken);
    expect(finalState.room.players).toHaveLength(4);
    expect(finalState.room.readyCount).toBe(4);
    expect(store.conflictCount).toBeGreaterThan(0);
  });

  it('supports player refresh/reconnection and prevents duplicate request replays', async () => {
    let clock = 1_700_000_000_000;
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store, { now: () => clock });

    const host = await service.createRoom('Detective', 'create-reconn');
    const code = host.room.code;

    // Duplicate join request with same requestId must not create a 2nd player
    const join1 = await service.joinRoom(code, 'Witness', 'dup-join-key');
    const join2 = await service.joinRoom(code, 'Witness', 'dup-join-key');
    expect(join2.idempotentReplay).toBe(true);
    expect(join2.room.players).toHaveLength(2);

    // Advance time beyond connected window, then reconnect
    clock += 20_000;
    const staleView = await service.getRoomState(code, host.session!.sessionToken);
    const witnessBefore = staleView.room.players.find((p) => p.id === join1.session!.playerId);
    expect(witnessBefore?.isConnected).toBe(false);

    const reconnected = await service.reconnect(code, join1.session!.sessionToken, 'reconn-1');
    const witnessAfter = reconnected.room.players.find((p) => p.id === join1.session!.playerId);
    expect(witnessAfter?.isConnected).toBe(true);
    expect(reconnected.room.viewer?.playerId).toBe(join1.session!.playerId);

    // Wrong token cannot reconnect
    await expectServiceError(
      service.reconnect(code, 'forged-session-token', 'reconn-bad'),
      'PLAYER_NOT_IN_ROOM',
      403
    );
  });

  it('blocks non-host start attempts and never leaks tokens or private fields in public state', async () => {
    const store = new InMemoryCasBlobStore();
    const service = new RoomService(store);

    const host = await service.createRoom('Host', 'sec-1');
    const code = host.room.code;
    const p2 = await service.joinRoom(code, 'Guest 2', 'sec-2');
    const p3 = await service.joinRoom(code, 'Guest 3', 'sec-3');
    const p4 = await service.joinRoom(code, 'Guest 4', 'sec-4');

    await Promise.all([
      service.setReady(code, host.session!.sessionToken, true),
      service.setReady(code, p2.session!.sessionToken, true),
      service.setReady(code, p3.session!.sessionToken, true),
      service.setReady(code, p4.session!.sessionToken, true),
    ]);

    // Non-host attempting host-only action
    await expectServiceError(
      service.startGame(code, p2.session!.sessionToken, 'non-host-start'),
      'FORBIDDEN_HOST_ONLY',
      403
    );

    // Unauthenticated start attempt
    await expectServiceError(service.startGame(code, null), 'UNAUTHORIZED', 401);

    // Verify public state serialization contains zero private fields
    const publicState = await service.getRoomState(code, p2.session!.sessionToken);
    const serialized = JSON.stringify(publicState);
    expect(serialized).not.toContain('tokenHash');
    expect(serialized).not.toContain('sessionToken');
    expect(serialized).not.toContain('secretRole');
    expect(serialized).not.toContain('secretObjective');
    expect(serialized).not.toContain('recentRequests');

    // Also verify raw stored room actually stores hashed tokens (not plaintext tokens)
    const raw = store.inspectRawRoom(code);
    expect(raw).not.toBeNull();
    expect(raw!.players[0].tokenHash).not.toBe(host.session!.sessionToken);
    expect(raw!.players[0].tokenHash).toHaveLength(64);
  });
});
