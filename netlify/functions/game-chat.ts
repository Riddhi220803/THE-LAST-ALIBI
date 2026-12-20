import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.sendChatMessage(
    body.code,
    sessionToken,
    body.text,
    body.recipientPlayerId,
    requestId
  );
  return jsonResponse(200, result);
});
