import type {
  ApiErrorResponse,
  ClueAuthenticity,
  ErrorCode,
  JournalistQuestionId,
  LocationId,
  PrivatePlayerState,
  PublicRoomState,
  RoomMutationResponse,
} from '../shared/types';

export class ApiClientError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

async function requestJson<T>(
  url: string,
  options: {
    method: 'GET' | 'POST';
    body?: Record<string, unknown>;
    sessionToken?: string | null;
    idempotencyKey?: string;
    signal?: AbortSignal;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.method === 'POST') {
    headers['Content-Type'] = 'application/json';
  }
  if (options.sessionToken) {
    headers['x-session-token'] = options.sessionToken;
  }
  if (options.idempotencyKey) {
    headers['x-idempotency-key'] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(0, 'INTERNAL_ERROR', 'Network connection lost. Retrying...');
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiClientError(response.status, 'INTERNAL_ERROR', 'Unexpected server response.');
  }

  if (!response.ok) {
    const errPayload = data as Partial<ApiErrorResponse>;
    const code = errPayload?.error?.code ?? 'INTERNAL_ERROR';
    const message = errPayload?.error?.message ?? `Request failed (${response.status}).`;
    throw new ApiClientError(response.status, code, message);
  }

  return data as T;
}

export async function createRoom(
  displayName: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-create', {
    method: 'POST',
    body: { displayName, requestId },
    idempotencyKey: requestId,
  });
}

export async function createSoloRoom(
  displayName: string,
  totalPlayers: number,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-create-solo', {
    method: 'POST',
    body: { displayName, totalPlayers, requestId },
    idempotencyKey: requestId,
  });
}

export async function soloAdvancePhase(
  code: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-solo-advance', {
    method: 'POST',
    body: { code, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function joinRoom(
  code: string,
  displayName: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-join', {
    method: 'POST',
    body: { code, displayName, requestId },
    idempotencyKey: requestId,
  });
}

export async function fetchRoomState(
  code: string,
  sessionToken?: string | null,
  signal?: AbortSignal
): Promise<{ room: PublicRoomState }> {
  const params = new URLSearchParams({ code });
  return requestJson<{ room: PublicRoomState }>(`/api/room-state?${params.toString()}`, {
    method: 'GET',
    sessionToken,
    signal,
  });
}

export async function fetchPlayerState(
  code: string,
  sessionToken: string,
  signal?: AbortSignal
): Promise<{ room: PublicRoomState; playerState: PrivatePlayerState }> {
  const params = new URLSearchParams({ code });
  return requestJson<{ room: PublicRoomState; playerState: PrivatePlayerState }>(
    `/api/player-state?${params.toString()}`,
    {
      method: 'GET',
      sessionToken,
      signal,
    }
  );
}

export async function setPlayerReady(
  code: string,
  ready: boolean,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-ready', {
    method: 'POST',
    body: { code, ready, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function startGame(
  code: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-start', {
    method: 'POST',
    body: { code, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function reconnectRoom(
  code: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/room-reconnect', {
    method: 'POST',
    body: { code, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function leaveRoom(
  code: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/room-leave', {
    method: 'POST',
    body: { code, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function investigateLocation(
  code: string,
  location: LocationId,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-investigate', {
    method: 'POST',
    body: { code, location, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function activateAbility(
  code: string,
  payload: {
    targetPlayerId?: string;
    clueId?: string;
    questionId?: JournalistQuestionId;
  },
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-ability', {
    method: 'POST',
    body: { code, ...payload, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function forgeEvidence(
  code: string,
  clueId: string,
  alternativeIndex: number,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-forge', {
    method: 'POST',
    body: { code, clueId, alternativeIndex, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function verifyEvidence(
  code: string,
  clueId: string,
  claimedAuthenticity: ClueAuthenticity,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-verify', {
    method: 'POST',
    body: { code, clueId, claimedAuthenticity, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function challengeAlibi(
  code: string,
  targetPlayerId: string,
  supportingClueId: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-challenge-alibi', {
    method: 'POST',
    body: { code, targetPlayerId, supportingClueId, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function transferEvidence(
  code: string,
  clueId: string,
  recipientPlayerId: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-transfer', {
    method: 'POST',
    body: { code, clueId, recipientPlayerId, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function sendChatMessage(
  code: string,
  text: string,
  recipientPlayerId: string | null,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-chat', {
    method: 'POST',
    body: { code, text, recipientPlayerId, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function submitAccusation(
  code: string,
  targetPlayerId: string,
  supportingClueId: string | null,
  statement: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-accuse', {
    method: 'POST',
    body: { code, targetPlayerId, supportingClueId, statement, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}

export async function submitVote(
  code: string,
  suspectedPlayerId: string,
  supportingClueIds: string[],
  explanation: string,
  sessionToken: string,
  requestId: string = createRequestId()
): Promise<RoomMutationResponse> {
  return requestJson<RoomMutationResponse>('/api/game-vote', {
    method: 'POST',
    body: { code, suspectedPlayerId, supportingClueIds, explanation, requestId },
    sessionToken,
    idempotencyKey: requestId,
  });
}
