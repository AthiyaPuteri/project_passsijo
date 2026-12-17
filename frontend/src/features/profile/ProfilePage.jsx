import { useState } from 'react';
import { EmptyState, ErrorState, LoadingState, StaleNotice } from '../../components/index.js';
import { BlockDialog, ReportDialog } from './ProfileDialogs.jsx';
import { ProfileForm } from './ProfileForm.jsx';
import { ProfileHeader } from './ProfileHeader.jsx';
import { ProfileLink } from './ProfileLink.jsx';
import { ProfilePosts } from './ProfilePosts.jsx';
import { describeReadError } from './profileModel.js';

/** The page while there is no profile to show: loading, failed, nobody has this handle, or (on my own page) not made yet. */
function WithoutProfile({ profile, making, saving, onSave }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">{making ? 'Buat profil komunitas' : 'Profil'}</h1>
        {making ? <p className="mt-1 max-w-col-major text-body text-ink-2">Dengan profil, Anda bisa mengikuti orang dan memberi reaksi. Username, email, saldo, dan order Anda tidak ikut tampil.</p> : null}
      </div>
      {profile.status === 'loading' ? <LoadingState label="Memuat profil…" shape="figure" rows={3} /> : null}
      {profile.status === 'error' ? <ErrorState title="Profil tidak dapat dimuat" message={describeReadError(profile.error)} requestId={profile.error?.requestId ?? null} onRetry={profile.retry} retrying={profile.retrying} /> : null}
      {profile.status === 'notFound' ? <EmptyState title="Profil tidak ditemukan." description="Handle ini salah, atau pemiliknya sudah menggantinya." action={<ProfileLink to="/app/community">Ke Komunitas</ProfileLink>} /> : null}
      {making ? <ProfileForm profile={null} saving={saving} onSave={onSave} /> : null}
    </div>
  );
}

/**
 * A profile page, as presentation: somebody's public profile, or my own (with the form to make and change it). It draws the state of the reads it is given and fetches nothing.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'none' | 'notFound' | 'ready', data: object | null, error: any, stale: boolean, retry: () => void, retrying: boolean }} props.profile
 * @param {object} props.posts see ProfilePosts
 * @param {object} props.actions see useProfilePage
 * @param {boolean} [props.editing] my own page: the form is open
 * @param {((open: boolean) => void) | null} [props.onEditingChange] null on the public page
 * @param {(page: number) => void} props.onPageChange
 */
export function ProfilePage({ profile, posts, actions, editing = false, onEditingChange = null, onPageChange }) {
  const [dialog, setDialog] = useState(null); // { kind: 'block' } | { kind: 'report', post }
  const [saved, setSaved] = useState(false);
  const own = onEditingChange !== null;
  const saving = actions.pending.save === true;

  const closeForm = () => {
    onEditingChange(false);
    document.getElementById('profil-title')?.focus();
  };
  const save = async (body) => {
    const result = await actions.save(body);
    if (result.ok) {
      setSaved(true);
      closeForm();
    }
    return result;
  };
  if (profile.status !== 'ready') return <WithoutProfile profile={profile} making={own && profile.status === 'none'} saving={saving} onSave={save} />;

  const person = profile.data;
  const open = (next) => {
    actions.clearMessages(); // an old failure does not belong to the dialog that opens now
    setDialog(next);
  };
  const block = async () => {
    const result = await actions.block(true);
    if (result.ok) setDialog(null);
  };
  const formOpen = own && editing;

  return (
    <div className="flex flex-col gap-6">
      {profile.stale ? <StaleNotice onRefresh={profile.retry} refreshing={profile.retrying} /> : null}
      <ProfileHeader
        profile={person}
        actions={dialog === null ? actions : { ...actions, messages: {} }}
        editing={formOpen}
        onEdit={own ? () => { setSaved(false); onEditingChange(true); } : null}
        onBlock={() => open({ kind: 'block' })}
      />
      {saved && !formOpen ? <p role="status" className="rounded-md bg-gain-soft px-4 py-3 text-label text-gain">Profil tersimpan.</p> : null}
      {formOpen ? <ProfileForm profile={person} saving={saving} onSave={save} onCancel={closeForm} /> : null}
      <ProfilePosts section={posts} isMe={person.isMe} canReact={person.isMe || person.relation !== null} actions={actions} onPageChange={onPageChange} onReport={(post) => open({ kind: 'report', post })} />
      {dialog?.kind === 'block' ? <BlockDialog name={person.displayName} pending={actions.pending.block === true} message={actions.messages.block} onConfirm={block} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'report' ? <ReportDialog post={dialog.post} pending={actions.pending.report === true} message={actions.messages.report} onReport={actions.report} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
