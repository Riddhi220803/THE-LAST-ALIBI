import { jsonResponse } from '../lib/http';

export default async function handler(): Promise<Response> {
  return jsonResponse(200, {
    ok: true,
    service: 'the-last-alibi',
    stage: 'stage-1-2',
    timestamp: new Date().toISOString(),
  });
}
