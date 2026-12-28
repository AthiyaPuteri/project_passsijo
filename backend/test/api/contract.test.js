/**
 * The shared HTTP contract: health checks, error format, request ids, body rules, security headers.
 * Matches acceptance cases API-01 and the error rules in the developer guide.
 */
import request from 'supertest';
import { buildTestApp, DEMO_PASSWORD } from '../helpers/buildTestApp.js';
import { signIn } from '../helpers/signIn.js';

describe('health checks', () => {
  test('live is always ok', async () => {
    const { app } = await buildTestApp({ ready: false });
    await request(app).get('/health/live').expect(200, { status: 'ok' });
  });

  test('ready is 503 until startup finishes', async () => {
    const { app, readiness } = await buildTestApp({ ready: false });
    await request(app).get('/health/ready').expect(503, { status: 'not_ready' });
    readiness.setReady(true);
    await request(app).get('/health/ready').expect(200, { status: 'ready' });
  });

  test('ready is 503 when the database does not answer', async () => {
    const { app, db } = await buildTestApp();
    db.setPingFails(true);
    await request(app).get('/health/ready').expect(503);
  });
});

describe('error format', () => {
  test('unknown route -> 404 with the standard body and the request id', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/api/v1/does-not-exist').expect(404);
    expect(res.body).toEqual({ error: { code: 'ROUTE_NOT_FOUND', message: expect.any(String), requestId: res.headers['x-request-id'] } });
  });

  test('malformed JSON -> 400 MALFORMED_JSON', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad').expect(400);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
  });

  test('non-JSON body -> 415', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'text/plain').send('hello').expect(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  test('body larger than JSON_BODY_LIMIT -> 413', async () => {
    const { app } = await buildTestApp({ configOverrides: { JSON_BODY_LIMIT: '1kb' } });
    const res = await request(app).post('/api/v1/auth/login').send({ username: 'budi', password: 'x'.repeat(5000) }).expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  test('unknown fields are rejected with field details', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).post('/api/v1/auth/register').send({ username: 'newuser', password: 'a-long-enough-passphrase', email: 'newuser@example.com', role: 'ADMIN' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([expect.objectContaining({ location: 'body', issue: 'UNKNOWN_FIELD:role' })]);
  });

  test('an unexpected error becomes a generic 500 without internals', async () => {
    const { app, services } = await buildTestApp();
    services.market.listInstruments = async () => {
      throw new Error('ORA-00942: table or view does not exist SELECT secret FROM x');
    };
    const login = await signIn(app, { username: 'budi', password: DEMO_PASSWORD });
    const res = await request(app).get('/api/v1/instruments').set('Authorization', `Bearer ${login.body.accessToken}`).expect(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/ORA-|SELECT|stack/);
  });

  test('a full connection pool -> 503 DATABASE_BUSY with Retry-After; an outage -> 503 with a longer wait (OPS-01)', async () => {
    const { app, db } = await buildTestApp();
    const login = await signIn(app, { username: 'budi', password: DEMO_PASSWORD });
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };
    const failWith = (code) => {
      db.withConnection = async () => {
        throw Object.assign(new Error(`${code}: test`), { code });
      };
    };
    failWith('NJS-040');
    const busy = await request(app).get('/api/v1/accounts').set(auth).expect(503);
    expect(busy.body.error.code).toBe('DATABASE_BUSY');
    expect(busy.headers['retry-after']).toBe('2');
    failWith('NJS-503');
    const down = await request(app).get('/api/v1/accounts').set(auth).expect(503);
    expect(down.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(down.headers['retry-after']).toBe('10');
  });
});

describe('security headers and CORS', () => {
  test('helmet headers are present and Express is not advertised', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('allowed origin gets CORS headers; preflight needs no token', async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .options('/api/v1/accounts')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  test('other origins get no CORS permission', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/health/live').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('API docs', () => {
  test('OpenAPI document and Swagger UI are served outside production', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/docs/openapi.json').expect(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/api/v1/auth/login', '/api/v1/accounts/{accountId}']));
  });

  test('docs are hidden in production', async () => {
    const { app } = await buildTestApp({ configOverrides: { NODE_ENV: 'production', BCRYPT_COST: '12' } });
    await request(app).get('/docs/openapi.json').expect(404);
  });
});
