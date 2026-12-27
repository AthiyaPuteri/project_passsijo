import { useEffect, useId, useRef, useState } from 'react';
import { Button, FormField, TextInput } from '../../components/index.js';
import { useLeaveGuard } from '../../hooks/leaveGuard.js';
import { BIO_MAX, checkProfileInput } from '../../utils/profileContract.js';
import { describeProfileProblem } from './profileModel.js';
import { TextArea } from './TextArea.jsx';
import { useLanguage, useT } from '../../i18n/index.js';
import { PROFILE_MESSAGES } from './profileMessages.js';


/**
 * Create or change my profile: the three things the contract keeps (handle, name, bio). What can be seen at once is checked here; whether a handle is free or reserved is the server's answer, shown at the field.
 * A failed save keeps what was typed. The edit form opens below the profile, so its heading takes focus then: the page scrolls to it and a screen reader starts there.
 *
 * @param {object} props
 * @param {{ handle: string, displayName: string, bio: string | null } | null} props.profile null: there is none yet
 * @param {boolean} props.saving
 * @param {(body: { handle: string, displayName: string, bio: string | null }) => Promise<{ ok: boolean, error?: any }>} props.onSave
 * @param {() => void} [props.onCancel]
 */
export function ProfileForm({ profile, saving, onSave, onCancel }) {
  const t = useT(PROFILE_MESSAGES);
  const language = useLanguage();
  const before = { handle: profile?.handle ?? '', displayName: profile?.displayName ?? '', bio: profile?.bio ?? '' };
  const [input, setInput] = useState(before);
  useLeaveGuard(saving ? 'sending' : Object.keys(before).some((field) => input[field] !== before[field]) ? 'lost' : null);
  const [problems, setProblems] = useState({});
  const form = useRef(null);
  const heading = useRef(null);
  const titleId = useId();
  const opensBelow = profile !== null;
  useEffect(() => {
    if (opensBelow) heading.current.focus();
  }, [opensBelow]);

  const change = (field) => (event) => {
    if (saving) return; // the form closes with the answer: more words would be lost
    const value = event.target.value;
    setInput((current) => ({ ...current, [field]: value }));
    setProblems((current) => (current[field] || current.form ? { ...current, [field]: undefined, form: undefined } : current));
  };
  const show = (found) => {
    setProblems(found);
    const first = ['handle', 'displayName', 'bio'].find((field) => found[field]);
    if (first) form.current?.elements.namedItem(first)?.focus();
  };
  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const { body, errors } = checkProfileInput(input, language);
    if (Object.keys(errors).length > 0) {
      show(errors);
      return;
    }
    setProblems({});
    const result = await onSave(body);
    if (!result.ok) show(describeProfileProblem(result.error, language));
  };

  return (
    <section aria-labelledby={titleId} className="min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8">
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-section text-ink outline-none">{t(profile ? 'edit' : 'form.data')}</h2>
      <p className="mt-1 text-body text-ink-2">{t('form.public')}</p>
      <form ref={form} noValidate onSubmit={submit} className="mt-6 flex max-w-col-major flex-col gap-5">
        <FormField label={t('form.name')} required error={problems.displayName}>
          {(control) => <TextInput {...control} name="displayName" autoComplete="off" value={input.displayName} onChange={change('displayName')} />}
        </FormField>
        <FormField label={t('form.handle')} required error={problems.handle} hint={t('form.handleHint')}>
          {(control) => <TextInput {...control} name="handle" autoComplete="off" autoCapitalize="none" spellCheck="false" value={input.handle} onChange={change('handle')} />}
        </FormField>
        <FormField label={t('form.bio')} error={problems.bio} hint={t('form.bioHint', { count: input.bio.length, max: BIO_MAX })}>
          {(control) => <TextArea {...control} name="bio" value={input.bio} onChange={change('bio')} />}
        </FormField>
        {problems.form ? <p role="alert" className="text-label text-loss">{problems.form}</p> : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={saving} loadingLabel={t('form.saving')}>{t(profile ? 'form.save' : 'make')}</Button>
          {onCancel ? <Button variant="secondary" onClick={onCancel} disabled={saving}>{t('cancel')}</Button> : null}
        </div>
      </form>
    </section>
  );
}
