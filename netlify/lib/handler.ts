import type { Context } from '@netlify/functions';
import { createNetlifyRoomBlobStore } from './blobs';
import {
  errorResponse,
  extractIdempotencyKey,
  extractSessionToken,
  jsonResponse,
  parseJsonBody,
} from './http';
import { mapServiceErrorToStatusAndBody, RoomService } from './roomService';

export interface HandlerContext {
  req: Request;
  netlifyContext: Context;
  service: RoomService;
  sessionToken: string | null;
}

export function createJsonEndpoint(
  allowedMethod: 'GET' | 'POST',
  handler: (ctx: HandlerContext & { body: Record<string, unknown>; requestId: string | null }) => Promise<Response>
) {
  return async (req: Request, netlifyContext: Context): Promise<Response> => {
    if (req.method !== allowedMethod) {
      return errorResponse(405, 'METHOD_NOT_ALLOWED', `Method ${req.method} is not allowed.`);
    }

    let body: Record<string, unknown> = {};
    if (allowedMethod === 'POST') {
      const parsed = await parseJsonBody(req);
      if (!parsed) {
        return errorResponse(400, 'INVALID_INPUT', 'Request body must be valid JSON.');
      }
      body = parsed;
    }

    const service = new RoomService(createNetlifyRoomBlobStore());
    const sessionToken = extractSessionToken(req);
    const requestId = extractIdempotencyKey(req, body);

    try {
      return await handler({
        req,
        netlifyContext,
        service,
        sessionToken,
        body,
        requestId,
      });
    } catch (err) {
      console.error('[THE LAST ALIBI API Error]', err);
      const mapped = mapServiceErrorToStatusAndBody(err);
      return errorResponse(mapped.status, mapped.code, mapped.message);
    }
  };
}

export { jsonResponse };
