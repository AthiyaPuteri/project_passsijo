import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PostOptions } from './PostOptions.jsx';

const options = (props) => render(
  <div>
    <p>Di luar</p>
    <PostOptions label="postingan nomor 7" edit={null} onReport={null} {...props} />
  </div>,
);

describe('PostOptions, the "…" list of a post', () => {
  it('opens and closes from its button, which says whether it is open', async () => {
    options({ onReport: vi.fn() });
    const button = screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Laporkan postingan nomor 7' })).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list')).toHaveAttribute('id', button.getAttribute('aria-controls'));
    await userEvent.click(button);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('Escape closes it and puts the focus back on its button; a click outside closes it', async () => {
    options({ onReport: vi.fn() });
    const button = screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' });
    await userEvent.click(button);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Laporkan postingan nomor 7' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(screen.getByText('Di luar'));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('choosing an item closes the list and does it', async () => {
    const onReport = vi.fn();
    const onClick = vi.fn();
    const onDelete = vi.fn();
    options({ onReport, edit: { onClick }, onDelete });
    await userEvent.click(screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit postingan nomor 7' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' }));
    await userEvent.click(screen.getByRole('button', { name: 'Laporkan postingan nomor 7' }));
    expect(onReport).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hapus postingan nomor 7' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('Edit from a list is a link to the page of the post; with nothing to offer there is no button', async () => {
    const { unmount } = options({ edit: { to: '/app/community/posts/7?edit=1' } });
    await userEvent.click(screen.getByRole('button', { name: 'Pilihan untuk postingan nomor 7' }));
    expect(screen.getByRole('link', { name: 'Edit postingan nomor 7' })).toHaveAttribute('href', '/app/community/posts/7?edit=1');
    expect(screen.queryByRole('button', { name: /Laporkan/ })).not.toBeInTheDocument();
    unmount();
    options({});
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
