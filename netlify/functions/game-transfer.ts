import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.transferEvidence(
    body.code,
    sessionToken,
    body.clueId,
    body.recipientPlayerId,
    requestId
  );
  return jsonResponse(200, result);
});
