import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.submitAccusation(
    body.code,
    sessionToken,
    body.targetPlayerId,
    body.supportingClueId,
    body.statement,
    requestId
  );
  return jsonResponse(200, result);
});
