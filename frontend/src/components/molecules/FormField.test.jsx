import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FormField } from './FormField.jsx';
import { TextInput } from '../atoms/TextInput.jsx';

function Field(props) {
  return (
    <FormField label="Email" {...props}>
      {(control) => <TextInput {...control} />}
    </FormField>
  );
}

describe('FormField', () => {
  it('connects the label to the control', () => {
    render(<Field />);
    const input = screen.getByLabelText('Email');
    expect(input.tagName).toBe('INPUT');
    expect(screen.getByText('Email').tagName).toBe('LABEL');
  });

  it('shows helper text and links it with aria-describedby', () => {
    render(<Field hint="Pakai email yang terdaftar" />);
    const input = screen.getByLabelText('Email');
    const hint = screen.getByText('Pakai email yang terdaftar');
    expect(input).toHaveAccessibleDescription('Pakai email yang terdaftar');
    expect(input.getAttribute('aria-describedby')).toBe(hint.id);
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('shows the error as an alert, marks the input invalid, and replaces the hint', () => {
    render(<Field hint="Pakai email yang terdaftar" error="Email tidak valid" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Email tidak valid');
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Email tidak valid');
    expect(screen.queryByText('Pakai email yang terdaftar')).not.toBeInTheDocument();
  });

  it('does not rely on colour for the error: an icon and text are present', () => {
    const { container } = render(<Field error="Wajib diisi" />);
    expect(container.querySelector('[data-icon="info"]')).toBeInTheDocument();
    expect(screen.getByText('Wajib diisi')).toBeVisible();
  });

  it('marks a required field with visible text and aria-required, without native validation', () => {
    render(<Field required />);
    expect(screen.getByText('(wajib)')).toBeInTheDocument();
    const input = screen.getByLabelText(/Email/);
    expect(input).toBeRequired();
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).not.toHaveAttribute('required'); // the browser's own validation bubble must not compete with app messages
  });

  it('a required field in a form is not blocked by native validation', async () => {
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Field required />
        <button type="submit">Kirim</button>
      </form>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kirim' }));
    expect(onSubmit).toHaveBeenCalledTimes(1); // empty required field still reaches the app's own validation
  });

  it('is not marked required unless asked', () => {
    render(<Field />);
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-required');
    expect(screen.queryByText('(wajib)')).not.toBeInTheDocument();
  });

  it('has no description when there is no hint or error', () => {
    render(<Field />);
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ends the message in a full stop for a screen reader only when another description follows and it has none yet', () => {
    const show = (props) => render(<FormField label="Harga" {...props}>{(control) => <TextInput {...control} />}</FormField>);
    const { unmount } = show({ hint: 'Dalam rupiah' });
    expect(screen.getByLabelText('Harga')).toHaveAccessibleDescription('Dalam rupiah');
    unmount();
    const more = show({ hint: 'Dalam rupiah', more: true });
    expect(screen.getByLabelText('Harga')).toHaveAccessibleDescription('Dalam rupiah.');
    more.unmount();
    show({ error: 'Terlalu besar. Kurangi dulu.', more: true });
    expect(screen.getByLabelText('Harga')).toHaveAccessibleDescription('Terlalu besar. Kurangi dulu.');
  });

  it('gives every field its own id', () => {
    render(
      <>
        <FormField label="Email">{({ id }) => <TextInput id={id} />}</FormField>
        <FormField label="Sandi">{({ id }) => <TextInput id={id} />}</FormField>
      </>,
    );
    expect(screen.getByLabelText('Email').id).not.toBe(screen.getByLabelText('Sandi').id);
  });
});
