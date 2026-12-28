// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../../app/providers.jsx';
import { AppRoutes } from '../../app/routes.jsx';
import * as mockAuth from '../../mocks/auth/index.js';
import { recordConsentFor } from '../../mocks/consentState.js';
import { recordAssessmentFor } from '../../mocks/onboardingState.js';
import { server } from '../../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../../stores/useAuthStore.js';
import { sessionOf } from '../../test/authFixtures.js';
import { setupMockServer } from '../../test/mockServer.js';

/** Batch 18e: keyboard-only use, focus movement, announcements and the explanation of disabled actions on the onboarding screens. jsdom and mock evidence only: not a screen-reader test and not a WCAG claim. */
setupMockServer();
const FIRST_RENDER_WAIT = { timeout: 5000 }; // F-26: one local wait on the first assertion of a test
const PASSWORD = 'synthetic-test-password-one';

beforeEach(() => {
  resetAuthStoreForTests();
  vi.stubEnv('VITE_API_MODE', 'mock');
  mockAuth.resetAuthMock({ now: Date.now() });
});
afterEach(() => {
  resetAuthStoreForTests();
  vi.unstubAllEnvs();
});

function open(path, { terms = true, assessment = false } = {}) {
  const user = mockAuth.createRegisteredUser({ username: 'budi.sim_01', email: 'budi.sim_01@example.test', password: PASSWORD });
  const session = mockAuth.createSession({ userId: user.userId, mfaVerified: true });
  const { token } = mockAuth.issueAccessToken(session.sessionId);
  if (terms) recordConsentFor(user.userId, { purposeCode: 'TERMS_ACCEPTANCE', version: 1, action: 'ACCEPT' });
  if (assessment) recordAssessmentFor(user.userId, { questionnaireVersion: 'SIM-RQ-3', answers: { q1: 'B', q2: 'B', q3: 'B', q4: 'B', q5: 'B' } });
  useAuthStore.getState().setSession(sessionOf({ ...mockAuth.toUserResponse(user), staffRoles: [] }, { accessToken: token }));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}
const radios = () => within(screen.getByRole('main')).getAllByRole('radio'); // the answers only: the ID/EN switch of the public header is a radio group too

describe('the risk questionnaire with the keyboard only', () => {
  it('Tab reaches the group once, the arrows choose, Tab reaches "Lanjut" (the disabled "Kembali" is skipped), Enter moves on and focus lands on the new question', async () => {
    const user = userEvent.setup();
    open('/onboarding');
    await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT);
    // from the page, Tab until the radio group is reached: only ONE radio of the group takes part in the Tab order
    // (the ID/EN switch of the header is a radio group as well, and comes first: it is passed over)
    const inAnswers = () => document.activeElement?.getAttribute('type') === 'radio' && screen.getByRole('main').contains(document.activeElement);
    for (let step = 0; step < 16 && !inAnswers(); step += 1) await user.tab();
    expect(document.activeElement).toHaveAttribute('type', 'radio');
    await user.keyboard('{ArrowDown}');
    expect(radios()[1]).toBeChecked();
    expect(radios()[1]).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Lanjut' })).toHaveFocus(); // "Kembali" is disabled on the first question, so it is not a stop
    await user.keyboard('{Enter}');
    await screen.findByText('Pertanyaan 2 dari 5');
    expect(screen.getByRole('heading', { level: 2, name: 'Berapa lama Anda berencana menyimpan investasi?' })).toHaveFocus();
  });

  it('the arrows never choose two answers, and Space on the focused radio chooses it', async () => {
    const user = userEvent.setup();
    open('/onboarding');
    await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT);
    await user.click(radios()[0]);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(radios().filter((radio) => radio.checked)).toHaveLength(1);
    expect(radios()[2]).toBeChecked();
    await user.keyboard('{ArrowUp}');
    expect(radios()[1]).toBeChecked();
  });

  it('"Kembali" returns focus to the question it returns to', async () => {
    const user = userEvent.setup();
    open('/onboarding');
    await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT);
    await user.click(radios()[0]);
    await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    await screen.findByText('Pertanyaan 2 dari 5');
    await user.click(screen.getByRole('button', { name: 'Kembali' }));
    await screen.findByText('Pertanyaan 1 dari 5');
    expect(screen.getByRole('heading', { level: 2, name: 'Apa tujuan utama Anda berlatih berinvestasi?' })).toHaveFocus();
  });

  it('every disabled action says why in text next to it, and the group is named by its question', async () => {
    open('/onboarding');
    await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT);
    expect(screen.getByRole('button', { name: 'Lanjut' })).toBeDisabled();
    expect(screen.getByText('Pilih satu jawaban untuk melanjutkan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kembali' })).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Apa tujuan utama Anda berlatih berinvestasi?' })).toBeInTheDocument();
  });
});

