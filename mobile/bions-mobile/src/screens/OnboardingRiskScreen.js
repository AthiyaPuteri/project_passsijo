import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Appear from '../components/atoms/Appear';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Skeleton from '../components/atoms/Skeleton';
import BottomActionBar from '../components/molecules/BottomActionBar';
import InlineError from '../components/molecules/InlineError';
import Notice from '../components/molecules/Notice';
import RadioRow from '../components/molecules/RadioRow';
import Screen from '../components/molecules/Screen';
import StepProgress from '../components/molecules/StepProgress';
import { useRequest } from '../hooks/useRequest';
import { useWay } from '../hooks/useWay';
import { texts } from '../i18n/texts';
import {
  getQuestionnaire,
  newApplicationKey,
  submitApplication,
  submitRiskAssessment,
} from '../services/onboardingService';
import { space, useTheme } from '../theme';
import { errorMessage } from '../utils/errors';

/**
 * Langkah 2 dari 3 (frame A4): satu pertanyaan per layar, pilihan berupa kartu radio. Jawaban terakhir
 * mengirim profil risiko (dinilai server), lalu mengajukan akun simulasi dengan satu Idempotency-Key
 * untuk niat ini (dipakai lagi bila pengguna menekan ulang setelah gagal).
 *
 * @returns {JSX.Element}
 */
export default function OnboardingRiskScreen({ navigation }) {
  const { colors } = useTheme();
  const [tick, setTick] = useState(0);
  const query = useRequest((signal) => getQuestionnaire(signal), 'risk-questionnaire', { reloadKey: tick });
  const [index, setIndex] = useState(0);
  const way = useWay(index);
  const [answers, setAnswers] = useState({});
  const [failure, setFailure] = useState(null);
  const [isSending, setSending] = useState(false);
  const applicationKey = useRef(newApplicationKey());
  const lock = useRef(false);
  const indexRef = useRef(0);
  indexRef.current = index;

  // native-stack tidak bisa membatalkan gestur iOS, jadi gesturnya hanya hidup saat kembali memang keluar dari langkah ini.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: index === 0 && !isSending });
  }, [navigation, index, isSending]);

  // Tombol kembali mundur satu pertanyaan dulu, baru keluar dari langkah ini.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (lock.current) {
          event.preventDefault();
          return;
        }
        if (indexRef.current > 0 && event.data.action.type === 'GO_BACK') {
          event.preventDefault();
          setIndex((value) => value - 1);
        }
      }),
    [navigation],
  );

  const questionnaire = query.data;
  const questions = questionnaire?.questions ?? [];
  const question = questions[index];
  const isLast = index === questions.length - 1;

  async function finish() {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    setFailure(null);
    let riskBand = null;
    try {
      const assessment = await submitRiskAssessment(questionnaire.questionnaireVersion, answers);
      riskBand = assessment.riskBand;
      const application = await submitApplication(applicationKey.current);
      lock.current = false;
      navigation.replace('OnboardingReady', {
        riskBand: application.riskAssessment?.riskBand ?? riskBand,
        startingCash: application.account?.startingCash ?? null,
        run: application.account?.activeRun ?? null,
      });
      return;
    } catch (error) {
      if (error.code === 'ACCOUNT_ALREADY_EXISTS') {
        lock.current = false;
        navigation.replace('OnboardingReady', { riskBand, startingCash: null, run: null });
        return;
      }
      if (error.code === 'QUESTIONNAIRE_OUTDATED') {
        setIndex(0);
        setAnswers({});
        setTick((value) => value + 1);
      }
      setFailure(error);
    }
    lock.current = false;
    setSending(false);
  }

  function next() {
    if (!question || !answers[question.id]) return;
    if (isLast) finish();
    else setIndex((value) => value + 1);
  }

  let body;
  if (!questionnaire && query.error) {
    body = <InlineError title={texts.riskErrorTitle} error={query.error} onRetry={query.refetch} />;
  } else if (!question) {
    body = <Skeleton width="80%" height={24} />;
  } else {
    body = (
      <Appear key={question.id} way={way} style={styles.question}>
        <AppText variant="small" color={colors.ink3}>
          {texts.questionOf(index + 1, questions.length)}
        </AppText>
        <AppText variant="heading" accessibilityRole="header">
          {question.text}
        </AppText>
        <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={question.text}>
          {question.options.map((option) => (
            <RadioRow
              key={option.code}
              variant="card"
              label={option.text}
              selected={answers[question.id] === option.code}
              onPress={() => setAnswers((previous) => ({ ...previous, [question.id]: option.code }))}
              disabled={isSending}
            />
          ))}
        </View>
        <AppText variant="caption" color={colors.ink3}>
          {questionnaire.disclaimer || texts.riskDisclaimer}
        </AppText>
      </Appear>
    );
  }

  return (
    <Screen
      title={texts.onboardingTitle}
      onBack={() => navigation.goBack()}
      card
      noBottomInset
      footer={
        <BottomActionBar reason={isSending ? texts.onboardingOpening : null}>
          <Button
            title={isLast ? texts.onboardingOpen : texts.next}
            onPress={next}
            disabled={!question || !answers[question.id]}
            loading={isSending}
            flex
          />
        </BottomActionBar>
      }
    >
      <StepProgress step={2} total={3} />
      <AppText variant="section">{texts.riskTitle}</AppText>
      {failure ? <Notice kind="error" title={texts.onboardingFailed} body={errorMessage(failure)} /> : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  question: {
    gap: space.s16,
  },
  options: {
    gap: space.s12,
  },
});
