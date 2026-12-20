import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.challengeAlibi(
    body.code,
    sessionToken,
    body.targetPlayerId,
    body.supportingClueId,
    requestId
  );
  return jsonResponse(200, result);
});
