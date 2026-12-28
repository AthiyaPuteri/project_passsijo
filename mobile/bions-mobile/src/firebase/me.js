/**
 * Data pribadi pengguna di mode Firebase selain akun simulasi: pengaturan, perangkat, persetujuan, profil risiko,
 * pantauan, dan bantuan. Semuanya di dokumen `users/{uid}`. Fungsi murni: menerima dan mengubah `user`.
 */
import { jakartaDate } from '../utils/market';
import { fail, invalid } from './failure';
import { openAccount } from './ledger';
import { LEGAL_TEXT } from './legalText';
import { findInstrument, hash, quoteOf } from './market';

const iso = (millis) => new Date(millis).toISOString();
const nextId = (user) => (user.lastId = (user.lastId ?? 0) + 1);
const isText = (value, max) => typeof value === 'string' && value.trim() !== '' && Array.from(value).length <= max;

export function newUser({ uid, username, email, now }) {
  return {
    // Angka 48-bit dari uid: app membedakan data per pengguna dengan userId berupa bilangan bulat.
    userId: hash(uid, 'a') * 65536 + (hash(uid, 'b') % 65536) + 1,
    username, email: email ?? null, role: 'CUSTOMER', status: 'ACTIVE', createdAt: iso(now), lastId: 0,
  };
}

export const meView = ({ userId, username, role, status, email }) => ({
  userId, username, role, status, email, emailVerified: false, // tidak ada email yang dikirim di mode ini
});

// ---------------------------------------------------------------------------------------------------- pengaturan

const PREFERENCES = { languageCode: 'id', hideBalances: false, textScale: 1, theme: 'SYSTEM' };
const PREFERENCE_RULES = {
  languageCode: (value) => ['id', 'en'].includes(value),
  hideBalances: (value) => typeof value === 'boolean',
  textScale: (value) => typeof value === 'number' && value >= 0.85 && value <= 1.5,
  theme: (value) => ['SYSTEM', 'LIGHT', 'DARK'].includes(value),
};
export const preferencesView = (user) => ({ ...PREFERENCES, ...user.preferences });

export function savePreferences(user, changes) {
  for (const [key, value] of Object.entries(changes ?? {})) if (!PREFERENCE_RULES[key]?.(value)) invalid(key, 'INVALID_VALUE');
  user.preferences = { ...user.preferences, ...changes };
  return preferencesView(user);
}

const CATEGORIES = ['ACCOUNT', 'ORDER', 'CASH', 'COMMUNITY', 'RESEARCH', 'SECURITY', 'SUPPORT', 'MARKETING'];
const LOCKED = ['ACCOUNT', 'SECURITY'];

/** Hanya kanal di dalam app yang ada: Firebase paket gratis tidak mengirim email, dan push belum dibuat. */
export function notificationPreferences(user) {
  const isGranted = standing(user, 'MARKETING_COMMUNICATIONS').permitted;
  return CATEGORIES.flatMap((category) =>
    ['IN_APP', 'EMAIL', 'PUSH'].map((channel) => {
      const isMarketing = category === 'MARKETING';
      return {
        category, channel,
        enabled: channel === 'IN_APP' && (user.notificationSwitches?.[category] ?? !isMarketing),
        locked: channel === 'IN_APP' && LOCKED.includes(category),
        requiresConsent: isMarketing ? 'MARKETING_COMMUNICATIONS' : null,
        consentGiven: isMarketing ? isGranted : null,
        deliveryAvailable: channel === 'IN_APP',
      };
    }),
  );
}

export function saveNotificationPreferences(user, preferences) {
  if (!Array.isArray(preferences)) invalid('preferences', 'INVALID_VALUE');
  for (const { category, channel, enabled } of preferences) {
    if (!CATEGORIES.includes(category) || typeof enabled !== 'boolean') invalid('preferences', 'INVALID_VALUE');
    if (channel !== 'IN_APP') fail(409, 'NOTIFICATION_CHANNEL_NOT_OFFERED');
    if (LOCKED.includes(category) && !enabled) fail(409, 'NOTIFICATION_REQUIRED');
  }
  user.notificationSwitches = { ...user.notificationSwitches, ...Object.fromEntries(preferences.map((item) => [item.category, item.enabled])) };
  return notificationPreferences(user);
}

