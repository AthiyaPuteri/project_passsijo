import { ComingSoon } from '../../components/index.js';
import { PlaceholderPage } from './PlaceholderPage.jsx';

/** /app/research: the page is a placeholder, and the AI research assistant is announced as "Segera hadir" (no action). */
export function ResearchPlaceholderPage() {
  return (
    <PlaceholderPage title="Riset">
      <ComingSoon title="Asisten riset AI" description="Nanti Anda bisa bertanya tentang riset yang sudah terbit, lengkap dengan sumbernya." />
    </PlaceholderPage>
  );
}
