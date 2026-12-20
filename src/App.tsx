import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { GameView } from './components/GameView';
import { LandingPage } from './components/LandingPage';
import { LobbyView } from './components/LobbyView';
import { MysteryVfxBackdrop } from './components/MysteryVfxBackdrop';
import { VfxOverlay } from './components/VfxOverlay';
import type { SyncHealth } from './components/ConnectionBadge';
import {
  activateAbility,
  ApiClientError,
  challengeAlibi,
  createRequestId,
  createRoom,
  createSoloRoom,
  fetchPlayerState,
  fetchRoomState,
  forgeEvidence,
  investigateLocation,
  joinRoom,
  leaveRoom,
  reconnectRoom,
  sendChatMessage,
  setPlayerReady,
  soloAdvancePhase,
  startGame,
  submitAccusation,
  submitVote,
  transferEvidence,
  verifyEvidence,
} from './lib/api';
import { clearStoredSession, loadStoredSession, saveStoredSession } from './lib/session';
import { triggerVfx } from './lib/vfx';
import {
  POLL_INTERVAL_MS,
  type AuthSessionPayload,
  type ClueAuthenticity,
  type LocationId,
  type PrivatePlayerState,
  type PublicRoomState,
  type RoomMutationResponse,
} from './shared/types';
import { normalizeRoomCode } from './shared/validation';

function getRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeRoomCode(params.get('room'));
  } catch {
    return '';
  }
}

function updateUrlRoomCode(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API issues
  }
}

