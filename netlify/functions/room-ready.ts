import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.setReady(body.code, sessionToken, body.ready, requestId);
  return jsonResponse(200, result);
});
