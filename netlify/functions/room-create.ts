import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, body, requestId }) => {
  const result = await service.createRoom(body.displayName, requestId);
  return jsonResponse(201, result);
});
