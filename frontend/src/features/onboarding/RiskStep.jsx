import { useEffect, useId, useRef, useState } from 'react';
import { Button, ErrorState, InlineNotice, LoadingState } from '../../components/index.js';
import { useBackStep, useLeaveGuard } from '../../hooks/leaveGuard.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { ONBOARDING_MESSAGES } from './messages.js';
import { RiskQuestion } from './RiskQuestion.jsx';
import { answeredCount, describeProgress } from './riskModel.js';

/**
 * Step 2 of the onboarding: the risk profile (organism; prototype s11). The questions, their order and their options come from the SERVER (GET /risk-questionnaire); nothing is hardcoded and nothing is scored here: the server classifies the answers.
 * One question at a time with "Pertanyaan n dari N" and a progress bar; "Kembali" (also the browser's back button) and "Lanjut" move through the questions and the answers stay while the step is mounted (in memory only: nothing is stored). "Lanjut" needs an answer to the question on screen;
 * the last question has "Kirim jawaban", the only moment anything is sent, and it needs every question answered. When the question changes, focus moves to its heading. The step says plainly that the answers are sent at the end.
 *
 * @param {object} props
 * @param {'loading' | 'error' | 'ready'} props.questionnaireStatus
 * @param {string | null} [props.errorMessage] @param {() => void} props.onReload
 * @param {{ questionnaireVersion: string, disclaimer: string | null } | null} props.questionnaire
 * @param {Array<{ id: string, text: string, options: Array<{ code: string, text: string }> }>} props.questions
 * @param {Record<string, string>} props.answers @param {number} props.index
 * @param {'idle' | 'submitting' | 'uncertain'} props.status
 * @param {{ tone: string, recheck: boolean, text: string } | null} props.notice @param {'incomplete' | null} props.attention
 * @param {boolean} props.expired the customer's last result passed its validity
 * @param {(questionId: string, code: string) => void} props.onChoose @param {(index: number) => void} props.onGoTo
 * @param {() => void} props.onSubmit @param {() => void} props.onRecheck @param {() => void} props.onDismissNotice
 */
export function RiskStep({ questionnaireStatus, errorMessage = null, onReload, questionnaire, questions, answers, index, status, notice, attention, expired, onChoose, onGoTo, onSubmit, onRecheck, onDismissNotice }) {
  const headingRef = useRef(null);
  const hintId = useId();
  const sectionId = useId();
  const firstRender = useRef(true);
  const [shown, setShown] = useState({ index, way: undefined }); // the next question comes from the right, the one before it from the left
  if (shown.index !== index) setShown({ index, way: index > shown.index ? 'mo-next' : 'mo-prev' });
  const t = useT(ONBOARDING_MESSAGES);
  const language = useLanguage();
  useBackStep(status === 'submitting' ? () => {} : index > 0 ? () => onGoTo(index - 1) : null);
  useLeaveGuard(status === 'submitting' ? 'sending' : Object.keys(answers).length > 0 ? 'reload' : null);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  if (questionnaireStatus === 'loading') return <LoadingState label={t('risk.loading')} shape="text" rows={4} />;
  if (questionnaireStatus === 'error' || questionnaire === null || questions.length === 0) {
    return (
      <ErrorState
        title={t('risk.loadError')}
        message={questionnaireStatus === 'error' ? errorMessage ?? t('page.errorFallback') : t('risk.noQuestions')}
        onRetry={onReload}
      />
    );
  }

  const question = questions[index];
  const progress = describeProgress(index, questions.length, language);
  const last = index === questions.length - 1;
  const chosen = answers[question.id];
  const answered = answeredCount(questions, answers);
  const allAnswered = answered === questions.length;
  const sending = status === 'submitting';
  const nextDisabled = chosen === undefined;

  return (
    <section aria-labelledby={sectionId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
      <h2 id={sectionId} className="sr-only">{t('risk.title')}</h2>
      <p className="text-body text-ink-2">{progress.label}</p>
      <div role="progressbar" aria-label={t('risk.progressLabel')} aria-valuemin={1} aria-valuemax={questions.length} aria-valuenow={index + 1} aria-valuetext={progress.label} className="mt-2 h-2 w-full overflow-hidden rounded-pill bg-line">
        <div className="mo-fill h-full rounded-pill bg-primary" style={{ transform: `translateX(${progress.percent - 100}%)` }} />
      </div>

      {expired ? <InlineNotice className="mt-4" tone="info">{t('risk.expired')}</InlineNotice> : null}
      {notice ? (
        <InlineNotice className="mt-4" tone={notice.tone} action={notice.recheck ? { label: t('recheck'), onClick: onRecheck, disabled: sending } : undefined} onDismiss={notice.recheck ? undefined : onDismissNotice}>
          {notice.text}
        </InlineNotice>
      ) : null}

      <div className="mt-6">
        <div key={question.id} className={shown.way}><RiskQuestion question={question} value={chosen} onChange={(code) => onChoose(question.id, code)} describedBy={hintId} headingRef={headingRef} /></div>
      </div>

      <p id={hintId} className="mt-4 text-label text-ink-2">
        {questionnaire.disclaimer ? `${questionnaire.disclaimer} ` : ''}{t('risk.onScreen')}
      </p>
      {attention === 'incomplete' ? <p role="alert" className="mt-2 text-label text-loss">{t('risk.incomplete')}</p> : null}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" disabled={index === 0 || sending} onClick={() => onGoTo(index - 1)}>{t('risk.back')}</Button>
        {last ? (
          <Button loading={sending} loadingLabel={t('sending')} disabled={!allAnswered} aria-describedby={allAnswered ? undefined : hintId} onClick={onSubmit}>{t('risk.send')}</Button>
        ) : (
          <Button disabled={nextDisabled || sending} aria-describedby={nextDisabled ? hintId : undefined} onClick={() => onGoTo(index + 1)}>{t('risk.next')}</Button>
        )}
      </div>
      {nextDisabled && !last ? <p className="mt-2 text-right text-label text-ink-2">{t('risk.pickOne')}</p> : null}
      {last && !allAnswered ? <p className="mt-2 text-right text-label text-ink-2">{t('risk.answerAll', { answered, total: questions.length })}</p> : null}
    </section>
  );
}
