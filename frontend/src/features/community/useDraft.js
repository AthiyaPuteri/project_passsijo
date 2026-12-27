import { useEffect, useState } from 'react';
import { keepDraft, keptDraft } from '../../hooks/keptDrafts.js';
import { useDraftGuard, useLeaveGuard } from '../../hooks/leaveGuard.js';

/**
 * The state of one writing form: what is typed, what is wrong with it, and a newer version of the text that is being edited. A failed send keeps every word, and so does leaving the page with a new text (hooks/keptDrafts.js: memory only).
 *
 * @param {object} options
 * @param {{ current: HTMLFormElement | null }} options.form
 * @param {object | null} options.original the post or reply that is edited; null for a new one
 * @param {string} [options.keepAs] the name a NEW text is kept under when the page is left; an edit is not kept
 * @param {(original: object | null) => object} options.toInput
 * @param {(input: object, original: object | null) => { body: object, errors: Record<string, string> }} options.check
 * @param {string[]} options.fields in the order they stand in the form: the first wrong one takes the focus
 * @param {(error: any) => Record<string, string>} options.describe the failure per field, `form` when it is about none
 * @param {(body: object, from: object | null) => Promise<{ ok: boolean, error?: any, conflict?: boolean, latest?: object | null }>} options.onSend
 * @param {(result: object) => void} [options.onSent] with what `onSend` answered
 * @param {(problems: Record<string, string>) => void} [options.onProblems] before they are shown
 */
export function useDraft({ form, original, keepAs, toInput, check, fields, describe, onSend, onSent, onProblems }) {
  const [from, setFrom] = useState(original); // the version an edit starts from
  const [input, setInput] = useState(() => (keepAs && keptDraft(keepAs)) ?? toInput(original));
  const [problems, setProblems] = useState(() => (keepAs && keptDraft(`${keepAs}:problems`)) ?? {}); // "it may already be sent" has to come back with the text
  const [conflict, setConflict] = useState(null); // { latest } while the customer has to choose
  const [wrong, setWrong] = useState(null); // { field }: a new object each time, so the same field is focused again
  const typed = JSON.stringify(input);
  const before = JSON.stringify(toInput(from));
  const passDraft = useDraftGuard(keepAs ? typed : '', keepAs ? before : '');
  const passEdit = useLeaveGuard(!keepAs && typed !== before ? 'lost' : null);
  const [sending, setSending] = useState(false);
  const passSending = useLeaveGuard(sending ? 'sending' : null);

  useEffect(() => {
    if (!keepAs) return;
    keepDraft(keepAs, input);
    keepDraft(`${keepAs}:problems`, problems);
  }, [keepAs, input, problems]);

  useEffect(() => {
    if (wrong === null) return;
    const control = form.current?.elements.namedItem(wrong.field);
    (control instanceof Element ? control : control?.[0])?.focus(); // a group of checkboxes is a list
  }, [wrong, form]);

  const change = (field, value) => {
    if (sending && original !== null) return; // an edit closes with the answer: more words would be lost
    setInput((current) => ({ ...current, [field]: value }));
    setProblems((current) => (current[field] || current.form ? { ...current, [field]: undefined, form: undefined } : current));
  };
  const show = (found) => {
    onProblems?.(found);
    setProblems(found);
    const field = fields.find((name) => found[name]);
    if (field) setWrong({ field });
  };

  const send = async (version) => {
    const { body, errors } = check(input, version);
    if (Object.keys(errors).length > 0) {
      show(errors);
      return;
    }
    setProblems({});
    setSending(true);
    let result;
    try {
      result = await onSend(body, version);
    } finally {
      passSending();
      setSending(false);
    }
    if (result.ok) {
      if (keepAs && keptDraft(keepAs) === input) { // not when more was typed meanwhile
        keepDraft(keepAs, undefined);
        passDraft();
      }
      passEdit();
      setConflict(null);
      if (original === null) setInput((current) => (current === input ? toInput(null) : current)); // what was typed meanwhile is not thrown away
      onSent?.(result);
    } else if (result.conflict) setConflict({ latest: result.latest });
    else if (result.error) show(describe(result.error)); // no error: one was already on its way
  };

  return {
    input,
    problems,
    conflict,
    change,
    submit: () => send(from),
    /** Forget my words and go on from the newest version. */
    takeLatest: () => {
      setInput(toInput(conflict.latest));
      setFrom(conflict.latest);
      setConflict(null);
    },
    /** My words on top of the newest version. Only ever on the customer's own press. */
    keepMine: () => {
      setFrom(conflict.latest);
      return send(conflict.latest);
    },
    clear: () => {
      setInput(toInput(original));
      setProblems({});
    },
  };
}
