/**
 * Slice E1 against real Oracle: sign-in codes, devices, push tokens and deep links.
 *
 * Covers the SQL of device.repository.js and the database rules behind it: only hashes are stored,
 * the attempt counter and status of a challenge, the "one ACTIVE push token per device and per
 * token" indexes, removing a device ends its sessions, refresh tokens and push token in one
 * transaction, the "new device" notice becomes a NEW_DEVICE_SIGN_IN notification, and two first
 * sign-ins from the same new device at the same moment make one device row.
 *
 * Sign-in codes go to the fake mailer of createOracleTestApp(); no SMTP server is needed.
 */
import request from 'supertest';
import { createFixedClock } from '../../src/shared/clock.js';
import { createNotificationHandlers } from '../../src/workerJobs.js';
import { apiClient, createOracleTestApp, demoPassword, describeOracle, newCustomer } from '../helpers/oracleTestApp.js';
import { signIn, startSignIn, testDeviceKey } from '../helpers/signIn.js';

const unique = () => `${Date.now().toString(36)}.${Math.floor(Math.random() * 1e6)}`;
const fcmToken = () => `fcm:it-${unique()}`.padEnd(140, 'x');

describeOracle('Slice E1 devices and sign-in codes on Oracle', () => {
  let app;
  let db;
  let close;
  let mailer;

  const sql = async (text, binds = {}) => (await db.withConnection((c) => c.execute(text, binds))).rows;

  beforeAll(async () => {
    ({ app, db, close, mailer } = await createOracleTestApp({ envOverrides: { LOGIN_RATE_LIMIT_PER_15_MIN: '1000' } }));
  });

  afterAll(async () => {
    await close?.();
  });

  test('a new device needs the code; only hashes are stored; the owner gets NEW_DEVICE_SIGN_IN', async () => {
    const customer = await newCustomer(app, { acceptTerms: false });
    const code = mailer.codeFor(customer.username);

    const [device] = await sql(
      `SELECT device_id, status, client_type, device_key_hash, trusted_at FROM bns_device WHERE user_id = :userId`,
      { userId: customer.userId },
    );
    expect(device).toMatchObject({ STATUS: 'TRUSTED', CLIENT_TYPE: 'MOBILE' });
    expect(device.DEVICE_KEY_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(device.DEVICE_KEY_HASH).not.toBe(testDeviceKey(customer.username));

    const [challenge] = await sql(
      `SELECT purpose, method, status, attempt_count, code_hash, challenge_reference, client_type FROM bns_device_verification WHERE user_id = :userId`,
      { userId: customer.userId },
    );
    expect(challenge).toMatchObject({ PURPOSE: 'NEW_DEVICE_SIGN_IN', METHOD: 'OTP_EMAIL', STATUS: 'VERIFIED', ATTEMPT_COUNT: '1', CLIENT_TYPE: 'MOBILE' });
    expect(challenge.CODE_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(challenge)).not.toContain(code);

    // The first code also proves the e-mail address works.
    const [user] = await sql(`SELECT CASE WHEN email_verified_at IS NULL THEN 0 ELSE 1 END AS verified FROM bns_app_users WHERE user_id = :userId`, { userId: customer.userId });
    expect(user.VERIFIED).toBe('1');

    // The session knows its device and that the code step was done.
    const [session] = await sql(
      `SELECT device_id, CASE WHEN mfa_verified_at IS NULL THEN 0 ELSE 1 END AS mfa FROM bns_auth_session WHERE user_id = :userId`,
      { userId: customer.userId },
    );
    expect(session).toEqual({ DEVICE_ID: device.DEVICE_ID, MFA: '1' });

    // The outbox event becomes a required SECURITY notice that links to the device list.
    const [event] = await sql(
      `SELECT event_type, dedupe_key, payload FROM bns_outbox_event WHERE event_type = 'security.new_device' AND aggregate_key = :deviceId`,
      { deviceId: device.DEVICE_ID },
    );
    const handlers = createNotificationHandlers({ db, clock: createFixedClock(new Date().toISOString()) });
    const delivered = { eventType: event.EVENT_TYPE, dedupeKey: event.DEDUPE_KEY, payload: JSON.parse(event.PAYLOAD) };
    expect(await handlers['security.new_device'](delivered)).toMatchObject({ notified: true });
    expect(await handlers['security.new_device'](delivered)).toMatchObject({ notified: false, reason: 'DUPLICATE' });
    const notices = await apiClient(app, customer.accessToken).get('/api/v1/notifications').expect(200);
    expect(notices.body.data[0]).toMatchObject({ type: 'NEW_DEVICE_SIGN_IN', category: 'SECURITY', deepLink: '/settings/devices', title: 'Perangkat baru masuk ke akun Anda' });

    // The same device signs in again with the password alone.
    const again = await signIn(app, { username: customer.username, password: customer.password });
    expect(again.codeRequired).toBe(false);
  });

  test('wrong codes are counted in the database; the fifth fails the challenge', async () => {
    const customer = await newCustomer(app, { acceptTerms: false });
    const tablet = testDeviceKey(`tablet-${customer.username}`);
    const first = await startSignIn(app, { username: customer.username, password: customer.password, deviceKey: tablet }).expect(202);
    const right = mailer.codeFor(customer.username);
    const wrong = right === '000000' ? '111111' : '000000';
    const verify = (code) => request(app).post('/api/v1/auth/login/verify').send({ challengeId: first.body.challengeId, code, deviceKey: tablet });

    expect((await verify(wrong).expect(401)).body.error.details).toEqual({ attemptsLeft: 4 });
    for (let i = 0; i < 3; i += 1) await verify(wrong).expect(401);
    expect((await verify(wrong).expect(401)).body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect((await verify(right).expect(401)).body.error.code).toBe('CODE_CHALLENGE_ENDED');

    const [row] = await sql(
      `SELECT v.status, v.attempt_count, d.status AS device_status FROM bns_device_verification v JOIN bns_device d ON d.device_id = v.device_id
        WHERE v.user_id = :userId AND v.status <> 'VERIFIED'`,
      { userId: customer.userId },
    );
    expect(row).toEqual({ STATUS: 'FAILED', ATTEMPT_COUNT: '5', DEVICE_STATUS: 'PENDING' });
    const [audit] = await sql(`SELECT COUNT(*) AS n FROM bns_audit_event WHERE action = 'SIGN_IN_CODE_FAILED' AND JSON_VALUE(metadata_redacted, '$.userId') = :userId`, {
      userId: String(customer.userId),
    });
    expect(audit.N).toBe('1');
  });

  test('staff need a code at every sign-in, and their sessions are marked as verified', async () => {
    const first = await signIn(app, { username: 'sim.admin', password: demoPassword() });
    const second = await signIn(app, { username: 'sim.admin', password: demoPassword() });
    expect([first.codeRequired, second.codeRequired]).toEqual([true, true]);
    const rows = await sql(
      `SELECT v.purpose, CASE WHEN s.mfa_verified_at IS NULL THEN 0 ELSE 1 END AS mfa
         FROM bns_auth_session s JOIN bns_device_verification v ON v.device_id = s.device_id AND v.status = 'VERIFIED'
        WHERE s.auth_session_id IN (SELECT MAX(auth_session_id) FROM bns_auth_session WHERE user_id = :userId)`,
      { userId: first.body.user.userId },
    );
    expect(rows.every((r) => r.PURPOSE === 'STAFF_SIGN_IN' && r.MFA === '1')).toBe(true);
    await apiClient(app, second.body.accessToken).get('/api/v1/staff/ops/status').expect(200);
  });

  test('two first sign-ins from the same new device at once make one device row', async () => {
    const customer = await newCustomer(app, { acceptTerms: false });
    const laptop = testDeviceKey(`laptop-${customer.username}`);
    const both = await Promise.all([0, 1].map(() => startSignIn(app, { username: customer.username, password: customer.password, deviceKey: laptop })));
    expect(both.map((r) => r.status)).toEqual([202, 202]);
    const [count] = await sql(`SELECT COUNT(*) AS n FROM bns_device WHERE user_id = :userId`, { userId: customer.userId });
    expect(count.N).toBe('2'); // the phone from newCustomer() and this laptop
  });

  test('removing a device ends its sessions, refresh tokens and push token in one go', async () => {
    const customer = await newCustomer(app, { acceptTerms: false });
    const phone = apiClient(app, customer.accessToken);
    const tabletKey = testDeviceKey(`tablet2-${customer.username}`);
    const tabletLogin = await signIn(app, { username: customer.username, password: customer.password, deviceKey: tabletKey, deviceLabel: 'Tab S9' });
    const tablet = apiClient(app, tabletLogin.body.accessToken);
    await tablet.put('/api/v1/me/push-registration', { provider: 'FCM', platform: 'ANDROID', token: fcmToken() }).expect(201);

    const devices = (await phone.get('/api/v1/me/devices').expect(200)).body.data;
    expect(devices).toHaveLength(2);
    const tabletDevice = devices.find((d) => d.label === 'Tab S9');
    expect(tabletDevice).toMatchObject({ current: false, pushRegistered: true, status: 'TRUSTED' });

    // Signed in days ago and still in use: a renewed sign-in counts as "last active".
    await db.withTransaction((c) => c.execute(`UPDATE bns_device SET last_seen_at = last_seen_at - INTERVAL '3' DAY WHERE device_id = :deviceId`, { deviceId: tabletDevice.deviceId }));
    const again = (await phone.get('/api/v1/me/devices').expect(200)).body.data.find((d) => d.deviceId === tabletDevice.deviceId);
    expect(new Date(again.lastSeenAt).getTime()).toBeGreaterThanOrEqual(new Date(tabletDevice.lastSeenAt).getTime());

    expect((await phone.patch(`/api/v1/me/devices/${tabletDevice.deviceId}`, { label: 'Old tablet' }).expect(200)).body.label).toBe('Old tablet');

    const removed = await phone.post(`/api/v1/me/devices/${tabletDevice.deviceId}/revoke`, {}).expect(200);
    expect(removed.body).toMatchObject({ status: 'REVOKED', sessionsEnded: 1, currentSessionEnded: false });

    const [state] = await sql(
      `SELECT d.status AS device_status,
              (SELECT MAX(s.revoke_reason) FROM bns_auth_session s WHERE s.device_id = d.device_id) AS session_reason,
              (SELECT COUNT(*) FROM bns_refresh_token t JOIN bns_auth_session s ON s.auth_session_id = t.auth_session_id
                WHERE s.device_id = d.device_id AND t.status = 'ACTIVE') AS active_tokens,
              (SELECT MAX(p.revoke_reason) FROM bns_push_registration p WHERE p.device_id = d.device_id) AS push_reason
         FROM bns_device d WHERE d.device_id = :deviceId`,
      { deviceId: tabletDevice.deviceId },
    );
    expect(state).toEqual({ DEVICE_STATUS: 'REVOKED', SESSION_REASON: 'DEVICE_REVOKED', ACTIVE_TOKENS: '0', PUSH_REASON: 'DEVICE_REVOKED' });
    expect((await tablet.get('/api/v1/me').expect(401)).body.error.code).toBe('SESSION_ENDED');
    await request(app).post('/api/v1/auth/refresh').send({ refreshToken: tabletLogin.body.refreshToken }).expect(401);
    expect((await startSignIn(app, { username: customer.username, password: customer.password, deviceKey: tabletKey }).expect(403)).body.error.code).toBe('DEVICE_REVOKED');
    await phone.get('/api/v1/me').expect(200);
  });

  test('push tokens: one ACTIVE row per device and per token; logout ends it', async () => {
    const customer = await newCustomer(app, { acceptTerms: false });
    const phone = apiClient(app, customer.accessToken);
    const other = await signIn(app, { username: customer.username, password: customer.password, deviceKey: testDeviceKey(`other-${customer.username}`) });
    const token = fcmToken();

    await phone.put('/api/v1/me/push-registration', { provider: 'FCM', platform: 'ANDROID', token }).expect(201);
    await phone.put('/api/v1/me/push-registration', { provider: 'FCM', platform: 'ANDROID', token }).expect(200);
    const newer = fcmToken();
    await phone.put('/api/v1/me/push-registration', { provider: 'FCM', platform: 'ANDROID', token: newer }).expect(201);
    // The newer token moves to the other device (e.g. the app was restored there).
    await apiClient(app, other.body.accessToken).put('/api/v1/me/push-registration', { provider: 'FCM', platform: 'ANDROID', token: newer }).expect(201);

    const rows = await sql(`SELECT status, revoke_reason FROM bns_push_registration WHERE user_id = :userId ORDER BY push_registration_id`, { userId: customer.userId });
    expect(rows).toEqual([
      { STATUS: 'REVOKED', REVOKE_REASON: 'REPLACED' },
      { STATUS: 'REVOKED', REVOKE_REASON: 'REPLACED' },
      { STATUS: 'ACTIVE', REVOKE_REASON: null },
    ]);
    const [stored] = await sql(`SELECT token_hash FROM bns_push_registration WHERE user_id = :userId AND status = 'ACTIVE'`, { userId: customer.userId });
    expect(stored.TOKEN_HASH).toMatch(/^[0-9a-f]{64}$/);

    await request(app).post('/api/v1/auth/logout').set(apiClient(app, other.body.accessToken).auth).expect(204);
    const [after] = await sql(`SELECT COUNT(*) AS n FROM bns_push_registration WHERE user_id = :userId AND status = 'ACTIVE'`, { userId: customer.userId });
    expect(after.N).toBe('0');
  });

  test('deep links: my order is allowed, someone else\'s is not, other paths are refused', async () => {
    const budi = await signIn(app, { username: 'sim.budi', password: demoPassword() });
    const sari = await signIn(app, { username: 'sim.sari', password: demoPassword() });
    const [order] = await sql(
      `SELECT MIN(o.order_id) AS order_id FROM bns_trade_order o JOIN bns_investment_account a ON a.account_id = o.account_id
         JOIN bns_app_users u ON u.user_id = a.user_id WHERE u.username = 'sim.budi'`,
    );
    const link = `/orders/${order.ORDER_ID}`;
    const check = (who) => request(app).post('/api/v1/me/deep-links/check').set(apiClient(app, who.body.accessToken).auth).send({ link });

    expect((await check(budi).expect(200)).body).toMatchObject({ route: 'order', allowed: true });
    expect((await check(sari).expect(200)).body).toMatchObject({ route: 'order', allowed: false });
    const refused = await request(app).post('/api/v1/me/deep-links/check').set(apiClient(app, budi.body.accessToken).auth).send({ link: '/orders/1/../../staff' }).expect(400);
    expect(refused.body.error.code).toBe('DEEP_LINK_NOT_ALLOWED');
  });
});
