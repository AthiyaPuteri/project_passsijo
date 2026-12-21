import { RegisterForm } from './RegisterForm.jsx';
import { REGISTER_COPY } from './registerModel.js';

const BENEFITS = Object.freeze([
  { title: 'Berlatih order', text: 'Order limit, lot 100 lembar, dan settle T+2, seperti di bursa.' },
  { title: 'Belajar dari riset', text: 'Tulisan dari tim riset BIONS yang menjelaskan cara kerja pasar.' },
  { title: 'Diskusi bersama', text: 'Komunitas yang dimoderasi untuk bertanya dan berbagi pengalaman latihan.' },
]);

/**
 * Registration screen (prototype s8 "Daftar"; Batch 18b): the headline and what BIONS offers on the left (large screens), the "Buat akun" card on
 * the right. It only lays the page out; the form does the work. Not from s8, on purpose: the display name and the terms checkbox (see RegisterForm).
 *
 * @param {object} props
 * @param {Parameters<typeof RegisterForm>[0]['onSubmit']} props.onSubmit
 * @param {Parameters<typeof RegisterForm>[0]['onRegistered']} props.onRegistered
 * @param {Parameters<typeof RegisterForm>[0]['onGoToLogin']} props.onGoToLogin
 */
export function RegisterPage({ onSubmit, onRegistered, onGoToLogin }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,736fr)_minmax(0,478fr)] lg:gap-16">
      <div className="hidden lg:block">
        <p className="text-display text-ink">Latihan investasi saham dengan uang virtual</p>
        <p className="mt-4 text-body text-ink-2">Coba beli dan jual saham simulasi dengan aturan yang mirip bursa, tanpa risiko kehilangan uang sungguhan.</p>
        <ul className="mt-8 flex flex-col gap-5">
          {BENEFITS.map((item) => (
            <li key={item.title}>
              <p className="text-sub text-ink">{item.title}</p>
              <p className="text-body text-ink-2">{item.text}</p>
            </li>
          ))}
        </ul>
      </div>

      <section aria-labelledby="judul-daftar" className="mo-enter mx-auto w-full max-w-[478px] rounded-[40px] border border-line bg-panel p-6 sm:p-10 lg:mx-0">
        <h1 id="judul-daftar" className="text-section text-ink">{REGISTER_COPY.title}</h1>
        <p className="mt-1 text-body text-ink-2">{REGISTER_COPY.intro}</p>
        <RegisterForm onSubmit={onSubmit} onRegistered={onRegistered} onGoToLogin={onGoToLogin} />
      </section>
    </div>
  );
}
