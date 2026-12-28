/**
 * The terms on Oracle: nobody sees a text before an ADMIN approved it, and an approval publishes the next version.
 * The test schema is kept between runs, so a unique text is published first; the text of the app then waits again.
 */
import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';
import { createLegalTextService } from '../../src/modules/consent/legalText.service.js';
import { oracleRepositories } from '../../src/services.js';
import { systemClock } from '../../src/shared/clock.js';
import { apiClient, createOracleTestApp, demoPassword, describeOracle, newCustomer } from '../helpers/oracleTestApp.js';
import { signIn } from '../helpers/signIn.js';

describeOracle('The terms and their approval on Oracle', () => {
  let app;
  let db;
  let close;
  let admin;
  let adminId;
  let customer;
  const reason = 'Test: read both languages';
  const termsOf = async (api) => (await api.get('/api/v1/me/consents').expect(200)).body.data.find((c) => c.purposeCode === 'TERMS_ACCEPTANCE');

  beforeAll(async () => {
    ({ app, db, close } = await createOracleTestApp({ envOverrides: { LOGIN_RATE_LIMIT_PER_15_MIN: '1000' } }));
    const session = (await signIn(app, { username: 'sim.admin', password: demoPassword() })).body;
    admin = apiClient(app, session.accessToken);
    adminId = session.user.userId;
    customer = apiClient(app, (await newCustomer(app)).accessToken);

    const texts = { TERMS_ACCEPTANCE: { terms: { id: `test ${Date.now()}` } } };
    const legalTexts = [{ name: 'test', texts, sha256: 'a'.repeat(64) }];
    const other = createLegalTextService({ db, repository: oracleRepositories.consent, auditRepository: oracleRepositories.audit, clock: systemClock, legalTexts });
    await other.approve({ actorUserId: adminId, textSha256: 'a'.repeat(64), reason });
  });
  afterAll(async () => {
    await close?.();
  });

  test('a text that waits is shown to an ADMIN only', async () => {
    expect((await request(app).get('/api/v1/legal').expect(404)).body.error.code).toBe('LEGAL_TEXT_NOT_PUBLISHED');
    await request(app).get('/api/v1/staff/legal').expect(401);
    expect((await customer.get('/api/v1/staff/legal').expect(403)).body.error.code).toBe('STAFF_ONLY');
    const support = apiClient(app, (await signIn(app, { username: 'sim.support', password: demoPassword() })).body.accessToken);
    expect((await support.post('/api/v1/staff/legal/approval', { textSha256: 'a'.repeat(64), reason }).expect(403)).body.error.code).toBe('ROLE_REQUIRED');

    const { published, waiting } = (await admin.get('/api/v1/staff/legal').expect(200)).body;
    expect(published).toBeNull();
    expect(waiting.terms.id.title).toBe('Ketentuan Layanan');
    expect(waiting.privacy.en.title).toBe('Privacy Policy');
  });

  test('an approval names the exact text, works once and publishes the next version', async () => {
    const before = await termsOf(customer);
    await customer.post('/api/v1/me/consents', { purposeCode: 'TERMS_ACCEPTANCE', version: before.version, action: 'ACCEPT' }).expect(201);
    const { waiting } = (await admin.get('/api/v1/staff/legal').expect(200)).body;

    expect((await admin.post('/api/v1/staff/legal/approval', { textSha256: 'b'.repeat(64), reason }).expect(409)).body.error.code).toBe('LEGAL_TEXT_NOT_WAITING');
    await admin.post('/api/v1/staff/legal/approval', { textSha256: waiting.textSha256, reason: 'ok' }).expect(400);

    const answers = await Promise.all([1, 2].map(() => admin.post('/api/v1/staff/legal/approval', { textSha256: waiting.textSha256, reason })));
    expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(answers.find((res) => res.status === 201).body).toMatchObject({ published: { version: before.version + 1 }, waiting: null });

    const shown = (await request(app).get('/api/v1/legal').expect(200)).body;
    expect(shown.version).toBe(before.version + 1);
    expect(shown.terms).toEqual(waiting.terms);
    expect(shown.consents.MARKETING_COMMUNICATIONS.id).toBe(waiting.consents.MARKETING_COMMUNICATIONS.id);

    const after = await termsOf(customer);
    expect(after).toMatchObject({ version: before.version + 1, status: 'OUTDATED', permitted: false });
    const audit = (await admin.get('/api/v1/staff/audit-events?action=LEGAL_TEXT_APPROVED&pageSize=1').expect(200)).body.data[0];
    expect(audit).toMatchObject({ resourceKey: waiting.name, metadata: { textSha256: waiting.textSha256, reason } });
  });
});
