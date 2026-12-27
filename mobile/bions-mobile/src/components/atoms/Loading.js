import Animated, { FadeOut } from 'react-native-reanimated';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { texts } from '../../i18n/texts';
import { useLanguage } from '../../theme';
import { TIME } from '../../theme/motion';

/**
 * Wadah kerangka pemuat. Saat isinya datang, seluruh wadah memudar di atas isi itu, bukan hilang mendadak.
 *
 * @param {object} props Props View: style, accessibilityLabel, children.
 * @returns {JSX.Element}
 */
export default function Loading(props) {
  useLanguage();
  const isReduced = useReduceMotion();
  return (
    <Animated.View
      accessible
      accessibilityLabel={texts.loadingShort}
      accessibilityState={{ busy: true }}
      pointerEvents="none"
      {...props}
      exiting={isReduced ? undefined : FadeOut.duration(TIME.enter)}
    />
  );
}
