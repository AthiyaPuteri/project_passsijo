import { expect, it, vi } from 'vitest';
import { restartRestoredPage } from './restartRestoredPage.js';

const pageshow = (persisted) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));

it('hides and restarts a page the browser brings back from memory, without asking to leave it again', () => {
  const root = document.createElement('div');
  const reload = vi.fn();
  const ask = vi.fn();
  window.addEventListener('beforeunload', ask);
  restartRestoredPage(root, reload);

  pageshow(false); // a normal load
  expect([root.hidden, reload.mock.calls.length]).toEqual([false, 0]);

  pageshow(true);
  expect([root.hidden, reload.mock.calls.length]).toEqual([true, 1]);
  window.dispatchEvent(new Event('beforeunload'));
  expect(ask).not.toHaveBeenCalled();
  window.removeEventListener('beforeunload', ask);
});