export default function App() {
  const [session, setSession] = useState<AuthSessionPayload | null>(() => loadStoredSession());
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [playerState, setPlayerState] = useState<PrivatePlayerState | null>(null);
  const [initialBootstrapping, setInitialBootstrapping] = useState<boolean>(
    () => loadStoredSession() !== null
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<'ready' | 'start' | 'leave' | null>(null);
  const [gameBusy, setGameBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [syncHealth, setSyncHealth] = useState<SyncHealth>('connected');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const initialUrlCode = useRef<string>(getRoomCodeFromUrl());
  const mutationLockRef = useRef<boolean>(false);
  const verdictVfxFiredRef = useRef<string | null>(null);

  // Trigger dramatic verdict reveal VFX once when resolution arrives
  useEffect(() => {
    const res = room?.game?.resolution;
    if (!res || !room) return;
    const key = `${room.code}:${res.resolvedAt}`;
    if (verdictVfxFiredRef.current === key) return;
    verdictVfxFiredRef.current = key;
    triggerVfx({
      type: 'VERDICT_REVEALED',
      title: `Culprit Unmasked: ${res.culpritDisplayName}`,
      subtitle: `Winner: ${res.winnerDisplayNames.join(' & ')}`,
    });
  }, [room]);

  const handleFatalSessionLoss = useCallback((message: string) => {
    clearStoredSession();
    setSession(null);
    setRoom(null);
    setPlayerState(null);
    updateUrlRoomCode(null);
    setErrorMessage(message);
  }, []);

  const applyMutationResult = useCallback((result: RoomMutationResponse) => {
    setRoom(result.room);
    if (result.playerState) {
      setPlayerState(result.playerState);
    }
    setLastSyncedAt(Date.now());
    setSyncHealth('connected');
  }, []);

  // Reconnect existing tab session on initial load / refresh
  useEffect(() => {
    const stored = loadStoredSession();
    if (!stored) {
      setInitialBootstrapping(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await reconnectRoom(stored.roomCode, stored.sessionToken, createRequestId());
        if (cancelled) return;
        applyMutationResult(res);
        updateUrlRoomCode(res.room.code);
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiClientError &&
          (err.code === 'ROOM_NOT_FOUND' ||
            err.code === 'PLAYER_NOT_IN_ROOM' ||
            err.code === 'UNAUTHORIZED')
        ) {
          handleFatalSessionLoss('Your previous room session is no longer active.');
        } else {
          setSyncHealth('reconnecting');
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to reconnect right now. Retrying...'
          );
        }
      } finally {
        if (!cancelled) {
          setInitialBootstrapping(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handleFatalSessionLoss, applyMutationResult]);

  // Polling synchronization loop when in a room
  const roomStatus = room?.status;
  useEffect(() => {
    if (!session || initialBootstrapping) return;

    let stopped = false;
    let timeoutId: number | undefined;
    let activeController: AbortController | null = null;

    const poll = async () => {
      if (stopped) return;
      activeController = new AbortController();
      setSyncHealth((prev) => (prev === 'reconnecting' ? 'reconnecting' : 'syncing'));

      try {
        if (roomStatus === 'STARTED') {
          const data = await fetchPlayerState(
            session.roomCode,
            session.sessionToken,
            activeController.signal
          );
          if (stopped) return;
          setRoom(data.room);
          setPlayerState(data.playerState);
        } else {
          const data = await fetchRoomState(
            session.roomCode,
            session.sessionToken,
            activeController.signal
          );
          if (stopped) return;
          setRoom(data.room);
          if (data.room.status === 'STARTED') {
            const priv = await fetchPlayerState(
              session.roomCode,
              session.sessionToken,
              activeController.signal
            );
            if (stopped) return;
            setRoom(priv.room);
            setPlayerState(priv.playerState);
          }
        }
        setSyncHealth('connected');
        setLastSyncedAt(Date.now());
      } catch (err) {
        if (stopped) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;

        if (
          err instanceof ApiClientError &&
          (err.code === 'ROOM_NOT_FOUND' ||
            err.code === 'PLAYER_NOT_IN_ROOM' ||
            err.code === 'UNAUTHORIZED')
        ) {
          handleFatalSessionLoss(err.message);
          return;
        }
        setSyncHealth('reconnecting');
      } finally {
        if (!stopped) {
          timeoutId = window.setTimeout(poll, POLL_INTERVAL_MS);
        }
      }
    };

    timeoutId = window.setTimeout(poll, POLL_INTERVAL_MS);

    return () => {
      stopped = true;
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      if (activeController) {
        activeController.abort();
      }
    };
  }, [session, roomStatus, initialBootstrapping, handleFatalSessionLoss]);

  const handleCreateRoom = async (displayName: string) => {
    if (mutationLockRef.current) return;
    mutationLockRef.current = true;
    setAuthLoading(true);
    setErrorMessage(null);

    try {
      const result = await createRoom(displayName, createRequestId());
      if (!result.session) {
        throw new Error('Server did not return a guest session.');
      }
      saveStoredSession(result.session);
      setSession(result.session);
      applyMutationResult(result);
      updateUrlRoomCode(result.room.code);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setAuthLoading(false);
      mutationLockRef.current = false;
    }
  };

  const handleCreateSoloRoom = async (displayName: string, totalPlayers: number) => {
    if (mutationLockRef.current) return;
    mutationLockRef.current = true;
    setAuthLoading(true);
    setErrorMessage(null);

    try {
      const result = await createSoloRoom(displayName, totalPlayers, createRequestId());
      if (!result.session) {
        throw new Error('Server did not return a guest session.');
      }
      saveStoredSession(result.session);
      setSession(result.session);
      applyMutationResult(result);
      updateUrlRoomCode(result.room.code);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start solo match.');
    } finally {
      setAuthLoading(false);
      mutationLockRef.current = false;
    }
  };

  const handleJoinRoom = async (roomCode: string, displayName: string) => {
    if (mutationLockRef.current) return;
    mutationLockRef.current = true;
    setAuthLoading(true);
    setErrorMessage(null);

    try {
      const result = await joinRoom(roomCode, displayName, createRequestId());
      if (!result.session) {
        throw new Error('Server did not return a guest session.');
      }
      saveStoredSession(result.session);
      setSession(result.session);
      applyMutationResult(result);
      updateUrlRoomCode(result.room.code);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to join room.');
    } finally {
      setAuthLoading(false);
      mutationLockRef.current = false;
    }
  };

  const handleToggleReady = async () => {
    if (!session || !room || !room.viewer || mutationLockRef.current) return;
    mutationLockRef.current = true;
    setActionLoading('ready');
    setErrorMessage(null);

    try {
      const nextReady = !room.viewer.isReady;
      const result = await setPlayerReady(
        session.roomCode,
        nextReady,
        session.sessionToken,
        createRequestId()
      );
      applyMutationResult(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update ready state.');
    } finally {
      setActionLoading(null);
      mutationLockRef.current = false;
    }
  };

  const handleStartGame = async () => {
    if (!session || !room || mutationLockRef.current) return;
    mutationLockRef.current = true;
    setActionLoading('start');
    setErrorMessage(null);

    try {
      const result = await startGame(session.roomCode, session.sessionToken, createRequestId());
      applyMutationResult(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start mystery.');
    } finally {
      setActionLoading(null);
      mutationLockRef.current = false;
    }
  };

  const handleLeaveRoom = async () => {
    if (!session || mutationLockRef.current) return;
    mutationLockRef.current = true;
    setActionLoading('leave');
    setErrorMessage(null);

    try {
      await leaveRoom(session.roomCode, session.sessionToken, createRequestId());
    } catch {
      // Allow local exit
    } finally {
      clearStoredSession();
      setSession(null);
      setRoom(null);
      setPlayerState(null);
      updateUrlRoomCode(null);
      setActionLoading(null);
      mutationLockRef.current = false;
    }
  };

  const handleExitStartedRoom = () => {
    clearStoredSession();
    setSession(null);
    setRoom(null);
    setPlayerState(null);
    updateUrlRoomCode(null);
    setErrorMessage(null);
  };

  const runGameAction = async (
    fn: (s: AuthSessionPayload) => Promise<RoomMutationResponse>,
    onSuccessVfx?: (res: RoomMutationResponse) => void
  ) => {
    if (!session || mutationLockRef.current) return;
    mutationLockRef.current = true;
    setGameBusy(true);
    setErrorMessage(null);
    try {
      const res = await fn(session);
      applyMutationResult(res);
      onSuccessVfx?.(res);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setGameBusy(false);
      mutationLockRef.current = false;
    }
  };

  if (initialBootstrapping) {
    return (
      <div className="noir-backdrop relative flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <MysteryVfxBackdrop />
        <div className="relative z-10 flex flex-col items-center">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="font-display mt-4 text-lg tracking-widest text-stone-200">
            RECONNECTING TO CASE ROOM
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Verifying your guest session with the server...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen">
      <MysteryVfxBackdrop />
      <VfxOverlay />
      <div className="relative z-10">
        {!session || !room ? (
          <LandingPage
            initialRoomCode={initialUrlCode.current}
            isLoading={authLoading}
            errorMessage={errorMessage}
            onDismissError={() => setErrorMessage(null)}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onCreateSoloRoom={handleCreateSoloRoom}
          />
        ) : room.status === 'STARTED' && playerState ? (
          <GameView
            room={room}
            playerState={playerState}
            syncHealth={syncHealth}
            lastSyncedAt={lastSyncedAt}
            busy={gameBusy}
            errorMessage={errorMessage}
            onDismissError={() => setErrorMessage(null)}
            onExitSession={handleExitStartedRoom}
            onSoloAdvance={() =>
              runGameAction((s) => soloAdvancePhase(s.roomCode, s.sessionToken, createRequestId()))
            }
            onInvestigate={(location: LocationId) =>
              runGameAction(
                (s) => investigateLocation(s.roomCode, location, s.sessionToken, createRequestId()),
                (res) => {
                  const newest = res.playerState?.privateClues.at(-1);
                  triggerVfx({
                    type: 'CLUE_DISCOVERED',
                    title: 'Evidence Uncovered (+10)',
                    subtitle: newest?.title ?? 'Added to your private vault',
                  });
                }
              )
            }
            onActivateAbility={(payload) =>
              runGameAction(
                (s) => activateAbility(s.roomCode, payload, s.sessionToken, createRequestId()),
                (res) => {
                  triggerVfx({
                    type: 'ABILITY_ACTIVATED',
                    title: `${res.playerState?.characterMeta.abilityName ?? 'Ability'} Activated`,
                    subtitle: 'Check your Private Intel Feed or Evidence Vault',
                  });
                }
              )
            }
            onForgeClue={(clueId: string, alternativeIndex: number) =>
              runGameAction(
                (s) =>
                  forgeEvidence(s.roomCode, clueId, alternativeIndex, s.sessionToken, createRequestId()),
                () => {
                  triggerVfx({
                    type: 'FORGERY_APPLIED',
                    title: 'Evidence Forged',
                    subtitle: 'Original text preserved on server; misleading copy active',
                  });
                }
              )
            }
            onVerifyClue={(clueId: string, claimedAuthenticity: ClueAuthenticity) =>
              runGameAction(
                (s) =>
                  verifyEvidence(
                    s.roomCode,
                    clueId,
                    claimedAuthenticity,
                    s.sessionToken,
                    createRequestId()
                  ),
                (res) => {
                  const updated = res.playerState?.privateClues.find((c) => c.id === clueId);
                  const isForged = updated?.verificationStatus === 'VERIFIED_MANIPULATED';
                  triggerVfx({
                    type: isForged ? 'CLUE_VERIFIED_FORGED' : 'CLUE_VERIFIED_GENUINE',
                    title: isForged ? 'Forgery Detected!' : 'Verified Genuine',
                    subtitle: updated?.title,
                  });
                }
              )
            }
            onChallengeAlibi={(targetPlayerId: string, supportingClueId: string) =>
              runGameAction(
                (s) =>
                  challengeAlibi(
                    s.roomCode,
                    targetPlayerId,
                    supportingClueId,
                    s.sessionToken,
                    createRequestId()
                  ),
                (res) => {
                  const target = res.room.game?.alibis.find((a) => a.playerId === targetPlayerId);
                  if (target?.confirmedFalse) {
                    triggerVfx({
                      type: 'ALIBI_SHATTERED',
                      title: 'Alibi Shattered (+10)!',
                      subtitle: `${target.displayName}'s alibi is confirmed fabricated`,
                    });
                  } else {
                    triggerVfx({
                      type: 'ALIBI_WRONG',
                      title: 'Challenge Failed (-5)',
                      subtitle: 'Evidence did not contradict this alibi',
                    });
                  }
                }
              )
            }
            onTransferClue={(clueId: string, recipientPlayerId: string) =>
              runGameAction((s) =>
                transferEvidence(
                  s.roomCode,
                  clueId,
                  recipientPlayerId,
                  s.sessionToken,
                  createRequestId()
                )
              )
            }
            onSendMessage={(text: string, recipientPlayerId: string | null) =>
              runGameAction((s) =>
                sendChatMessage(s.roomCode, text, recipientPlayerId, s.sessionToken, createRequestId())
              )
            }
            onSubmitAccusation={(
              targetPlayerId: string,
              supportingClueId: string | null,
              statement: string
            ) =>
              runGameAction(
                (s) =>
                  submitAccusation(
                    s.roomCode,
                    targetPlayerId,
                    supportingClueId,
                    statement,
                    s.sessionToken,
                    createRequestId()
                  ),
                () => {
                  const targetName =
                    room.players.find((p) => p.id === targetPlayerId)?.displayName ?? 'Suspect';
                  triggerVfx({
                    type: 'ACCUSATION_FILED',
                    title: 'Formal Accusation Published',
                    subtitle: `Accused: ${targetName}`,
                  });
                }
              )
            }
            onSubmitVote={(
              suspectedPlayerId: string,
              supportingClueIds: string[],
              explanation: string
            ) =>
              runGameAction(
                (s) =>
                  submitVote(
                    s.roomCode,
                    suspectedPlayerId,
                    supportingClueIds,
                    explanation,
                    s.sessionToken,
                    createRequestId()
                  ),
                () => {
                  triggerVfx({
                    type: 'BALLOT_LOCKED',
                    title: 'Final Ballot Sealed',
                    subtitle: 'Waiting for Round 3 verdict deadline',
                  });
                }
              )
            }
          />
        ) : (
          <LobbyView
            room={room}
            syncHealth={syncHealth}
            lastSyncedAt={lastSyncedAt}
            actionLoading={actionLoading}
            errorMessage={errorMessage}
            onDismissError={() => setErrorMessage(null)}
            onToggleReady={handleToggleReady}
            onStartGame={handleStartGame}
            onLeaveRoom={handleLeaveRoom}
          />
        )}
      </div>
    </div>
  );
}
