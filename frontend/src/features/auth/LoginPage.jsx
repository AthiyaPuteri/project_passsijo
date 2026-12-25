import { useEffect, useRef, useState } from 'react';
import { Button, FormField, TextInput } from '../../components/index.js';
import { describeAuthError } from '../../services/authErrors.js';
import { formatTime } from '../../utils/dates.js';

const BASE = import.meta.env.BASE_URL;
const FIELD_MAX = 200; // the same limit as services/authApi.js

const HERO_ALT =
  'Latihan investasi saham dengan uang virtual. Coba beli dan jual saham simulasi dengan aturan yang mirip bursa, '
  + 'tanpa risiko kehilangan uang sungguhan. Berlatih order: order limit, lot 100 lembar, dan settle T+2 seperti di bursa. '
  + 'Belajar dari riset: tulisan tim riset BIONS tentang cara kerja pasar. '
  + 'Diskusi bersama: komunitas dimoderasi untuk berbagi pengalaman latihan.';

const NOTICE_STYLES = {
  error: 'bg-loss-soft text-loss font-bold',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-primary-soft text-primary-ink',
};
// Staff Console look (UX-1B.2, FigCraft "Pita error"): the error ribbon is orange with the staff danger colour (6.17:1 on white, see tokens.test.js).
const STAFF_NOTICE_STYLES = { ...NOTICE_STYLES, error: 'bg-orange-soft text-danger font-bold' };

function Notice({ tone, children, staff = false }) {
  return (
    <p role={tone === 'info' ? 'status' : 'alert'} className={`px-4 py-3 text-body ${staff ? 'rounded-[16px]' : 'rounded-md'} ${(staff ? STAFF_NOTICE_STYLES : NOTICE_STYLES)[tone]}`}>
      {children}
    </p>
  );
}

/** Decorative shield with a check for the Staff card (FigCraft "Ikon shieldcheck"). */
function StaffShieldIcon() {
  return (
    <svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 5 6v5.5c0 4.2 2.8 7.4 7 9.5 4.2-2.1 7-5.3 7-9.5V6l-7-3Z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </svg>
  );
}

/** What the user sees for a failed sign-in attempt. The server's own text is never shown (authErrors.js). */
function presentFailure(error, now) {
  const info = describeAuthError(error);
  if (info.kind === 'aborted' || info.message === null) return null;
  const rateLimited = info.kind === 'tooManyRequests';
  const seconds = Number.isInteger(info.retryAfterSeconds) && info.retryAfterSeconds > 0 ? info.retryAfterSeconds : null;
  const retryAt = rateLimited && seconds !== null ? now + seconds * 1000 : null;
  let message = info.message;
  if (rateLimited) {
    message = retryAt === null
      ? 'Terlalu banyak percobaan masuk. Tunggu sebentar, lalu coba lagi.'
      : `Terlalu banyak percobaan masuk. Anda bisa mencoba lagi pukul ${formatTime(new Date(retryAt).toISOString()).replace(' WIB', '')} WIB.`;
  }
  return {
    tone: rateLimited ? 'warning' : 'error',
    message,
    // The prototype marks the password box when the credentials are refused.
    passwordInvalid: info.kind === 'invalidCredentials',
    retryAt,
    requestId: info.requestId,
  };
}

/**
 * Sign-in screen (prototype "Masuk"; Batch 8e-1: the screen and its local form behaviour).
 *
 * It does not sign anybody in by itself. The page asks its parent to do the work through `onSubmit`; Batch 8e-2 will pass the
 * handler that calls the authentication service and updates the store. Without `onSubmit` (the state of the app in 8e-1) a valid
 * form shows a neutral notice, creates no session and sends no request.
 *
 * @param {object} props
 * @param {{ tone: 'info' | 'warning', title: string, detail?: string } | null} [props.notice] what happened before this screen (prototype s33: "Anda sudah keluar"); application copy only
 * @param {string} [props.initialUsername] a user name to start with (Batch 18b: the one just registered; never a password)
 * @param {(credentials: { username: string, password: string, signal: AbortSignal }) => Promise<unknown>} [props.onSubmit]
 *   rejects with the AppError of the failed attempt; resolves when the parent took over (for example by navigating away)
 * @param {'default' | 'staff'} [props.context] presentation only (UX-1B.2): 'staff' when the route says the visitor is on the way to the Staff
 *   Console (app/staffAuthContext.js). It changes the look and the words around the form, never what is sent, shown as an error, or allowed.
 */
