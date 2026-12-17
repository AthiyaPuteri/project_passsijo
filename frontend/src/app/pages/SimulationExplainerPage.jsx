import { ComingSoon } from '../../components/index.js';
import { PlaceholderPage } from './PlaceholderPage.jsx';

/**
 * /app/simulasi-dan-akun-asli: destination of "Apa bedanya dengan akun asli?" in the simulation strip (prototype
 * "Simulasi dan akun asli"). Only a placeholder now; the comparison table is written later. It must never suggest
 * that a real account can be used.
 */
export function SimulationExplainerPage() {
  return (
    <PlaceholderPage title="Simulasi dan akun asli" description="Apa yang sama dan apa yang berbeda di antara keduanya.">
      <ComingSoon title="Akun asli" description="Akun asli belum tersedia di BIONS Simulasi. Semua saldo, harga, dan order di sini memakai uang virtual." />
    </PlaceholderPage>
  );
}
