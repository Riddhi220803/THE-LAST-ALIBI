import {
  JOURNALIST_QUESTIONS,
  MANSION_LOCATIONS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type JournalistQuestionId,
  type LocationId,
} from './types';

const ALLOWED_CODE_SET = new Set(ROOM_CODE_ALPHABET.split(''));
const VALID_LOCATIONS = new Set<string>(MANSION_LOCATIONS.map((l) => l.id));
const VALID_QUESTIONS = new Set<string>(JOURNALIST_QUESTIONS.map((q) => q.id));

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ALLOWED_CODE_SET.has(ch)) {
      return false;
    }
  }
  return true;
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateDisplayName(
  raw: unknown
): { ok: true; value: string } | { ok: false; message: string } {
  const cleaned = sanitizeDisplayName(raw);
  if (cleaned.length < 2) {
    return { ok: false, message: 'Display name must be at least 2 characters.' };
  }
  if (cleaned.length > 20) {
    return { ok: false, message: 'Display name must be 20 characters or fewer.' };
  }
  return { ok: true, value: cleaned };
}

export function validateIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function isValidLocationId(raw: unknown): raw is LocationId {
  return typeof raw === 'string' && VALID_LOCATIONS.has(raw);
}

export function isValidJournalistQuestionId(raw: unknown): raw is JournalistQuestionId {
  return typeof raw === 'string' && VALID_QUESTIONS.has(raw);
}

export function sanitizeShortText(
  raw: unknown,
  minLen: number,
  maxLen: number,
  fieldLabel: string
): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: `${fieldLabel} must be a string.` };
  }
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < minLen) {
    return { ok: false, message: `${fieldLabel} must be at least ${minLen} characters.` };
  }
  if (cleaned.length > maxLen) {
    return { ok: false, message: `${fieldLabel} must be ${maxLen} characters or fewer.` };
  }
  return { ok: true, value: cleaned };
}
