import { createRef, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TextInput } from './TextInput.jsx';

function Controlled(props) {
  const [value, setValue] = useState('');
  return <TextInput aria-label="Email" value={value} onChange={(event) => setValue(event.target.value)} {...props} />;
}

describe('TextInput', () => {
  it('renders a text input with a placeholder', () => {
    render(<TextInput aria-label="Email" placeholder="nama@contoh.id" />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('placeholder', 'nama@contoh.id');
  });

  it('shows the controlled value and reports typing', async () => {
    const user = userEvent.setup();
    render(<Controlled />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    await user.type(input, 'raka@contoh.id');
    expect(input).toHaveValue('raka@contoh.id');
  });

  it('calls onChange for each change', async () => {
    const onChange = vi.fn();
    render(<TextInput aria-label="Kode" value="" onChange={onChange} />);
    await userEvent.setup().type(screen.getByRole('textbox'), 'ab');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('cannot be edited or focused when disabled', async () => {
    const user = userEvent.setup();
    render(<Controlled disabled />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toBeDisabled();
    await user.type(input, 'x');
    expect(input).toHaveValue('');
  });

  it('read-only keeps focus and value but refuses typing', async () => {
    const user = userEvent.setup();
    render(<TextInput aria-label="Akun" value="Akun simulasi utama" readOnly onChange={() => {}} />);
    const input = screen.getByRole('textbox', { name: 'Akun' });
    await user.type(input, 'zzz');
    expect(input).toHaveValue('Akun simulasi utama');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveFocus(); // still focusable, unlike a disabled input
  });

  it('marks invalid input for assistive technology', () => {
    render(<TextInput aria-label="Email" invalid />);
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('is not marked invalid by default', () => {
    render(<TextInput aria-label="Email" />);
    expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-invalid');
  });

  it('passes native attributes and supports a ref', () => {
    const ref = createRef();
    render(<TextInput aria-label="Sandi" type="password" autoComplete="current-password" inputMode="text" ref={ref} />);
    const input = ref.current;
    expect(input).toBeInstanceOf(HTMLInputElement);
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
  });

  it('renders an end adornment next to the input', () => {
    render(<TextInput aria-label="Sandi" endAdornment={<button type="button">Tampilkan</button>} />);
    expect(screen.getByRole('button', { name: 'Tampilkan' })).toBeInTheDocument();
  });

  it('accepts a className for the outer box, not for the input element', () => {
    const { container } = render(<TextInput aria-label="Email" className="max-w-sm" />);
    expect(container.firstChild).toHaveClass('max-w-sm');
    expect(screen.getByRole('textbox')).not.toHaveClass('max-w-sm');
  });

  describe('normal, read-only and disabled are three different things', () => {
    it('normal: editable, focusable, not read-only', async () => {
      const user = userEvent.setup();
      render(<Controlled />);
      const input = screen.getByRole('textbox');
      await user.type(input, 'a');
      expect(input).toHaveValue('a');
      expect(input).not.toHaveAttribute('readonly');
      expect(input).toBeEnabled();
    });

    it('read-only: not editable, but focusable and announced as read-only', async () => {
      const user = userEvent.setup();
      render(<TextInput aria-label="Akun" value="Akun simulasi utama" readOnly onChange={() => {}} />);
      const input = screen.getByRole('textbox', { name: 'Akun' });
      expect(input).toHaveAttribute('readonly');
      expect(input).toBeEnabled();
      await user.tab();
      expect(input).toHaveFocus();
    });

    it('disabled: not editable and skipped by Tab', async () => {
      const user = userEvent.setup();
      render(<TextInput aria-label="Akun" value="Tidak bisa diubah" disabled onChange={() => {}} />);
      await user.tab();
      expect(screen.getByRole('textbox', { name: 'Akun' })).not.toHaveFocus();
      expect(screen.getByRole('textbox', { name: 'Akun' })).toBeDisabled();
    });

    it('read-only keeps the same visible border as a normal input (WCAG 1.4.11 contract)', () => {
      const { container, rerender } = render(<TextInput aria-label="A" />);
      expect(container.firstChild).toHaveClass('border-ink-3');
      rerender(<TextInput aria-label="A" readOnly />);
      expect(container.firstChild).toHaveClass('border-ink-3');
      rerender(<TextInput aria-label="A" disabled />);
      expect(container.firstChild).not.toHaveClass('border-ink-3'); // disabled is intentionally lighter
    });
  });

  it('invalid and read-only can be combined and both are exposed to assistive technology', () => {
    render(<TextInput aria-label="Akun" invalid readOnly value="x" onChange={() => {}} />);
    const input = screen.getByRole('textbox', { name: 'Akun' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('readonly');
  });

  it('a disabled input stays disabled even when also marked invalid', () => {
    render(<TextInput aria-label="Akun" invalid disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
  });
});
