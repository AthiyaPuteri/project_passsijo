import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { ERROR_CODES } from '../../services/appError.js';
import { getOnboardingWriteApi } from '../../services/onboardingWriteSetup.js';
import { getOnboardingApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { describeRiskError, firstUnanswered, keepValidAnswers } from './riskModel.js';

const NO_QUESTIONS = Object.freeze([]);
const generationNow = () => useAuthStore.getState().generation;
const authContextNow = () => `auth:${generationNow()}`;

const NOTICES = Object.freeze({
  recorded: { tone: 'success', recheck: false, text: 'Profil risiko Anda tercatat. Server mengklasifikasikannya dan daftar di server menunjukkannya.' },
  recordedAfterUncertain: { tone: 'success', recheck: false, text: 'Profil risiko Anda tercatat. Jawaban server tidak sampai, tetapi pembacaan ulang memastikannya.' },
  unverified: { tone: 'uncertain', recheck: true, text: 'Server menjawab bahwa jawaban Anda dicatat, tetapi daftar hasil belum terbaca ulang untuk memastikannya. Periksa lagi.' },
  mismatch: { tone: 'uncertain', recheck: true, text: 'Server tidak menunjukkan hasil dengan jawaban Anda. Periksa lagi sebelum mengirim ulang.' },
  uncertain: { tone: 'uncertain', recheck: true, text: 'Belum dapat dipastikan apakah jawaban Anda tercatat. Jawaban server tidak sampai dan pembacaan ulang belum memastikannya. Periksa lagi; jawaban Anda tetap di layar dan tidak dikirim lagi dengan sendirinya.' },
  stillNone: { tone: 'uncertain', recheck: true, text: 'Daftar hasil di server belum menunjukkan jawaban Anda. Periksa lagi sebentar lagi.' },
});

/**
 * The risk questionnaire step (Batch 18d): the questions FROM THE SERVER (GET /risk-questionnaire, read while this step is shown), the answers the customer is choosing (in MEMORY only: no storage, D-06), the position in the questionnaire, and the one write
 * (POST /risk-assessments, through the onboarding write API: generation mandatory, sent once, no replay, read-back of GET /risk-assessments). The SERVER scores; nothing is scored here.
 *
 *  - Exactly one answer per question; going back and forth keeps the answers while the step is mounted. An answer to a question or option that a reloaded questionnaire no longer has is dropped.
 *  - Submitting needs every question answered (else it goes to the first unanswered one and sends nothing), is one request at a time, and sends the questionnaire version that was SHOWN.
 *  - 409 QUESTIONNAIRE_OUTDATED reloads the questionnaire (the answers that still fit stay); 400 reloads it too.
 *  - An uncertain outcome is read back; "Periksa lagi" is a READ. Nothing is sent again for the customer.
 *  - A session that changed is silent: its answer is not drawn.
 *
 * @param {{ enabled: boolean, refresh: () => Promise<void> | void }} options enabled: the step is the one being shown; refresh: reads the journey again after a write
 */
export function useRiskAssessment({ enabled, refresh }) {
  const api = getOnboardingApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => api.getRiskQuestionnaire({ signal }), { enabled, key: 'onboarding:questionnaire', context: authContext, getContext: authContextNow });
  const [answers, setAnswers] = useState({});
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | submitting | uncertain
  const [notice, setNotice] = useState(null);
  const [attention, setAttention] = useState(null); // 'incomplete': the customer tried to send before every question was answered
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const { refresh: reloadQuestionnaire } = read;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const questionnaire = read.hasLoaded ? read.data : null;
  const questions = useMemo(() => questionnaire?.questions ?? NO_QUESTIONS, [questionnaire]);

  const questionnaireStatus = read.error && !read.hasLoaded ? 'error' : !read.hasLoaded ? 'loading' : 'ready';
  const safeIndex = Math.min(index, Math.max(questions.length - 1, 0));

  const choose = useCallback((questionId, code) => {
    setAnswers((current) => ({ ...current, [questionId]: code }));
    setAttention(null);
  }, []);
  const goTo = useCallback((next) => setIndex(Math.max(0, Math.min(next, Math.max(questions.length - 1, 0)))), [questions.length]);

  const settle = useCallback((generation, next, { recorded = false, reload = false } = {}) => {
    if (generationNow() !== generation) return;
    if (recorded || reload) refresh();
    if (mounted.current) {
      setNotice(next);
      setStatus(next?.tone === 'uncertain' ? 'uncertain' : 'idle');
    }
  }, [refresh]);

  const submit = useCallback(async () => {
    if (busyRef.current || questionnaire === null) return; // a second press while one is on the wire is ignored; after an unclear outcome the customer may send again on purpose (the same answers are answered 200 by the server)
    const missing = firstUnanswered(questions, answers);
    if (missing !== -1) {
      setIndex(missing);
      setAttention('incomplete');
      return;
    }
    busyRef.current = true;
    const generation = generationNow();
    const version = questionnaire.questionnaireVersion;
    const sent = keepValidAnswers(questions, answers);
    setStatus('submitting');
    setNotice(null);
    setAttention(null);
    try {
      const result = await getOnboardingWriteApi().submitRiskAssessment({ questionnaireVersion: version, answers: sent, generation });
      if (result.outcome === 'recorded') settle(generation, NOTICES.recorded, { recorded: true });
      else if (result.outcome === 'recorded-after-uncertain') settle(generation, NOTICES.recordedAfterUncertain, { recorded: true });
      else if (result.outcome === 'recorded-unverified') settle(generation, NOTICES.unverified, { reload: true });
      else settle(generation, NOTICES.mismatch, { reload: true });
    } catch (error) {
      if (error?.code === ERROR_CODES.REQUEST_ABORTED) {
        if (generationNow() === generation && mounted.current) setStatus('idle');
      } else if (error?.outcomeUncertain === true) settle(generation, NOTICES.uncertain);
      else {
        settle(generation, { tone: 'error', recheck: false, text: describeRiskError(error) });
        if (error?.status === 409 || error?.status === 400) await reloadQuestionnaire(); // the answers that still fit stay (keepValidAnswers); the rest must be chosen again
      }
    } finally {
      busyRef.current = false;
    }
  }, [questionnaire, questions, answers, settle, reloadQuestionnaire]);

  /** "Periksa lagi": a READ of GET /risk-assessments. It sends no answer. */
  const recheck = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const generation = generationNow();
    try {
      const { assessments } = await getOnboardingWriteApi().checkRiskAssessment({ generation });
      const current = assessments[0]?.status === 'CURRENT' ? assessments[0] : null;
      const sameVersion = current !== null && current.questionnaireVersion === questionnaire?.questionnaireVersion;
      const sameAnswers = sameVersion && Object.keys(current.answers).length === Object.keys(answers).length && Object.entries(current.answers).every(([key, value]) => answers[key] === value);
      if (sameAnswers) settle(generation, NOTICES.recorded, { recorded: true });
      else settle(generation, NOTICES.stillNone, { reload: true });
    } catch (error) {
      if (error?.code !== ERROR_CODES.REQUEST_ABORTED) settle(generation, NOTICES.stillNone);
    } finally {
      busyRef.current = false;
    }
  }, [questionnaire, answers, settle]);

  return useMemo(() => ({
    questionnaire,
    questionnaireStatus,
    questionnaireError: read.error && !read.hasLoaded ? read.error : null,
    questionnaireErrorMessage: read.error && !read.hasLoaded ? describeSectionError(read.error) : null,
    reloadQuestionnaire,
    questions,
    answers: keepValidAnswers(questions, answers),
    index: safeIndex,
    status,
    notice,
    attention,
    choose,
    goTo,
    submit,
    recheck,
    dismissNotice: () => setNotice(null),
  }), [questionnaire, questionnaireStatus, read.error, read.hasLoaded, reloadQuestionnaire, questions, answers, safeIndex, status, notice, attention, choose, goTo, submit, recheck]);
}
