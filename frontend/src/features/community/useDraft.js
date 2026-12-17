import { useEffect, useState } from 'react';

/**
 * The state of one writing form: what is typed, what is wrong with it, and a newer version of the text that is being edited. A failed send keeps every word; nothing is kept outside the page.
 *
 * @param {object} options
 * @param {{ current: HTMLFormElement | null }} options.form
 * @param {object | null} options.original the post or reply that is edited; null for a new one
 * @param {(original: object | null) => object} options.toInput
 * @param {(input: object, original: object | null) => { body: object, errors: Record<string, string> }} options.check
 * @param {string[]} options.fields in the order they stand in the form: the first wrong one takes the focus
 * @param {(error: any) => Record<string, string>} options.describe the failure per field, `form` when it is about none
 * @param {(body: object, from: object | null) => Promise<{ ok: boolean, error?: any, conflict?: boolean, latest?: object | null }>} options.onSend
 * @param {() => void} [options.onSent]
 * @param {(problems: Record<string, string>) => void} [options.onProblems] before they are shown
 */
export function useDraft({ form, original, toInput, check, fields, describe, onSend, onSent, onProblems }) {
  const [from, setFrom] = useState(original); // the version an edit starts from
  const [input, setInput] = useState(() => toInput(original));
  const [problems, setProblems] = useState({});
  const [conflict, setConflict] = useState(null); // { latest } while the customer has to choose
  const [wrong, setWrong] = useState(null); // { field }: a new object each time, so the same field is focused again

  useEffect(() => {
    if (wrong === null) return;
    const control = form.current?.elements.namedItem(wrong.field);
    (control instanceof Element ? control : control?.[0])?.focus(); // a group of checkboxes is a list
  }, [wrong, form]);

  const change = (field, value) => {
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
    const result = await onSend(body, version);
    if (result.ok) {
      setConflict(null);
      onSent?.();
      if (original === null) setInput((current) => (current === input ? toInput(null) : current)); // what was typed meanwhile is not thrown away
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