describe('announcements', () => {
  it('an unclear risk outcome is announced at once (role alert) and keeps the answers on the screen', async () => {
    const user = userEvent.setup();
    server.use(http.post('*/api/v1/risk-assessments', () => HttpResponse.error()));
    open('/onboarding');
    await screen.findByText('Pertanyaan 1 dari 5', {}, FIRST_RENDER_WAIT);
    for (let step = 1; step <= 5; step += 1) {
      await screen.findByText(`Pertanyaan ${step} dari 5`);
      await user.click(radios()[1]);
      if (step < 5) await user.click(screen.getByRole('button', { name: 'Lanjut' }));
    }
    await user.click(screen.getByRole('button', { name: 'Kirim jawaban' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Belum dapat dipastikan apakah jawaban Anda tercatat/)).toBeInTheDocument();
    expect(radios()[1]).toBeChecked();
  });

  it('an unclear application outcome is announced at once, and the submit button explains in text why it is disabled', async () => {
    const user = userEvent.setup();
    server.use(http.post('*/api/v1/applications', () => HttpResponse.error()));
    open('/onboarding', { assessment: true });
    await screen.findByRole('heading', { name: 'Ajukan akun simulasi' }, FIRST_RENDER_WAIT);
    await user.click(screen.getByRole('button', { name: 'Ajukan akun simulasi' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Belum dapat dipastikan apakah pengajuan Anda diterima/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Ajukan akun simulasi' });
    expect(button).toBeDisabled();
    expect(document.getElementById(button.getAttribute('aria-describedby'))).toHaveTextContent(/Hasil pengajuan sebelumnya belum pasti/);
  });

  it('the status of an action in progress is exposed (aria-busy), and the steps list marks the current step', async () => {
    const user = userEvent.setup();
    const gate = Promise.withResolvers();
    server.use(http.post('*/api/v1/applications', async () => { await gate.promise; }));
    open('/onboarding', { assessment: true });
    await screen.findByRole('heading', { name: 'Ajukan akun simulasi' }, FIRST_RENDER_WAIT);
    const steps = screen.getByRole('list', { name: 'Langkah persiapan akun' });
    expect(within(steps).getAllByRole('listitem').filter((item) => item.getAttribute('aria-current') === 'step')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Ajukan akun simulasi' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Mengajukan/ })).toHaveAttribute('aria-busy', 'true'));
    gate.resolve();
  });

  it('the blocked consent step (no approved text): the disabled acceptance is explained and is not a keyboard trap', async () => {
    server.use(http.get('*/api/v1/legal', () => HttpResponse.json({ error: { code: 'LEGAL_TEXT_NOT_PUBLISHED', message: 'x' } }, { status: 404 })));
    const user = userEvent.setup();
    open('/onboarding', { terms: false });
    await screen.findByRole('heading', { name: 'Baca dan setujui ketentuan' }, FIRST_RENDER_WAIT);
    const button = screen.getByRole('button', { name: 'Setujui dan lanjutkan' });
    expect(document.getElementById(button.getAttribute('aria-describedby'))).toHaveTextContent(/teks ketentuan yang resmi belum tersedia/);
    const stops = [];
    for (let step = 0; step < 8; step += 1) {
      await user.tab();
      stops.push(document.activeElement?.textContent?.trim());
    }
    expect(stops).not.toContain('Setujui dan lanjutkan');
  });
});
