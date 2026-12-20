import type { AuthSessionPayload } from '../shared/types';

const SESSION_STORAGE_KEY = 'the_last_alibi_session_v1';

export function loadStoredSession(): AuthSessionPayload | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSessionPayload>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.sessionToken === 'string' &&
      typeof parsed.displayName === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
        displayName: parsed.displayName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: AuthSessionPayload): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
