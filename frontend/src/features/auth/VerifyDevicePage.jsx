import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/index.js';
import { describeAuthError } from '../../services/authErrors.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { parseUtcInstant } from '../../utils/dates.js';

/** The contract (openapi CodeRequired / authApi.verifyCode): a code is exactly 6 digits. */
const CODE_LENGTH = 6;
const EMPTY = Object.freeze(Array.from({ length: CODE_LENGTH }, () => ''));

const NOTICE_STYLES = {
  error: 'bg-loss-soft text-loss font-bold',
  info: 'bg-primary-soft text-primary-ink',
};

// Staff Console look (UX-1B.2, FigCraft "Pita error"): an orange ribbon with the staff danger colour (6.17:1 on white, see tokens.test.js).
const STAFF_NOTICE_STYLES = { ...NOTICE_STYLES, error: 'bg-orange-soft text-danger font-bold' };

function Notice({ tone, children, staff = false }) {
  return (
    <p role={tone === 'info' ? 'status' : 'alert'} className={`px-4 py-3 text-body ${staff ? 'rounded-[16px]' : 'rounded-md'} ${(staff ? STAFF_NOTICE_STYLES : NOTICE_STYLES)[tone]}`}>
      {children}
    </p>
  );
}

const CARD = 'mx-auto w-full max-w-[478px] rounded-[40px] border border-line bg-panel p-4 min-[420px]:p-6 sm:p-10';
const STAFF_CARD = 'mx-auto w-full max-w-[520px] rounded-[24px] border border-line bg-panel p-4 min-[420px]:p-6 sm:p-10';
const LOGIN_LINK = 'mo-control mo-tint focus-ring inline-flex min-h-11 items-center justify-center rounded-pill bg-action px-5 text-body font-bold text-ink hover:bg-action-hover';
// The same shape as the Button "staff" variant (an anchor cannot be a <button>, so the classes are repeated here).
const STAFF_LOGIN_LINK = 'mo-control mo-tint focus-ring-offset inline-flex min-h-11 items-center justify-center rounded-pill bg-teal-deep px-5 text-body font-bold text-panel hover:bg-nav-active';

/** Decorative key for the Staff card (FigCraft "Ikon key"). */
function StaffKeyIcon() {
  return (
    <svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 8.2-8.2M16 7l3 3M14 9l2 2" />
    </svg>
  );
}

const StaffChip = () => <span className="flex size-12 items-center justify-center rounded-pill bg-warning-soft text-warning"><StaffKeyIcon /></span>;

/** The code screen can not continue (no challenge, ended, expired): the way out is the password step. Nothing is assumed signed in. */
function Unavailable({ message, LoginLink, loginTo, staff }) {
  return (
    <section aria-labelledby="judul-verifikasi" className={staff ? STAFF_CARD : CARD}>
      {staff ? <div className="mb-4"><StaffChip /></div> : null}
      <h1 id="judul-verifikasi" className="text-section text-ink">Verifikasi tidak dapat dilanjutkan</h1>
      <p role="status" className="mt-2 text-body text-ink-2">{message}</p>
      <LoginLink to={loginTo} className={`${staff ? STAFF_LOGIN_LINK : LOGIN_LINK} mt-6 w-full`}><span className="mo-face">{staff ? 'Masuk lagi' : 'Kembali ke halaman masuk'}</span></LoginLink>
    </section>
  );
}

/** Default link: a plain anchor. Only src/app may use the router (architecture rule), so the route passes its own <Link>. */
function PlainLink({ to, ...rest }) {
  return <a href={to} {...rest} />;
}

/** Whether the challenge's end has passed. Called only from the submit handler: a render never reads the clock. */
function hasEnded(expiresAt) {
  const end = parseUtcInstant(expiresAt);
  return end !== null && Date.now() >= end.getTime();
}

const digitsOf = (text) => String(text ?? '').replace(/\D/g, '');

const PURPOSE_TEXT = {
  NEW_DEVICE_SIGN_IN: 'Anda masuk dari perangkat baru.',
  STAFF_SIGN_IN: 'Akun staf memerlukan kode dari email setiap kali masuk.',
};

/**
 * Device verification screen (prototype "Masukkan kode dari email", s5-s7; Batch 8e-2: the screen and its local form behaviour).
 *
 * It verifies nobody by itself. The page asks its parent to do the work through `onSubmit`; Batch 8e-3 will pass the handler that
 * calls getAuthApi().verifyCode and updates the store. Without `onSubmit` (the state of the app in 8e-2) a complete code shows a
 * neutral notice, creates no session and sends no request. The page only READS the store (the challenge a sign-in left there); it
 * never writes to it.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../../utils/authContract.js').normalizeChallenge> | null} [props.challenge] the challenge to
 *   answer; default: the one in the auth store while its status is "verificationRequired"; none: the "can not continue" screen
 * @param {React.ElementType} [props.LoginLink] link component taking `to` (the route passes the router's <Link>; default: <a>)
 * @param {'default' | 'staff'} [props.context] presentation only (UX-1B.2), from the route (app/staffAuthContext.js). It changes the look and the words
 *   around the form; the code, the attempts, the errors and the way back (the password step) are the same.
 * @param {string} [props.loginTo] where "Masuk lagi" leads; the route keeps the safe `?next=` of a Staff visit so the look survives the way back
 * @param {(input: { challengeId: string, code: string, signal: AbortSignal }) => Promise<unknown>} [props.onSubmit]
 *   rejects with the AppError of the failed attempt; resolves when the parent took over (for example by navigating away)
 */
