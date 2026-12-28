// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiPath } from '../mocks/http.js';
import { server } from '../mocks/server.js';
import { resetAuthStoreForTests, useAuthStore } from '../stores/useAuthStore.js';
import { selectHidesBalances, usePreferencesStore } from '../stores/usePreferencesStore.js';
import { CUSTOMER, sessionOf } from '../test/authFixtures.js';
import { setupMockServer } from '../test/mockServer.js';
import { usePreferenceSync } from './usePreferenceSync.js';

setupMockServer();

const FIRST = { theme: 'system', language: 'id', compactLayout: false, maskBalances: false };
const store = () => usePreferencesStore.getState();
let saved;
let puts;

/** The server's side: what it answers on the read, and every PUT it gets. */
const serve = (initial, { getStatus = 200, gate } = {}) => {
  saved = { languageCode: 'id', hideBalances: false, textScale: 1, theme: 'SYSTEM', compactLayout: false, updatedAt: null, ...initial };
  puts = [];
  server.use(
    http.get(apiPath('/me/preferences'), async () => {
      const answer = { ...saved };
      await gate;
      return HttpResponse.json(answer, { status: getStatus });
    }),
    http.put(apiPath('/me/preferences'), async ({ request }) => {
      const body = await request.json();
      puts.push(body);
      saved = { ...saved, ...body, updatedAt: '2026-12-27T03:00:00Z' };
      return HttpResponse.json(saved);
    }),
  );
};
const signIn = () => act(() => useAuthStore.getState().setSession(sessionOf(CUSTOMER, { accessToken: 'token-one' })));
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

beforeEach(() => {
  resetAuthStoreForTests();
  store().setPreferences(FIRST);
});
afterEach(() => {
  resetAuthStoreForTests();
  store().setPreferences(FIRST);
});

describe('usePreferenceSync', () => {
  it('after sign-in the saved choices are used, and using them saves nothing', async () => {
    serve({ theme: 'DARK', languageCode: 'en', hideBalances: true, updatedAt: '2026-12-01T00:00:00Z' });
    renderHook(() => usePreferenceSync());
    signIn();
    await waitFor(() => expect(store()).toMatchObject({ theme: 'dark', language: 'en', maskBalances: true }));
    await settle();
    expect(puts).toEqual([]);
  });

  it('a user who never saved keeps the choices of this browser; a change is saved, only what changed', async () => {
    serve({});
    act(() => store().setPreferences({ theme: 'dark' }));
    renderHook(() => usePreferenceSync());
    signIn();
    await settle();
    expect(store().theme).toBe('dark');
    act(() => store().setPreferences({ language: 'en' }));
    act(() => store().setPreferences({ maskBalances: true }));
    await waitFor(() => expect(puts).toEqual([{ languageCode: 'en' }, { hideBalances: true }]));
  });

  it('a choice made while the saved ones are on their way wins', async () => {
    const gate = Promise.withResolvers();
    serve({ theme: 'DARK', updatedAt: '2026-12-01T00:00:00Z' }, { gate: gate.promise });
    renderHook(() => usePreferenceSync());
    signIn();
    await settle();
    act(() => store().setPreferences({ theme: 'light' }));
    gate.resolve();
    await waitFor(() => expect(puts).toEqual([{ theme: 'LIGHT' }]));
    await settle();
    expect(store().theme).toBe('light');
  });

  it('balances are hidden until the choice of THIS user is read; choosing the theme meanwhile does not leave them hidden', async () => {
    const gate = Promise.withResolvers();
    serve({ updatedAt: '2026-12-01T00:00:00Z' }, { gate: gate.promise });
    renderHook(() => usePreferenceSync());
    expect(selectHidesBalances(store())).toBe(false); // signed out: nothing to hide
    signIn();
    expect(selectHidesBalances(store())).toBe(true);
    act(() => store().setPreferences({ theme: 'dark' }));
    expect(selectHidesBalances(store())).toBe(true);
    gate.resolve();
    await waitFor(() => expect(selectHidesBalances(store())).toBe(false));
    expect(store().theme).toBe('dark');
    expect(puts).toEqual([{ theme: 'DARK' }]);
  });

  it('after a failed read they stay hidden, and the eye button shows them and saves that choice', async () => {
    serve({}, { getStatus: 503 });
    renderHook(() => usePreferenceSync());
    signIn();
    await settle();
    expect(selectHidesBalances(store())).toBe(true);
    expect(store().maskBalances).toBe(false); // not stored as a choice
    act(() => store().setPreferences({ maskBalances: false }));
    expect(selectHidesBalances(store())).toBe(false);
    await waitFor(() => expect(puts).toEqual([{ hideBalances: false }]));
  });

  it('nothing is read or saved without a session, and a failed read changes nothing', async () => {
    serve({ theme: 'DARK', updatedAt: '2026-12-01T00:00:00Z' }, { getStatus: 503 });
    renderHook(() => usePreferenceSync());
    act(() => store().setPreferences({ language: 'en' }));
    await settle();
    expect(puts).toEqual([]);
    signIn();
    await settle();
    expect(store()).toMatchObject({ theme: 'system', language: 'en' });
  });
});