export const shownNotifications = (user) =>
  (user.notifications ?? []).filter((item) => LOCKED.includes(item.category) || user.notificationSwitches?.[item.category] !== false);

export function readNotification(user, notificationId, now) {
  const found = (user.notifications ?? []).find((item) => item.notificationId === notificationId) ?? fail(404, 'NOTIFICATION_NOT_FOUND');
  found.readAt ??= iso(now);
  return found;
}

export function readAllNotifications(user, now) {
  const unread = (user.notifications ?? []).filter((item) => !item.readAt);
  for (const item of unread) item.readAt = iso(now);
  return { updated: unread.length };
}

// ----------------------------------------------------------------------------------------------------- perangkat

/** Pengenal perangkat di daftar; kunci perangkatnya sendiri tidak dikirim ke Firebase. */
export const deviceMark = (deviceKey) => `${hash(deviceKey, 1).toString(16)}${hash(deviceKey, 2).toString(16)}`;

export function rememberDevice(user, { mark, label, now }) {
  const devices = user.devices ?? [];
  let device = devices.find((item) => item.mark === mark);
  if (!device) {
    device = { deviceId: nextId(user), mark, createdAt: iso(now), trustedAt: iso(now) };
    devices.push(device);
  }
  Object.assign(device, { label: label ? String(label).slice(0, 80) : null, lastSeenAt: iso(now), removed: false });
  user.devices = devices.slice(-20);
}

export const isRemoved = (user, mark) => (user.devices ?? []).some((item) => item.mark === mark && item.removed);

export const devicesView = (user, mark) =>
  (user.devices ?? [])
    .filter((item) => !item.removed)
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .map(({ deviceId, label, createdAt, trustedAt, lastSeenAt, mark: own }) => ({
      deviceId, label, clientType: 'MOBILE', status: 'TRUSTED', current: own === mark, createdAt, lastSeenAt, trustedAt,
    }));

export function removeDevice(user, deviceId, mark) {
  const device = (user.devices ?? []).find((item) => item.deviceId === deviceId && !item.removed) ?? fail(404, 'DEVICE_NOT_FOUND');
  device.removed = true;
  return { deviceId, status: 'REVOKED', sessionsEnded: 1, currentSessionEnded: device.mark === mark };
}

// -------------------------------------------------------------------------------- persetujuan dan pembukaan akun

const POLICIES = [
  { policyId: 1, purposeCode: 'TERMS_ACCEPTANCE', policyKind: 'TERMS', allowedActions: ['ACCEPT', 'DECLINE'] },
  { policyId: 2, purposeCode: 'MARKETING_COMMUNICATIONS', policyKind: 'CONSENT', allowedActions: ['GRANT', 'REVOKE'] },
  { policyId: 3, purposeCode: 'OPTIONAL_ANALYTICS', policyKind: 'CONSENT', allowedActions: ['GRANT', 'REVOKE'] },
];
const POLICY_VERSION = 1;
const PUBLISHED_AT = '2026-12-01T02:00:00.000Z';
const STATUS = { GRANT: 'GRANTED', REVOKE: 'REVOKED', ACCEPT: 'ACCEPTED', DECLINE: 'DECLINED' };

function standing(user, purposeCode) {
  const last = user.consents?.[purposeCode] ?? null;
  if (!last) return { status: 'NO_DECISION', permitted: false, lastDecision: null };
  const permitted = ['GRANT', 'ACCEPT'].includes(last.action) && last.version === POLICY_VERSION;
  return { status: last.version === POLICY_VERSION ? STATUS[last.action] : 'OUTDATED', permitted, lastDecision: last };
}

