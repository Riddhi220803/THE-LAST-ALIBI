import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.submitVote(
    body.code,
    sessionToken,
    body.suspectedPlayerId,
    body.supportingClueIds,
    body.explanation,
    requestId
  );
  return jsonResponse(200, result);
});
