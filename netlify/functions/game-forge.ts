import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.forgeEvidence(
    body.code,
    sessionToken,
    body.clueId,
    body.alternativeIndex,
    requestId
  );
  return jsonResponse(200, result);
});
