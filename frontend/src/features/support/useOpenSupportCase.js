import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { keepDraft, keptDraft } from '../../hooks/keptDrafts.js';
import { useDraftGuard, useLeaveGuard } from '../../hooks/leaveGuard.js';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { isAbortError } from '../../services/appError.js';
import { getSupportWriteApi } from '../../services/supportWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { SUPPORT_MESSAGES } from './messages.js';
import { checkOpenDraft, describeWriteFailure, EMPTY_OPEN_DRAFT, findPossibleCases } from './supportModel.js';

const generationNow = () => useAuthStore.getState().generation;

/**
 * The form "Kirim pertanyaan" (Batch 19c): the draft, its check, ONE POST /support/cases per intent, and what is honest after a write that was not answered. Everything the customer typed lives HERE, in memory only (no URL, no
 * storage; leaving the page keeps it, hooks/keptDrafts.js), and belongs to the authentication generation it was typed under: another user, or a session that ended, sees an empty form (the old draft is not carried over).
 *
 *   idle        the form; `errors` hold the problems of the last check (the text is never changed)
 *   submitting  one POST is on the wire: a second click or Enter sends nothing (and the transport would share the one request)
 *   uncertain   the POST was not answered (timeout, lost connection, 5xx, unreadable answer): NOTHING is sent again. The draft stays. `check()` reads GET /support/cases and lists the cases that MAY be this one (evidence, not
 *               proof); the customer decides: open one, send again (only after a check was made), or discard the draft
 *   created     the server answered 201 with a case it made: `onCreated(caseId)` is called once and the draft is cleared
 *
 * No Idempotency-Key exists for Support, so a send after an unclear one can make a second case; that is said in words, and the server's limit of five open cases bounds it (decision D-S3).
 *
 * @param {{ onCreated: (caseId: number) => void }} options
 */
