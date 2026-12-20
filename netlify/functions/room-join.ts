import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, body, requestId }) => {
  const result = await service.joinRoom(body.code, body.displayName, requestId);
  return jsonResponse(200, result);
});