/** Firebase tidak punya admin yang menyetujui, jadi teksnya langsung berlaku. */
export const legalText = () => ({
  version: POLICY_VERSION, publishedAt: PUBLISHED_AT, ...LEGAL_TEXT.TERMS_ACCEPTANCE,
  consents: Object.fromEntries(POLICIES.filter((policy) => policy.policyKind === 'CONSENT').map(({ purposeCode }) => [purposeCode, { version: POLICY_VERSION, ...LEGAL_TEXT[purposeCode] }])),
});

export const consentsView = (user) =>
  POLICIES.map((policy) => ({ ...policy, version: POLICY_VERSION, publishedAt: PUBLISHED_AT, ...standing(user, policy.purposeCode) }));

export function decideConsent(user, { purposeCode, version, action }, now) {
  const policy = POLICIES.find((item) => item.purposeCode === purposeCode) ?? fail(404, 'POLICY_NOT_FOUND');
  if (!policy.allowedActions.includes(action)) fail(400, 'CONSENT_ACTION_NOT_ALLOWED');
  if (version !== POLICY_VERSION) fail(409, 'POLICY_VERSION_OUTDATED', { currentVersion: POLICY_VERSION });
  const last = user.consents?.[purposeCode];
  if (last?.action !== action || last.version !== version) {
    user.consents = { ...user.consents, [purposeCode]: { action, version, decidedAt: iso(now) } };
  }
  return consentsView(user).find((item) => item.purposeCode === purposeCode);
}

const QUESTIONNAIRE_VERSION = 'SIM-RQ-FB-1';
/** Pilihan A, B, C bernilai 0, 1, 2. Soal contoh untuk simulasi, bukan soal resmi. */
const QUESTIONS = [
  ['Apa tujuan utama Anda berlatih berinvestasi?', 'Menjaga nilai uang, tidak mau rugi', 'Pertumbuhan yang seimbang', 'Pertumbuhan setinggi mungkin'],
  ['Berapa lama Anda berencana menyimpan investasi?', 'Kurang dari 1 tahun', '1 sampai 5 tahun', 'Lebih dari 5 tahun'],
  ['Jika nilai portofolio simulasi Anda turun 20% dalam sebulan, apa yang Anda lakukan?', 'Menjual semuanya', 'Menunggu dan tidak melakukan apa-apa', 'Membeli lagi selagi harga turun'],
  ['Seberapa berpengalaman Anda dengan saham?', 'Belum pernah', 'Kurang dari 2 tahun', '2 tahun atau lebih'],
  ['Berapa bagian dari tabungan Anda yang siap ditaruh di saham?', 'Kurang dari 10%', '10% sampai 30%', 'Lebih dari 30%'],
].map(([text, ...options], index) => ({
  id: `q${index + 1}`, text, options: options.map((option, place) => ({ code: 'ABC'[place], text: option })),
}));

export const questionnaire = () => ({
  questionnaireVersion: QUESTIONNAIRE_VERSION,
  disclaimer: 'Jawaban ini hanya untuk simulasi di BIONS. Tidak ada jawaban benar atau salah.',
  questions: QUESTIONS,
});

export function assessRisk(user, { questionnaireVersion, answers } = {}, now) {
  if (questionnaireVersion !== QUESTIONNAIRE_VERSION) fail(409, 'QUESTIONNAIRE_OUTDATED', { currentVersion: QUESTIONNAIRE_VERSION });
  let points = 0;
  for (const { id } of QUESTIONS) {
    const place = 'ABC'.indexOf(answers?.[id] || '?');
    if (place < 0) invalid(`answers.${id}`, 'MISSING');
    points += place;
  }
  const score = points * 10;
  const until = new Date(now);
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  user.risk = {
    assessmentId: nextId(user), questionnaireVersion, answers, score, status: 'CURRENT', completedAt: iso(now), validUntil: until.toISOString(),
    riskBand: score < 40 ? 'CONSERVATIVE' : score < 70 ? 'MODERATE' : 'AGGRESSIVE',
  };
  return user.risk;
}

