import { expect, it } from 'vitest';
import { useAuthStore } from '../stores/useAuthStore.js';
import { keepDraft, keptDraft } from './keptDrafts.js';

it('keeps a draft per form, and forgets all of them when the session changes', () => {
  keepDraft('post', { body: 'Halo' });
  keepDraft('reply:7', { body: 'Setuju' });
  expect(keptDraft('post')).toEqual({ body: 'Halo' });
  useAuthStore.setState({ generation: useAuthStore.getState().generation + 1 });
  expect([keptDraft('post'), keptDraft('reply:7')]).toEqual([undefined, undefined]);
});
