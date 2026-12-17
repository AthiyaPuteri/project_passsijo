import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SessionIntro } from './SessionIntro.jsx';

describe('SessionIntro: the first session check', () => {
  it('says what is happening from the first frame, and the artwork is decorative', () => {
    render(<SessionIntro />);
    expect(screen.getByRole('status')).toHaveTextContent('Memeriksa sesi…');
    expect(screen.getByText('BIONS')).toBeVisible();
    expect(screen.getByTestId('session-intro-mark')).toHaveAttribute('aria-hidden', 'true');
  });

  it('"Lewati animasi" hides only the artwork: the check goes on, the words stay and focus is kept', async () => {
    render(<SessionIntro />);
    const button = screen.getByRole('button', { name: 'Lewati animasi' });
    await userEvent.click(button);
    expect(screen.queryByTestId('session-intro-mark')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Memeriksa sesi…');
    expect(button).toHaveAccessibleName('Menunggu verifikasi');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
  });
});
