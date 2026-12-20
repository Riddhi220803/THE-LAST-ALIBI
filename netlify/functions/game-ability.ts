import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.activateAbility(
    body.code,
    sessionToken,
    {
      targetPlayerId: body.targetPlayerId,
      clueId: body.clueId,
      questionId: body.questionId,
    },
    requestId
  );
  return jsonResponse(200, result);
});
