import { StyleSheet, View } from 'react-native';
import { space, useTheme } from '../../theme';
import AppText from '../atoms/AppText';
import Loading from '../atoms/Loading';
import Skeleton from '../atoms/Skeleton';
import InlineError from './InlineError';
import StaleNotice from './StaleNotice';

/**
 * Isi kartu bagian untuk satu permintaan data: memuat → galat → kosong → isi (+ pemberitahuan bila data lama).
 *
 * @template T
 * @param {object} props
 * @param {{ data: T[]|null, error: any, updatedAt: number|null, refetch: () => void }} props.query
 * @param {string} props.errorTitle
 * @param {string} props.emptyText
 * @param {(rows: T[]) => import('react').ReactNode} props.children
 * @returns {JSX.Element}
 */
export default function SectionBody({ query, errorTitle, emptyText, children }) {
  const { colors } = useTheme();
  const { data, error, refetch, updatedAt } = query;
  if (!data && error) {
    return (
      <View style={styles.error}>
        <InlineError title={errorTitle} error={error} onRetry={refetch} />
      </View>
    );
  }
  if (!data) {
    return (
      <Loading style={styles.box}>
        <Skeleton width="60%" height={18} />
        <Skeleton width="85%" height={16} />
      </Loading>
    );
  }
  if (data.length === 0) {
    return (
      <View style={styles.box}>
        <AppText color={colors.ink2}>{emptyText}</AppText>
      </View>
    );
  }
  return (
    <>
      {children(data)}
      {error ? (
        <View style={styles.error}>
          <StaleNotice updatedAt={updatedAt} error={error} onRetry={refetch} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.s12,
    paddingVertical: space.s8,
    paddingHorizontal: space.s20,
  },
  error: {
    paddingTop: space.s8,
    paddingHorizontal: space.s12,
  },
});
