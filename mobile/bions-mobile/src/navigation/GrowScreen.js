import { useState } from 'react';
import { StyleSheet } from 'react-native';
import Appear from '../components/atoms/Appear';
import { pressPoint } from '../utils/pressPoint';

/**
 * Layar yang membesar dari titik yang ditekan (baris saham, kartu, tombol asisten). Dibuka tanpa sentuhan: dari tengah.
 *
 * @param {{ children: import('react').ReactNode }} props
 * @returns {JSX.Element}
 */
export default function GrowScreen({ children }) {
  const [transformOrigin] = useState(pressPoint);
  return (
    <Appear way="grow" style={[styles.screen, { transformOrigin }]}>
      {children}
    </Appear>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
