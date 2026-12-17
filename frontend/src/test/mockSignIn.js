import { MOCK_ONLY_SIGN_IN_PHRASE } from '../mocks/auth/credentials.js';

/**
 * Tests only: sign in as a mock user that needs no code (raka_demo) and return the Bearer header for the next request.
 * @param {{ post: Function }} client an HTTP client (Batch 4)
 * @returns {Promise<{ headers: { Authorization: string }, accessToken: string }>}
 */
export async function signInForBearer(client, username = 'raka_demo') {
  const { data } = await client.post('/auth/login', { username, password: MOCK_ONLY_SIGN_IN_PHRASE, clientType: 'WEB' });
  return { headers: { Authorization: `Bearer ${data.accessToken}` }, accessToken: data.accessToken };
}
