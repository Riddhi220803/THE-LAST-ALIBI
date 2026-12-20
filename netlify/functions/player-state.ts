import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('GET', async ({ req, service, sessionToken }) => {
  const url = new URL(req.url);
  const code = url.searchParams.get('code') ?? '';
  const result = await service.getPlayerState(code, sessionToken);
  return jsonResponse(200, result);
});
