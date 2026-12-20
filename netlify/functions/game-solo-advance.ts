import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.soloAdvancePhase(body.code, sessionToken, requestId);
  return jsonResponse(200, result);
});
