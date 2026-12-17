import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button.jsx';

describe('Button', () => {
  it('renders a real button with type="button" by default', () => {
    render(<Button>Beli</Button>);
    expect(screen.getByRole('button', { name: 'Beli' })).toHaveAttribute('type', 'button');
  });

  it('supports an explicit submit type', () => {
    render(<Button type="submit">Masuk</Button>);
    expect(screen.getByRole('button', { name: 'Masuk' })).toHaveAttribute('type', 'submit');
  });

  it('calls onClick when clicked', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Beli</Button>);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Beli' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('can be activated with the keyboard (Enter and Space)', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Beli</Button>);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Beli' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('does not call onClick when disabled, and is natively disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Beli
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Beli' });
    expect(button).toBeDisabled();
    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('while loading: shows the loading label, is busy, ignores clicks, but stays focusable', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="Mengirim…" onClick={onClick}>
        Beli
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Mengirim…' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button).toHaveFocus(); // not disabled, so keyboard and screen-reader users keep their place
    expect(screen.queryByText('Beli')).not.toBeInTheDocument();
  });

  it('a normal submit button submits its form (positive control for the loading case)', async () => {
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Kirim</Button>
      </form>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kirim' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('a loading submit button does not submit its form, by click or by Enter in a field', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <input aria-label="Jumlah" />
        <Button type="submit" loading>
          Kirim
        </Button>
      </form>,
    );
    await user.click(screen.getByRole('button'));
    await user.type(screen.getByLabelText('Jumlah'), '5{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('falls back to the primary variant for an unknown variant and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<Button variant="danger">Hapus</Button>);
    expect(screen.getByRole('button', { name: 'Hapus' })).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Button: unknown variant "danger"'));
  });

  it('keeps the spinner out of the accessible name', () => {
    render(<Button loading>Kirim</Button>);
    expect(screen.getByRole('button')).toHaveAccessibleName('Memproses…');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it.each(['primary', 'secondary', 'link'])('renders the %s variant as a button', (variant) => {
    render(<Button variant={variant}>Aksi</Button>);
    expect(screen.getByRole('button', { name: 'Aksi' })).toBeInTheDocument();
  });

  // jsdom has no layout engine; this guards the class that implements the 44px target (verified in a real browser).
  it('keeps the 44px minimum touch-target classes on every variant', () => {
    render(
      <>
        <Button variant="primary">A</Button>
        <Button variant="secondary">B</Button>
        <Button variant="link">C</Button>
      </>,
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveClass('min-h-11', 'min-w-11');
    }
  });

  it('can fill the width of its container', () => {
    render(<Button fullWidth>Masuk</Button>);
    expect(screen.getByRole('button')).toHaveClass('w-full');
  });

  it('passes accessibility attributes through (icon-only buttons need aria-label)', () => {
    render(<Button aria-label="Tutup">×</Button>);
    expect(screen.getByRole('button', { name: 'Tutup' })).toBeInTheDocument();
  });
});
