import test from 'node:test';
import assert from 'node:assert/strict';
process.env.EXPO_PUBLIC_API_BASE_URL = 'http://api.test';
const { toInitials } = await import('../src/utils/user.js');
const { texts } = await import('../src/i18n/texts.js');
const { useAuthStore } = await import('../src/store/useAuthStore.js');
const { useAccountStore } = await import('../src/store/useAccountStore.js');

test('toInitials: two words max, separators, fallback', () => {
  assert.equal(toInitials('raka.dewi'), 'RD');
  assert.equal(toInitials('Raka Dewi Putra'), 'RD');
  assert.equal(toInitials('budi'), 'B');
  assert.equal(toInitials(''), '?');
  assert.equal(toInitials(null), '?');
});

test('runSince with and without a date', () => {
  assert.equal(texts.runSince(2, '1 Des 2026'), 'Run 2, sejak 1 Des 2026');
  assert.equal(texts.runSince(2, ''), 'Run 2');
});

test('run labels without a number never invent one', () => {
  assert.equal(texts.accountLine('Akun Simulasi Budi', 3), 'Akun Simulasi Budi, Run 3');
  assert.equal(texts.accountLine('Akun Simulasi Budi', null), 'Akun Simulasi Budi, Run');
  assert.equal(texts.transferDoneBody(3), 'Kas run 3 sudah diperbarui');
  assert.equal(texts.transferDoneBody(null), 'Kas run aktif sudah diperbarui');
});

test('account store keeps run start time and resets it on logout', async () => {
  useAuthStore.setState({ status: 'signedIn', accessToken: 'tok', user: { userId: 1 } });
  const real = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        data: [
          {
            accountId: 7,
            label: 'Akun A',
            status: 'ACTIVE',
            activeRun: { paperRunId: 2, startedAt: '2026-12-01T01:00:00Z' },
          },
        ],
      }),
      { status: 200 },
    );
  try {
    await useAccountStore.getState().load();
    assert.equal(useAccountStore.getState().runStartedAt, '2026-12-01T01:00:00Z');
    useAuthStore.setState({ status: 'signedOut', user: null, accessToken: null });
    assert.equal(useAccountStore.getState().runStartedAt, null);
  } finally {
    globalThis.fetch = real;
  }
});

test('toInitials: keterangan dalam kurung dan tanda baca diabaikan', () => {
  assert.equal(toInitials('Budi (SIM)'), 'B');
  assert.equal(toInitials('Analis BNS (SIM)'), 'AB');
});