export function VerifyDevicePage({ challenge: challengeProp, onSubmit, LoginLink = PlainLink, context = 'default', loginTo = '/login' }) {
  const staff = context === 'staff';
  const fromStore = useAuthStore((state) => (state.status === 'verificationRequired' ? state.challenge : null));
  const challenge = challengeProp === undefined ? fromStore : challengeProp;
  const [digits, setDigits] = useState(EMPTY);
  const [fieldError, setFieldError] = useState('');
  const [failure, setFailure] = useState(null); // { message, attemptsLeft }
  const [attemptsLeft, setAttemptsLeft] = useState(challenge?.attemptsLeft ?? null);
  const [ended, setEnded] = useState(null); // text of the "can not continue" screen after a failure
  const [unconnected, setUnconnected] = useState(false);
  const [pending, setPending] = useState(false);
  const boxes = useRef([]);
  const inFlight = useRef(false);
  const controller = useRef(null);
  const groupId = useId();

  useEffect(() => () => controller.current?.abort(), []);

  const challengeId = challenge?.challengeId ?? null;
  // A challenge is a different one: start with an empty code and its own attempts.
  const [shownFor, setShownFor] = useState(challengeId);
  if (shownFor !== challengeId) {
    setShownFor(challengeId);
    setDigits(EMPTY);
    setAttemptsLeft(challenge?.attemptsLeft ?? null);
    setFailure(null);
    setEnded(null);
    setFieldError('');
  }

  if (challenge === null || challenge === undefined) {
    return <Unavailable staff={staff} loginTo={loginTo} LoginLink={LoginLink} message="Verifikasi tidak dapat dilanjutkan. Silakan masuk kembali untuk mendapatkan kode verifikasi baru." />;
  }
  if (ended) return <Unavailable staff={staff} loginTo={loginTo} LoginLink={LoginLink} message={ended} />;

  const code = digits.join('');
  const EXPIRED_TEXT = 'Kode sudah kedaluwarsa. Silakan masuk kembali untuk mendapatkan kode verifikasi baru.';

  function clearMessages() {
    if (fieldError) setFieldError('');
    if (failure) setFailure(null);
    if (unconnected) setUnconnected(false);
  }

  function focusBox(index) {
    const target = boxes.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))];
    target?.focus();
    target?.select();
  }

  /** Put `text` (digits only) in the boxes from `start`; returns the index to focus next. */
  function spread(text, start) {
    const typed = digitsOf(text).slice(0, CODE_LENGTH - start);
    if (typed === '') return start;
    setDigits((current) => {
      const next = [...current];
      for (let i = 0; i < typed.length; i += 1) next[start + i] = typed[i];
      return next;
    });
    return Math.min(start + typed.length, CODE_LENGTH - 1);
  }

  function handleChange(index, event) {
    clearMessages();
    const typed = digitsOf(event.target.value);
    if (typed === '') {
      setDigits((current) => current.map((d, i) => (i === index ? '' : d)));
      return;
    }
    // One digit replaces the box (it is selected on focus); more than one is a paste or an autofill of the whole code.
    focusBox(spread(typed, typed.length >= CODE_LENGTH ? 0 : index));
  }

  function handlePaste(index, event) {
    event.preventDefault();
    clearMessages();
    const typed = digitsOf(event.clipboardData.getData('text'));
    if (typed === '') return;
    focusBox(spread(typed, typed.length >= CODE_LENGTH ? 0 : index));
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace' && digits[index] === '' && index > 0) {
      event.preventDefault();
      clearMessages();
      setDigits((current) => current.map((d, i) => (i === index - 1 ? '' : d)));
      focusBox(index - 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusBox(index + 1);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;

    if (code === '') {
      setFieldError('Kode verifikasi wajib diisi.');
      setFailure(null);
      setUnconnected(false);
      focusBox(0);
      return;
    }
    if (code.length !== CODE_LENGTH) {
      setFieldError(`Kode verifikasi terdiri dari ${CODE_LENGTH} digit angka.`);
      setFailure(null);
      setUnconnected(false);
      focusBox(code.length);
      return;
    }

    if (hasEnded(challenge.expiresAt)) {
      setEnded(EXPIRED_TEXT);
      return;
    }

    setFieldError('');
    setFailure(null);
    if (typeof onSubmit !== 'function') {
      setDigits(EMPTY);
      setUnconnected(true);
      focusBox(0);
      return;
    }

    inFlight.current = true;
    setPending(true);
    controller.current = new AbortController();
    const { signal } = controller.current;
    try {
      await onSubmit({ challengeId: challenge.challengeId, code, signal });
    } catch (error) {
      if (!signal.aborted) {
        const info = describeAuthError(error);
        if (info.kind !== 'aborted' && info.message !== null) {
          if (info.restartLogin) {
            setEnded(info.message);
          } else {
            const left = info.kind === 'codeInvalid' && info.attemptsLeft !== null ? info.attemptsLeft : attemptsLeft;
            setAttemptsLeft(left);
            // The typed code stays so that one wrong digit can be fixed; the focus goes to the last box.
            setFailure({ message: info.message, wrongCode: info.kind === 'codeInvalid' });
            focusBox(CODE_LENGTH - 1);
          }
        }
      }
    } finally {
      inFlight.current = false;
      if (!signal.aborted) setPending(false);
    }
  }

  const invalid = Boolean(fieldError) || Boolean(failure?.wrongCode);
  const hintId = `${groupId}-hint`;
  const errorId = `${groupId}-error`;
  const describedBy = [fieldError ? errorId : null, hintId].filter(Boolean).join(' ');
  const status = pending
    ? 'Sedang memeriksa kode Anda. Tunggu sebentar.'
    : attemptsLeft === null ? '' : `Sisa percobaan: ${attemptsLeft}.`;

  return (
    <section aria-labelledby="judul-verifikasi" className={`mo-enter ${staff ? STAFF_CARD : CARD}`}>
      {staff ? <div className="mb-4"><StaffChip /></div> : null}
      <h1 id="judul-verifikasi" className="text-section text-ink">Masukkan kode dari email</h1>
      <p className="mt-1 break-words text-body text-ink-2">
        {PURPOSE_TEXT[challenge.purpose] ?? ''}
        {challenge.sentTo ? ` Kami mengirim kode ${CODE_LENGTH} digit ke ${challenge.sentTo}.` : ` Kami mengirim kode ${CODE_LENGTH} digit ke email Anda.`}
      </p>

      <form noValidate onSubmit={handleSubmit} aria-busy={pending ? 'true' : undefined} className="mt-4 flex flex-col gap-5">
        {failure ? <Notice tone="error" staff={staff}>{failure.message}</Notice> : null}
        {unconnected ? <Notice tone="info" staff={staff}>Layanan verifikasi sedang disiapkan, jadi belum dapat memproses permintaan ini.</Notice> : null}

        <div role="group" aria-labelledby={`${groupId}-label`} aria-describedby={describedBy} className="flex flex-col gap-2">
          <span id={`${groupId}-label`} className="text-label text-ink">
            Kode verifikasi<span className="text-ink-2"> (wajib)</span>
          </span>
          <div className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-6 min-[360px]:gap-1 sm:gap-3">
            {digits.map((digit, index) => (
              <input
                // The six boxes are one field: their position is their identity.
                key={index}
                ref={(node) => { boxes.current[index] = node; }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${index + 1} dari ${CODE_LENGTH}`}
                aria-invalid={invalid ? 'true' : undefined}
                aria-required="true"
                value={digit}
                readOnly={pending}
                onFocus={(event) => event.target.select()}
                onChange={(event) => handleChange(index, event)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                onPaste={(event) => handlePaste(index, event)}
                className={`mo-tint focus-ring h-14 min-w-0 flex-1 rounded-md border bg-panel text-center text-section font-bold text-ink ${invalid ? 'border-loss outline-2 -outline-offset-2 outline-loss' : 'border-ink-3'}`}
              />
            ))}
          </div>
          {fieldError ? <p id={errorId} role="alert" className="text-label text-loss">{fieldError}</p> : null}
          <p id={hintId} className="text-caption text-ink-2">Jangan bagikan kode ini ke siapa pun, termasuk tim BIONS.</p>
        </div>

        <Button type="submit" variant={staff ? 'staff' : 'primary'} fullWidth loading={pending} loadingLabel="Memeriksa…">
          Verifikasi
        </Button>
        <p aria-live="polite" className="-mt-2 min-h-[18px] text-label text-ink-2">{status}</p>
      </form>

      {staff ? (
        <>
          <p className="mt-2 text-body text-ink-2">Belum menerima kode? Kode baru hanya diminta dengan masuk lagi.</p>
          <LoginLink to={loginTo} className="focus-ring mo-tint inline-flex min-h-11 items-center rounded-sm font-bold text-primary-ink underline">Masuk lagi</LoginLink>
          <div className="mt-4 border-t border-line pt-6">
            <p className="text-body text-ink-2">Tidak menerima kode? Hubungi admin keamanan tim Anda.</p>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-body text-ink-2">
            Belum menerima kode? <LoginLink to="/login" className="focus-ring rounded-sm font-bold text-primary-ink underline">Masuk lagi</LoginLink> untuk meminta kode baru.
          </p>

          <div className="mt-6 border-t border-line pt-6">
            <p className="text-body text-ink-2">Tidak bisa membuka email ini? Hubungi Bantuan untuk memeriksa akun Anda.</p>
            <p className="mt-3 font-bold text-ink underline">Hubungi Bantuan</p>
          </div>
        </>
      )}
    </section>
  );
}
