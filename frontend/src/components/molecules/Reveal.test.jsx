import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Reveal } from './Reveal.jsx';
import { Skeleton } from './Skeleton.jsx';

/** Render the statuses in turn, each at its own time (ms), and say whether the region came in with a movement after each. */
function play(steps) {
  const clock = vi.spyOn(performance, 'now');
  clock.mockReturnValue(steps[0][1]);
  const { container, rerender } = render(<Reveal status={steps[0][0]}>isi</Reveal>);
  const moved = [container.firstChild.hasAttribute('data-revealed')];
  for (const [status, at] of steps.slice(1)) {
    clock.mockReturnValue(at);
    rerender(<Reveal status={status}>isi</Reveal>);
    moved.push(container.firstChild.hasAttribute('data-revealed'));
  }
  return moved;
}

afterEach(() => vi.restoreAllMocks());

describe('Reveal', () => {
  it('brings the first result in once, and a later refresh (still "ready") does not start it again', () => {
    expect(play([['loading', 0], ['ready', 900], ['ready', 5000]])).toEqual([false, true, true]); // the attribute stays, so the CSS animation has nothing to restart
  });

  it('a fast answer, a result that was already there, an error and an empty answer do not move', () => {
    expect(play([['loading', 0], ['ready', 65]])).toEqual([false, false]);
    expect(play([['ready', 0]])).toEqual([false]);
    expect(play([['loading', 0], ['error', 900], ['ready', 2000]])).toEqual([false, false, false]);
    expect(play([['loading', 0], ['empty', 900]])).toEqual([false, false]);
  });

  it('a new read of another account or page starts from nothing', () => {
    expect(play([['loading', 0], ['ready', 900], ['loading', 1000], ['ready', 2000]])).toEqual([false, true, false, true]);
  });

  it('never hides the content, whatever the status', () => {
    render(<Reveal status="ready"><p>Rp1.000,00</p></Reveal>);
    expect(screen.getByText('Rp1.000,00')).toBeVisible();
  });
});

describe('Skeleton', () => {
  it.each(['table', 'facts', 'text', 'figure', 'chart'])('%s is decorative and has bars', (shape) => {
    const { container } = render(<Skeleton shape={shape} />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.mo-bone').length).toBeGreaterThan(0);
  });

  it('an unknown shape falls back and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(<Skeleton shape="lingkaran" />);
    expect(container.querySelectorAll('.mo-bone').length).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalled();
  });
});
