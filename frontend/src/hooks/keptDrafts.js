import { useAuthStore } from '../stores/useAuthStore.js';

/**
 * What was typed and not sent, so that leaving a page and coming back does not lose it. In memory only: a reload, signing out or another user forgets everything.
 * A form reads its own on the first render, keeps it on every change, and forgets it (undefined) once it was sent.
 */
const kept = new Map();
useAuthStore.subscribe((state, previous) => {
  if (state.generation !== previous.generation) kept.clear();
});

export const keptDraft = (name) => kept.get(name);
export const keepDraft = (name, draft) => kept.set(name, draft);
