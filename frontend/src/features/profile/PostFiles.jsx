import { Icon } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { POST_MESSAGES } from './postMessages.js';
import { TEXT_LINK } from './ProfileLink.jsx';
import { usePostFile } from './usePostFile.js';

/** The files of a post beside its picture, each to save. Others get checked files only; the writer also sees one that is still being checked or was refused. @param {{ post: { postId: number, files: object[] } }} props */
export function PostFiles({ post }) {
  const t = useT(POST_MESSAGES);
  const { busy, failed, save } = usePostFile(post.postId);
  if (post.files.length === 0) return null;
  return (
    <ul aria-label={t('files')} className="mt-3 flex flex-col">
      {post.files.map(({ attachmentId, type, status }) => {
        const kind = type === 'application/pdf' ? 'pdf' : 'image';
        return (
          <li key={attachmentId} className="flex min-w-0 flex-wrap items-center gap-x-2 text-label text-ink-2">
            <Icon name={kind === 'pdf' ? 'documents' : 'image'} size={20} />
            {status === 'CLEAN' ? (
              <button type="button" onClick={() => save(attachmentId)} disabled={busy !== null} className={TEXT_LINK}>
                {t(busy === attachmentId ? 'file.saving' : `file.${kind}`)}{' '}<span className="sr-only">{t('number.post', { id: post.postId })}</span>
              </button>
            ) : (
              <span className="inline-flex min-h-11 items-center">{t(status === 'PENDING' ? 'file.scanning' : 'file.refused')}</span>
            )}
            {failed === attachmentId ? <span role="alert" className="text-loss">{t('file.failed')}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