export function apply(user, now) {
  if (!standing(user, 'TERMS_ACCEPTANCE').permitted) fail(403, 'TERMS_NOT_ACCEPTED');
  if (!user.risk) fail(403, 'RISK_PROFILE_REQUIRED');
  if (Date.parse(user.risk.validUntil) <= now) fail(403, 'RISK_PROFILE_EXPIRED');
  if (user.account) fail(409, 'ACCOUNT_ALREADY_EXISTS');
  const { accountId, label, startingCash, paperRunId, startedAt } = openAccount(user, now);
  return {
    applicationId: nextId(user), status: 'APPROVED', submittedAt: iso(now), decisionAt: iso(now),
    riskAssessment: { riskBand: user.risk.riskBand }, account: { accountId, label, startingCash, activeRun: { paperRunId, startedAt } },
  };
}

// ------------------------------------------------------------------------------------------------------ pantauan

const WATCHLIST_MAX = 50;
const findWatchlist = (user, watchlistId) =>
  (user.watchlists ?? []).find((item) => item.watchlistId === watchlistId) ?? fail(404, 'WATCHLIST_NOT_FOUND');

export const watchlistView = ({ watchlistId, name, items }, now) => ({
  watchlistId, name,
  items: items.map(findInstrument).filter(Boolean).map(({ instrumentId, symbol, name: title, status }) => ({
    instrumentId, symbol, name: title, status, quote: quoteOf(instrumentId, now),
  })),
});

export function addWatchlist(user, name) {
  if (!isText(name, 80)) invalid('name', 'INVALID_VALUE');
  const created = { watchlistId: nextId(user), name: name.trim(), items: [] };
  user.watchlists = [...(user.watchlists ?? []), created];
  return created;
}

export function watch(user, watchlistId, instrumentId) {
  const list = findWatchlist(user, watchlistId);
  if (!findInstrument(instrumentId)) fail(404, 'INSTRUMENT_NOT_FOUND');
  if (list.items.includes(instrumentId)) return list;
  if (list.items.length >= WATCHLIST_MAX) fail(409, 'WATCHLIST_FULL');
  list.items.push(instrumentId);
  return list;
}

export function unwatch(user, watchlistId, instrumentId) {
  const list = findWatchlist(user, watchlistId);
  list.items = list.items.filter((item) => item !== instrumentId);
}

// ------------------------------------------------------------------------------------------------------- bantuan

const MAX_OPEN_CASES = 5;
const isDone = (item) => ['RESOLVED', 'CLOSED'].includes(item.status);

export const casesView = (user) => (user.cases ?? []).map(({ messages, ...item }) => item);
export const findCase = (user, caseId) => (user.cases ?? []).find((item) => item.caseId === caseId) ?? fail(404, 'CASE_NOT_FOUND');

export function openCase(user, { subject, category, message, orderId = null } = {}, now) {
  if (!isText(subject, 200)) invalid('subject', 'INVALID_VALUE');
  if (!isText(category, 40)) invalid('category', 'INVALID_VALUE');
  if (!isText(message, 4000)) invalid('message', 'INVALID_VALUE');
  if ((user.cases ?? []).filter((item) => !isDone(item)).length >= MAX_OPEN_CASES) fail(409, 'TOO_MANY_OPEN_CASES');
  const caseId = nextId(user);
  const created = {
    caseId, caseNumber: `SUP-${jakartaDate(now).replace(/-/g, '')}-${String(caseId).padStart(6, '0')}`, subject: subject.trim(), category,
    priority: 'NORMAL', status: 'OPEN', orderId, openedAt: iso(now), firstRespondedAt: null, resolvedAt: null,
    messages: [{ messageId: nextId(user), authorType: 'CUSTOMER', body: message, createdAt: iso(now) }],
  };
  user.cases = [created, ...(user.cases ?? [])];
  return created;
}

export function addCaseMessage(user, caseId, body, now) {
  if (!isText(body, 4000)) invalid('body', 'INVALID_VALUE');
  const found = findCase(user, caseId);
  if (isDone(found)) fail(409, 'CASE_CLOSED');
  found.messages.push({ messageId: nextId(user), authorType: 'CUSTOMER', body, createdAt: iso(now) });
  return found;
}
