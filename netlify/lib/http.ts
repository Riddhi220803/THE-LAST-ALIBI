import type { ApiErrorResponse, ErrorCode } from '../../src/shared/types';
import { validateIdempotencyKey } from '../../src/shared/validation';

const NO_STORE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

export function jsonResponse(status: number, payload: unknown, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

export function errorResponse(status: number, code: ErrorCode, message: string): Response {
  const body: ApiErrorResponse = {
    error: { code, message },
  };
  return jsonResponse(status, body);
}

export async function parseJsonBody<T extends Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    const text = await req.text();
    if (!text.trim()) return {} as T;
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function extractSessionToken(req: Request): string | null {
  const headerToken = req.headers.get('x-session-token');
  if (headerToken && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  const auth = req.headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    return token.length > 0 ? token : null;
  }
  return null;
}

export function extractIdempotencyKey(req: Request, body?: Record<string, unknown> | null): string | null {
  const fromHeader = validateIdempotencyKey(req.headers.get('x-idempotency-key'));
  if (fromHeader) return fromHeader;
  if (body && 'requestId' in body) {
    return validateIdempotencyKey(body.requestId);
  }
  return null;
}
