import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, body, requestId }) => {
  const result = await service.createSoloRoom(body.displayName, body.totalPlayers, requestId);
  return jsonResponse(201, result);
});
