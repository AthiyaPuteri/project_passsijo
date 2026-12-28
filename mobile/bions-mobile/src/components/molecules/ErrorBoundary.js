import { Component } from 'react';
import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { cardMargin, useTheme } from '../../theme';
import InlineError from './InlineError';

/** Sengaja tanpa Screen: bagian di dalamnya mungkin yang gagal digambar. */
function BrokenScreen({ onRetry }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <InlineError title={texts.screenBrokenTitle} body={texts.screenBrokenBody} onRetry={onRetry} />
    </View>
  );
}

/**
 * Layar yang gagal digambar: pesan dan "Coba lagi", bukan app yang kosong atau tertutup. "Coba lagi" menggambar isinya dari
 * awal, jadi app kembali ke layar pertama. React hanya menyediakan ini lewat class.
 */
export default class ErrorBoundary extends Component {
  state = { isBroken: false };

  static getDerivedStateFromError() {
    return { isBroken: true };
  }

  render() {
    if (this.state.isBroken) return <BrokenScreen onRetry={() => this.setState({ isBroken: false })} />;
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: cardMargin,
  },
});
