import { StyleSheet, View } from 'react-native';
import { space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Appear from '../atoms/Appear';
import Button from '../atoms/Button';
import Icon from '../atoms/Icon';

/**
 * Keadaan kosong (frame S10): ikon 32, judul, penjelasan, aksi opsional.
 *
 * @param {object} props
 * @param {string} props.icon
 * @param {string} props.title
 * @param {string} props.body
 * @param {string} [props.actionLabel]
 * @param {() => void} [props.onAction]
 * @returns {JSX.Element}
 */
export default function EmptyState({ icon, title, body, actionLabel, onAction }) {
  const { colors } = useTheme();
  return (
    <Appear style={styles.box}>
      <Icon name={icon} size={32} color={colors.ink3} />
      <AppText variant="headerTitle" align="center">
        {title}
      </AppText>
      <AppText variant="small" color={colors.ink2} align="center">
        {body}
      </AppText>
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <Button title={actionLabel} variant="secondary" onPress={onAction} />
        </View>
      ) : null}
    </Appear>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    gap: space.s12,
    paddingVertical: space.s32,
    paddingHorizontal: space.s20,
  },
  action: {
    alignSelf: 'stretch',
  },
});
