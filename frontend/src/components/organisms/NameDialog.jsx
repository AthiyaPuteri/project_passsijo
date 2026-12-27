import { useId, useState } from 'react';
import { Button } from '../atoms/Button.jsx';
import { TextInput } from '../atoms/TextInput.jsx';
import { FormField } from '../molecules/FormField.jsx';
import { ModalFrame } from './ModalFrame.jsx';

/**
 * Asks for one name (a new watchlist, a device). It sends nothing itself: `onConfirm` gets the name without the spaces around it, and an empty name can not be confirmed.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} props.label
 * @param {string} [props.initial='']
 * @param {number} props.maxLength
 * @param {string} props.confirm
 * @param {string} props.cancel
 * @param {(name: string) => void} props.onConfirm
 * @param {() => void} props.onClose
 * @param {string} [props.returnFocusId]
 */
export function NameDialog({ title, label, initial = '', maxLength, confirm, cancel, onConfirm, onClose, returnFocusId }) {
  const titleId = useId();
  const [text, setText] = useState(initial);
  const name = text.trim();
  const submit = (event) => {
    event.preventDefault();
    if (name !== '') onConfirm(name);
  };
  return (
    <ModalFrame labelledBy={titleId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="outline-none text-section text-ink">{title}</h2>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <FormField label={label}>
          {(control) => <TextInput {...control} value={text} maxLength={maxLength} autoComplete="off" onChange={(event) => setText(event.target.value)} />}
        </FormField>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>{cancel}</Button>
          <Button type="submit" disabled={name === ''}>{confirm}</Button>
        </div>
      </form>
    </ModalFrame>
  );
}
