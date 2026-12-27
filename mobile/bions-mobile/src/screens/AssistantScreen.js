import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import Button from '../components/atoms/Button';
import Input from '../components/atoms/Input';
import AppHeader from '../components/molecules/AppHeader';
import AssistantTurn from '../components/molecules/AssistantTurn';
import Screen from '../components/molecules/Screen';
import { isFirebaseBackend } from '../firebase/config';
import { texts } from '../i18n/texts';
import { QUESTION_MAX_CHARS, QUESTION_MIN_CHARS } from '../services/educationService';
import { useAssistantStore } from '../store/useAssistantStore';
import { cardMargin, inputHeight, minTouchSize, radius, screenMargin, space, useTheme } from '../theme';

/**
 * Asisten belajar AI: pertanyaan contoh, percakapan, dan kolom pertanyaan yang tetap di bawah. Pertanyaan yang gagal
 * kembali ke kolomnya.
 *
 * @returns {JSX.Element}
 */
export default function AssistantScreen({ navigation }) {
  const { colors, styles } = useTheme(makeStyles);
  const turns = useAssistantStore((s) => s.turns);
  const isAsking = useAssistantStore((s) => s.isAsking);
  const ask = useAssistantStore((s) => s.ask);
  const [text, setText] = useState('');
  const [isTooShort, setTooShort] = useState(false);
  const log = useRef(null);

  async function submit(value) {
    if (isAsking) return;
    const question = value.trim();
    setTooShort(question.length < QUESTION_MIN_CHARS);
    if (question.length < QUESTION_MIN_CHARS) return;
    setText('');
    if (!(await ask(question))) setText((typed) => typed || question);
  }

  const footer = (
    <View style={styles.footer}>
      <View style={styles.form}>
        <View style={styles.input}>
          <Input
            label={texts.assistantQuestion}
            value={text}
            onChangeText={(next) => setText(next.slice(0, QUESTION_MAX_CHARS))}
            onSubmitEditing={() => submit(text)}
          />
        </View>
        <View style={styles.send}>
          <Button flex title={texts.assistantAsk} onPress={() => submit(text)} disabled={isAsking} />
        </View>
      </View>
      {isTooShort ? (
        <View accessibilityRole="alert">
          <AppText variant="caption" color={colors.loss}>
            {texts.assistantTooShort}
          </AppText>
        </View>
      ) : null}
      <AppText variant="caption" color={colors.ink2}>
        {(isFirebaseBackend ? texts.firebase : texts).assistantPrivacy}
      </AppText>
    </View>
  );

  return (
    <Screen
      header={<AppHeader title={texts.assistantTitle} onBack={() => navigation.goBack()} />}
      scroll={false}
      footer={footer}
    >
      <ScrollView ref={log} contentContainerStyle={styles.log} keyboardShouldPersistTaps="handled">
        <View style={styles.samples}>
          <AppText>{texts.assistantLead}</AppText>
          <View accessibilityRole="header">
            <AppText variant="label">{texts.assistantSamplesTitle}</AppText>
          </View>
          {texts.assistantSamples.map((sample) => (
            <Pressable
              key={sample}
              onPress={() => submit(sample)}
              disabled={isAsking}
              accessibilityRole="button"
              accessibilityState={{ disabled: isAsking }}
              style={({ pressed }) => [styles.sample, (pressed || isAsking) && styles.dim]}
            >
              <AppText variant="small">{sample}</AppText>
            </Pressable>
          ))}
        </View>
        {turns.map((turn, index) => (
          <View
            key={index}
            // Pertanyaan terbaru di atas, supaya jawaban panjang dibaca dari awal.
            onLayout={({ nativeEvent }) => {
              if (index === turns.length - 1) log.current?.scrollTo({ y: nativeEvent.layout.y - space.s16 });
            }}
          >
            <AssistantTurn turn={turn} />
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    log: {
      gap: space.s20,
      paddingVertical: space.s20,
      paddingHorizontal: cardMargin,
    },
    samples: {
      gap: space.s8,
      paddingHorizontal: screenMargin - cardMargin,
    },
    sample: {
      alignSelf: 'flex-start',
      minHeight: minTouchSize,
      justifyContent: 'center',
      paddingVertical: space.s8,
      paddingHorizontal: space.s16,
      borderWidth: 1,
      borderColor: colors.ink3,
      borderRadius: radius.card,
    },
    dim: {
      opacity: 0.6,
    },
    footer: {
      gap: space.s8,
      paddingVertical: space.s12,
      paddingHorizontal: cardMargin,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      backgroundColor: colors.panel,
    },
    form: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: space.s8,
    },
    input: {
      flex: 1,
    },
    send: {
      minHeight: inputHeight,
    },
  });
