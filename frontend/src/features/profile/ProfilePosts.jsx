import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, Reveal } from '../../components/index.js';
import { PostCard } from './PostCard.jsx';
import { describeReadError } from './profileModel.js';

/**
 * The published posts of one profile, one page of the server at a time, newest first. Fetches nothing.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'empty' | 'blocked' | 'ready', reason?: 'none' | 'range', error?: any, retry?: () => void, retrying?: boolean, stale?: boolean,
 *   data: null | { posts: object[], page: number, pageCount: number, total: number, from: number, to: number } }} props.section
 * @param {boolean} props.isMe
 * @param {boolean} props.canReact the viewer has a profile of their own
 * @param {object} props.actions see useProfilePage
 * @param {(page: number) => void} props.onPageChange
 * @param {(post: object) => void} props.onReport
 */
export function ProfilePosts({ section, isMe, canReact, actions, onPageChange, onReport }) {
  const title = useRef(null);
  const { data } = section;
  const go = (page) => {
    onPageChange(page);
    title.current?.focus(); // the pressed button is about to be replaced by the loading state: keep the place
  };
  return (
    <section aria-labelledby="postingan-title" className="min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8">
      <h2 id="postingan-title" ref={title} tabIndex={-1} className="text-section text-ink outline-none">Postingan</h2>
      <Reveal status={section.status}>
        {section.status === 'loading' ? <LoadingState embedded label="Memuat postingan…" shape="text" rows={4} className="mt-4" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded className="mt-4" title="Postingan tidak dapat dimuat" message={describeReadError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying} />
        ) : null}
        {section.status === 'blocked' ? <EmptyState embedded className="mt-4" title="Postingan disembunyikan." description="Anda memblokir profil ini. Buka blokir untuk melihat postingannya lagi." /> : null}
        {section.status === 'empty' && section.reason === 'none' ? (
          <EmptyState embedded className="mt-4" title={isMe ? 'Anda belum punya postingan.' : 'Belum ada postingan yang dapat ditampilkan.'} description={isMe ? 'Postingan yang sudah terbit akan tampil di sini.' : undefined} />
        ) : null}
        {section.status === 'empty' && section.reason === 'range' ? (
          <EmptyState embedded className="mt-4" title="Halaman ini tidak berisi postingan." description={`Daftar hanya sampai halaman ${data.pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
        ) : null}
        {section.status === 'ready' ? (
          <>
            {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Postingan di bawah mungkin sudah tidak terbaru.</p> : null}
            {data.posts.map((post) => (
              <PostCard
                key={post.postId}
                post={post}
                pending={actions.pending[`post:${post.postId}`] === true}
                message={actions.messages[`post:${post.postId}`]}
                onReact={canReact ? actions.react : null}
                onReport={onReport}
              />
            ))}
          </>
        ) : null}
      </Reveal>
      {section.status === 'ready' && data.pageCount > 1 ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-label text-ink-2">Menampilkan {data.from}–{data.to} dari {data.total} postingan, halaman {data.page} dari {data.pageCount}</p>
          <div className="flex flex-wrap gap-3" role="group" aria-label="Halaman postingan">
            <Button variant="secondary" disabled={data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" disabled={data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