export function LoginPage({ onSubmit, notice = null, initialUsername = '', context = 'default' }) {
  const staff = context === 'staff';
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [unconnected, setUnconnected] = useState(false);
  const [pending, setPending] = useState(false);
  const usernameRef = useRef(null);
  const passwordRef = useRef(null);
  const inFlight = useRef(false);
  const controller = useRef(null);

  useEffect(() => () => controller.current?.abort(), []);

  // Set when the attempt is refused with a wait time. The clock is read only inside event handlers (a render stays pure).
  const rateLimited = failure?.retryAt != null;

  function edit(setter, field) {
    return (event) => {
      setter(event.target.value);
      if (fieldErrors[field]) setFieldErrors((current) => ({ ...current, [field]: undefined }));
      // An edit lifts a finished wait; an unfinished wait stays until its time is over (no timers: the next edit re-checks).
      if (failure && (failure.retryAt === null || Date.now() >= failure.retryAt)) setFailure(null);
      if (unconnected) setUnconnected(false);
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current || rateLimited) return;

    const errors = {};
    if (username.trim() === '') errors.username = 'Nama pengguna wajib diisi.';
    if (password === '') errors.password = 'Sandi wajib diisi.';
    setFieldErrors(errors);
    if (errors.username || errors.password) {
      setFailure(null);
      setUnconnected(false);
      (errors.username ? usernameRef : passwordRef).current?.focus();
      return;
    }

    setFailure(null);
    if (typeof onSubmit !== 'function') {
      setPassword('');
      setUnconnected(true);
      return;
    }

    inFlight.current = true;
    setPending(true);
    controller.current = new AbortController();
    const { signal } = controller.current;
    try {
      await onSubmit({ username, password, signal });
    } catch (error) {
      if (!signal.aborted) {
        const shown = presentFailure(error, Date.now());
        setFailure(shown);
        if (shown?.passwordInvalid) passwordRef.current?.focus();
      }
    } finally {
      inFlight.current = false;
      if (!signal.aborted) setPending(false);
    }
  }

  const idleStatus = staff
    ? 'Staf selalu diminta kode dari email setiap kali masuk, juga di perangkat yang sama.'
    : 'Jika Anda masuk dari perangkat baru, kami akan meminta kode dari email.';
  const status = pending
    ? 'Sedang memeriksa nama pengguna dan sandi Anda. Tunggu sebentar.'
    : rateLimited
      ? 'Sambil menunggu, pastikan sandi yang Anda ketik sudah benar.'
      : idleStatus;

  return (
    <div className={staff ? 'mx-auto w-full max-w-[520px]' : 'grid grid-cols-[minmax(0,1fr)] items-stretch gap-8 lg:grid-cols-[minmax(0,736fr)_minmax(0,478fr)] lg:gap-16'}>
      {staff ? null : (
        <div className="hidden lg:block lg:min-h-0">
          <img src={`${BASE}assets/illustrations/masuk-panel.webp`} width={1200} height={1161} alt={HERO_ALT} loading="lazy" className="block h-full w-full rounded-[40px] object-cover" />
        </div>
      )}

      <section
        aria-labelledby="judul-masuk"
        className={staff
          ? 'mo-enter mx-auto w-full rounded-[24px] border border-line bg-panel p-6 sm:p-10'
          : 'mo-enter mx-auto w-full max-w-[478px] rounded-[40px] border border-line bg-panel p-6 sm:p-10 lg:mx-0 lg:flex lg:flex-col lg:justify-center'}
      >
        {staff ? (
          <span className="flex size-12 items-center justify-center rounded-pill bg-primary-soft text-primary-ink"><StaffShieldIcon /></span>
        ) : (
          <span className="flex size-[52px] items-center justify-center rounded-md bg-pillar-invest">
            <img src={`${BASE}assets/illustrations/candlestick-kecil.webp`} width={160} height={114} alt="" className="h-auto w-8" />
          </span>
        )}
        <h1 id="judul-masuk" className="mt-6 text-section text-ink">{staff ? 'Masuk konsol staf' : 'Masuk'}</h1>
        <p className="mt-1 text-body text-ink-2">{staff ? 'Pakai nama pengguna yang terdaftar sebagai staf BIONS.' : 'Pakai nama pengguna yang terdaftar di BIONS.'}</p>

        <form noValidate onSubmit={handleSubmit} aria-busy={pending ? 'true' : undefined} className="mt-4 flex flex-col gap-5">
          {notice ? (
            <div role="status" className={`px-4 py-3 text-body ${staff ? 'rounded-[16px]' : 'rounded-md'} ${NOTICE_STYLES[notice.tone] ?? NOTICE_STYLES.info}`}>
              <p>{notice.title}</p>
              {notice.detail ? <p>{notice.detail}</p> : null}
            </div>
          ) : null}
          {failure ? <Notice tone={failure.tone} staff={staff}>{failure.message}</Notice> : null}
          {unconnected ? <Notice tone="info" staff={staff}>Layanan masuk sedang disiapkan, jadi belum dapat memproses permintaan ini.</Notice> : null}

          <FormField label="Nama pengguna" required error={fieldErrors.username}>
            {(control) => (
              <TextInput
                {...control}
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={FIELD_MAX}
                value={username}
                onChange={edit(setUsername, 'username')}
                ref={usernameRef}
              />
            )}
          </FormField>

          <FormField label="Sandi" required error={fieldErrors.password}>
            {(control) => (
              <TextInput
                {...control}
                invalid={control.invalid || Boolean(failure?.passwordInvalid)}
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                maxLength={FIELD_MAX}
                value={password}
                onChange={edit(setPassword, 'password')}
                ref={passwordRef}
                endAdornment={(
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    onClick={() => setShowPassword((value) => !value)}
                    className="focus-ring min-h-11 rounded-sm px-1 text-body text-primary-ink"
                  >
                    {showPassword ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                )}
              />
            )}
          </FormField>

          <Button type="submit" variant={staff ? 'staff' : 'primary'} fullWidth loading={pending} loadingLabel="Memeriksa…" disabled={rateLimited}>
            Masuk
          </Button>
          <p aria-live="polite" className="-mt-2 text-label text-ink-2">{status}</p>
        </form>

        <div className="mt-6 border-t border-line pt-6">
          <h2 className="text-sub text-ink">Lupa sandi?</h2>
          <p className="mt-2 text-body text-ink-2">
            {staff ? 'Pemulihan mandiri belum tersedia. Hubungi admin keamanan tim Anda.' : 'Pemulihan akun mandiri belum tersedia. Hubungi Bantuan agar tim kami bisa membantu.'}
          </p>
        </div>
      </section>
    </div>
  );
}