export function useOpenSupportCase({ onCreated }) {
  const generation = useAuthStore((state) => state.generation);
  const language = useLanguage(); // a notice is written in the language of the moment it is made
  const [state, setState] = useState(() => keptDraft('support') ?? { generation, draft: EMPTY_OPEN_DRAFT, phase: 'idle', errors: {}, notice: null, kind: null, attempt: null, found: null, coverage: null, checked: false, focusSeq: 0 });
  const mine = state.generation === generation;
  const view = mine ? state : { generation, draft: EMPTY_OPEN_DRAFT, phase: 'idle', errors: {}, notice: null, kind: null, attempt: null, found: null, coverage: null, checked: false, focusSeq: 0 };
  const pass = useDraftGuard(JSON.stringify(view.draft), JSON.stringify(EMPTY_OPEN_DRAFT));
  const passSending = useLeaveGuard(view.phase === 'submitting' ? 'sending' : null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const controller = useRef(null);
  const latest = useRef(view);
  useLayoutEffect(() => {
    latest.current = view;
  });

  // the page went away while it was being sent (the session could not be checked): nobody hears the answer, so on return it is unclear and has to be checked first
  useEffect(() => {
    const left = state.phase === 'submitting' ? { phase: 'uncertain', kind: 'uncertain', checked: false } : {};
    keepDraft('support', { ...state, errors: {}, focusSeq: 0, ...left });
  }, [state]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);

  const patch = useCallback((changes, forGeneration) => {
    if (!mounted.current || generationNow() !== forGeneration) return;
    setState((previous) => ({ ...(previous.generation === forGeneration ? previous : { generation: forGeneration, draft: EMPTY_OPEN_DRAFT, phase: 'idle', errors: {}, notice: null, kind: null, attempt: null, found: null, coverage: null, checked: false, focusSeq: 0 }), ...changes }));
  }, []);

  const setField = useCallback((field, value) => {
    const gen = generationNow();
    setState((previous) => {
      const base = previous.generation === gen ? previous : { generation: gen, draft: EMPTY_OPEN_DRAFT, phase: 'idle', errors: {}, notice: null, kind: null, attempt: null, found: null, coverage: null, checked: false, focusSeq: 0 };
      if (base.phase === 'submitting') return base;
      const errors = { ...base.errors };
      delete errors[field];
      return { ...base, draft: { ...base.draft, [field]: value }, errors };
    });
  }, []);

  const submit = useCallback(async () => {
    const current = latest.current;
    if (busy.current || current.phase === 'submitting') return;
    if (current.phase === 'uncertain' && !current.checked) return; // check first: a blind second send is how a case is doubled
    const gen = generationNow();
    const errors = checkOpenDraft(current.draft, language);
    if (Object.keys(errors).length > 0) {
      patch({ errors, notice: null, kind: null, focusSeq: current.focusSeq + 1 }, gen);
      return;
    }
    busy.current = true;
    const { draft } = current;
    const attemptedAt = Date.now();
    patch({ phase: 'submitting', errors: {}, notice: null, kind: null, found: null, attempt: { subject: draft.subject, category: draft.category, attemptedAt } }, gen);
    try {
      const created = await getSupportWriteApi().openCase({ subject: draft.subject, category: draft.category, message: draft.message, generation: gen });
      keepDraft('support', undefined); // also when the page was left meanwhile
      if (!mounted.current || generationNow() !== gen) return;
      patch({ draft: EMPTY_OPEN_DRAFT, phase: 'idle', attempt: null }, gen);
      pass();
      passSending();
      onCreated(created.caseId);
    } catch (error) {
      if (!mounted.current || generationNow() !== gen) return; // the session changed: its answer is not applied to the new one
      const words = describeWriteFailure(error, { what: 'open' }, language);
      if (words.kind === 'uncertain') patch({ phase: 'uncertain', notice: words.text, kind: 'uncertain', checked: false }, gen);
      else patch({ phase: 'idle', notice: words.text, kind: words.kind, attempt: null, errors: words.kind === 'invalid' ? fieldErrorsOf(error, language) : {} }, gen);
    } finally {
      busy.current = false;
    }
  }, [onCreated, pass, passSending, patch, language]);

  const check = useCallback(async () => {
    const current = latest.current;
    if (current.phase !== 'uncertain' || busy.current || current.attempt === null) return;
    const gen = generationNow();
    busy.current = true;
    controller.current?.abort();
    controller.current = new AbortController();
    try {
      const { items, total } = await getSupportWriteApi().checkCases({ generation: gen, signal: controller.current.signal });
      patch({ found: findPossibleCases(items, current.attempt, language), coverage: { looked: items.length, total }, checked: true, notice: null }, gen);
    } catch (error) {
      if (isAbortError(error)) return;
      patch({ found: null, coverage: null, checked: true, notice: translate(SUPPORT_MESSAGES, language, 'check.failed') }, gen);
    } finally {
      busy.current = false;
    }
  }, [patch, language]);

  const discard = useCallback(() => {
    patch({ draft: EMPTY_OPEN_DRAFT, phase: 'idle', errors: {}, notice: null, kind: null, attempt: null, found: null, coverage: null, checked: false }, generationNow());
  }, [patch]);

  return { draft: view.draft, phase: view.phase, errors: view.errors, notice: view.notice, kind: view.kind, found: view.found, coverage: view.coverage, checked: view.checked, focusSeq: view.focusSeq, setField, submit, check, discard };
}

/** The fields the server named in a 400 (its words are not shown): the topic, subject or message. */
function fieldErrorsOf(error, language) {
  const say = (key) => translate(SUPPORT_MESSAGES, language, key);
  const names = new Set((error?.details?.fieldErrors ?? []).map((item) => item.field));
  const errors = {};
  if (names.has('subject')) errors.subject = say('server.subject');
  if (names.has('category')) errors.category = say('problem.category');
  if (names.has('message')) errors.message = say('server.message');
  return errors;
}
