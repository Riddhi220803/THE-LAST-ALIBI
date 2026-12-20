import { createJsonEndpoint, jsonResponse } from '../lib/handler';

export default createJsonEndpoint('POST', async ({ service, sessionToken, body, requestId }) => {
  const result = await service.investigateLocation(
    body.code,
    sessionToken,
    body.location,
    requestId
  );
  return jsonResponse(200, result);
});
