import { ComingSoon } from '../../components/index.js';
import { ResearchList } from './ResearchList.jsx';
import { ResearchPanel } from './ResearchPanel.jsx';

const TIPS = [
  ['Cek tanggal dan versi', 'Riset bisa diperbarui. Yang tampil di daftar selalu versi terbit terakhir.'],
  ['Buka lampirannya', 'Isi riset dibaca lewat lampiran PDF. Lampiran yang tampil sudah lolos pemeriksaan file.'],
  ['Buat order dari halaman saham', 'Riset bukan perintah beli atau jual. Tautan saham membuka halaman sahamnya, bukan form order.'],
];

/**
 * The customer "Riset" page (FigCraft s25; Batch 20b): the title and one line, the list on the left, and on the right "Sebelum memakai riset" and the announced AI assistant ("Segera hadir", information only). The design draws a featured card with a
 * SUMMARY of the newest document; the contract has no summary, so every document is a card of metadata (see ResearchCard) and nothing is invented. It fetches nothing.
 *
 * @param {{ view: { list: object, filters: object }, onApplyFilters: Function, onResetFilters: Function, onPageChange: (page: number) => void }} props
 */
export function ResearchPage({ view, onApplyFilters, onResetFilters, onPageChange }) {
  return (
    <div className="flex flex-col gap-8">
      <header className="mt-2 rounded-card bg-primary-soft px-6 py-8 sm:px-10">
        <h1 className="text-page font-bold text-ink">Riset</h1>
        <p className="mt-1 text-body text-ink-2">Analisis dan materi belajar yang sudah diterbitkan tim riset BIONS.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <ResearchList list={view.list} filters={view.filters} onApplyFilters={onApplyFilters} onResetFilters={onResetFilters} onPageChange={onPageChange} />
        <div className="flex flex-col gap-6">
          <ComingSoon title="Asisten riset AI" description="Nanti Anda bisa bertanya tentang riset yang sudah terbit. Setiap jawaban akan menyebut sumbernya." />
          <ResearchPanel labelledBy="sebelum-memakai-title">
            <h2 id="sebelum-memakai-title" className="text-section font-bold text-ink">Sebelum memakai riset</h2>
            <dl className="mt-4 flex flex-col gap-4">
              {TIPS.map(([title, text]) => (
                <div key={title}>
                  <dt className="text-body text-ink">{title}</dt>
                  <dd className="mt-1 text-label text-ink-2">{text}</dd>
                </div>
              ))}
            </dl>
          </ResearchPanel>
        </div>
      </div>
    </div>
  );
}
