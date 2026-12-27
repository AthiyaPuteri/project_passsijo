// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { growFromPress, pressPoint } from './pressPoint.js';

const boxed = (left, top, width, height) => {
  const node = document.body.appendChild(document.createElement('button'));
  node.getBoundingClientRect = () => ({ left, top, width, height });
  return node;
};

afterEach(() => { document.body.innerHTML = ''; });

describe('what opens grows from what was pressed', () => {
  it('the pointer: its own place, measured from the corner of the surface', () => {
    fireEvent.pointerDown(document.body, { clientX: 300, clientY: 200 });
    const dialog = boxed(100, 50, 400, 300);
    growFromPress(dialog);
    expect(dialog.style.transformOrigin).toBe('200px 150px');
  });

  it('a key: the middle of the control that has the focus; a key that only types is no press', () => {
    const button = boxed(10, 20, 100, 40);
    button.focus();
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(pressPoint()).toMatchObject({ x: 60, y: 40 });
    const other = boxed(500, 500, 10, 10);
    other.focus();
    fireEvent.keyDown(other, { key: 'a' });
    expect(pressPoint()).toMatchObject({ x: 60, y: 40 });
  });

  it('a press of a while ago opened something else: the surface keeps the origin of its class', () => {
    fireEvent.pointerDown(document.body, { clientX: 300, clientY: 200 });
    const later = performance.now() + 1500;
    vi.spyOn(performance, 'now').mockReturnValue(later);
    const dialog = boxed(100, 50, 400, 300);
    growFromPress(dialog);
    expect(pressPoint()).toBeNull();
    expect(dialog.style.transformOrigin).toBe('');
    growFromPress(null); // React empties the ref when the surface goes
  });
});
