import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.verifyEvidence(
    body.code,
    sessionToken,
    body.clueId,
    body.claimedAuthenticity,
    requestId
  );
  return jsonResponse(200, result);
});
