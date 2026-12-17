import { useRef } from 'react';
import { Button, EmptyState, ErrorState, LoadingState, Reveal } from '../../components/index.js';
import { describeReadError } from './profileModel.js';

/**
 * One page of posts with its states and its pager: the posts of a profile, the feed, or the replies to a post. Fetches nothing.
 *
 * @param {object} props
 * @param {string} props.id of the heading
 * @param {string} props.title
 * @param {'postingan' | 'balasan'} [props.noun]
 * @param {{ status: 'loading' | 'error' | 'empty' | 'blocked' | 'ready', reason?: 'none' | 'range', error?: any, retry?: () => void, retrying?: boolean, stale?: boolean,
 *   data: null | { posts: object[], page: number, pageCount: number, total: number, from: number, to: number } }} props.section see usePostPage
 * @param {{ title: string, description?: string, action?: React.ReactNode }} props.empty what is said when there is nothing to show
 * @param {(post: object) => React.ReactNode} props.renderPost
 * @param {(page: number) => void} props.onPageChange
 * @param {React.ReactNode} [props.toolbar] between the heading and the list: what chooses the posts
 * @param {React.ReactNode} [props.children] below the list
 */
export function PostSection({ id, title, noun = 'postingan', section, empty, renderPost, onPageChange, toolbar, children }) {
  const heading = useRef(null);
  const { data } = section;
  const go = (page) => {
    onPageChange(page);
    heading.current?.focus(); // the pressed button is about to be replaced by the loading state: keep the place
  };
  const Noun = noun === 'balasan' ? 'Balasan' : 'Postingan';
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8">
      <h2 id={id} ref={heading} tabIndex={-1} className="text-section text-ink outline-none">{title}</h2>
      {toolbar}
      <Reveal status={section.status}>
        {section.status === 'loading' ? <LoadingState embedded label={`Memuat ${noun}…`} shape="text" rows={4} className="mt-4" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded className="mt-4" title={`${Noun} tidak dapat dimuat`} message={describeReadError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying} />
        ) : null}
        {section.status === 'blocked' || (section.status === 'empty' && section.reason === 'none') ? <EmptyState embedded className="mt-4" {...empty} /> : null}
        {section.status === 'empty' && section.reason === 'range' ? (
          <EmptyState embedded className="mt-4" title={`Halaman ini tidak berisi ${noun}.`} description={`Daftar hanya sampai halaman ${data.pageCount}.`} action={<Button variant="secondary" onClick={() => go(1)}>Ke halaman pertama</Button>} />
        ) : null}
        {section.status === 'ready' ? (
          <>
            {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. {Noun} di bawah mungkin sudah tidak terbaru.</p> : null}
            {data.posts.map(renderPost)}
          </>
        ) : null}
      </Reveal>
      {section.status === 'ready' && data.pageCount > 1 ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-label text-ink-2">Menampilkan {data.from}–{data.to} dari {data.total} {noun}, halaman {data.page} dari {data.pageCount}</p>
          <div className="flex flex-wrap gap-3" role="group" aria-label={`Halaman ${noun}`}>
            <Button variant="secondary" disabled={data.page <= 1} onClick={() => go(data.page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" disabled={data.page >= data.pageCount} onClick={() => go(data.page + 1)}>Berikutnya</Button>
          </div>
        </div>
      ) : null}
      {children}
    </section>
  );
}
