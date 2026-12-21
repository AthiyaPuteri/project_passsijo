import { authClock } from './auth/index.js';
import { DEAD_OUTBOX_EVENTS, RETRYING_OUTBOX_EVENT, initialServiceControls } from './data/staffOps.js';

/**
 * The state of the Staff Ops mock (Batch 21c): the six service switches and the outbox events, in memory, ONE shared state (a real server has one database, so another operator sees what this one did). The mock handlers of
 * handlers/staffOps.js decide WHO may act from the Bearer token (the staff gate); nothing here knows a user. Reset after every test (test/mockServer.js), so a test never sees what another test changed.
 *
 * ASUMSI (not in the contract; marked A54 in docs/mock-assumptions.md): the list of dead events is newest first by id; a replay sets the event to RETRY with 0 attempts (the backend does this in outbox.repository.js requeueDead, read only) and
 * it leaves the dead list; the switch times are the mock clock of the authentication state; the status route (handlers/staff.js) is NOT derived from this state. The mock keeps NO audit trail: the backend writes one (SERVICE_CONTROL_CHANGED,
 * OUTBOX_EVENT_REPLAYED), the console has no way to read it (STF-05), and this mock does not pretend to be one. `writes` only COUNTS the writes that were committed, so a test can prove that a write was sent once and never twice.
 *
 * Test hooks (`setStaffOpsFaultForTests`, `setOutboxEventStatusForTests`, `setServiceControlForTests`, `staffOpsWritesForTests`) are imported by tests and by this layer only, never exposed on `window.bionsMock`.
 */
const clone = (value) => structuredClone(value);

let controls = null;
let events = null;
let writes = [];
let fault = null;

const ensure = () => {
  if (controls === null) controls = initialServiceControls(authClock.now());
  if (events === null) events = clone([...DEAD_OUTBOX_EVENTS, RETRYING_OUTBOX_EVENT]);
};

export function resetStaffOpsMock() {
  controls = null;
  events = null;
  writes = [];
  fault = null;
}

const isOff = (change) => change?.action === 'DISABLE' && (change.expiresAt === null || Date.parse(change.expiresAt) > authClock.now());

/** One switch as the API shows it (the same rule as the backend: off when the newest event is DISABLE and has not expired). */
export function serviceControlView(serviceCode) {
  ensure();
  const change = controls[serviceCode];
  return { serviceCode, enabled: !isOff(change), lastChange: change === null ? null : { ...change } };
}

export const SERVICE_ORDER = Object.freeze(['ORDER_SUBMISSION', 'SIMULATED_TRANSFERS', 'AI', 'COMMUNITY_POSTING', 'UPLOADS', 'MARKET_DATA']);
export const allServiceControlViews = () => SERVICE_ORDER.map(serviceControlView);

/** Commits a switch (the "server" applied it). Returns the new state of the switch. */
export function commitServiceChange(serviceCode, { action, reason, expiresAt = null }) {
  ensure();
  controls[serviceCode] = { action, effectiveAt: authClock.nowIso(), expiresAt, reason };
  writes.push({ operation: 'changeServiceControl', target: serviceCode, action });
  return serviceControlView(serviceCode);
}

/** Dead events, newest first, one page. */
export function listDeadEvents({ page, pageSize }) {
  ensure();
  const dead = events.filter((event) => event.status === 'DEAD').sort((a, b) => b.outboxEventId - a.outboxEventId);
  return { data: clone(dead.slice((page - 1) * pageSize, page * pageSize)), page, pageSize, total: dead.length };
}

export const findOutboxEvent = (id) => {
  ensure();
  const found = events.find((event) => event.outboxEventId === id);
  return found ? clone(found) : null;
};

/** Puts a DEAD event back in the queue (RETRY, 0 attempts). Returns the event, or null when it is not there. The caller has checked that it is DEAD. */
export function commitReplay(id) {
  ensure();
  const found = events.find((event) => event.outboxEventId === id);
  if (!found) return null;
  found.status = 'RETRY';
  found.attemptCount = 0;
  found.availableAt = authClock.nowIso();
  writes.push({ operation: 'replayOutboxEvent', target: id });
  return clone(found);
}

/** What the next write does AFTER the server committed it (or instead of answering): 'lost' (no HTTP answer: the network failed), 'error500' (a 500 after the commit), 'garbage' (a 200 whose body is not the contract), 'slow' (the answer takes a while). One-shot: the fault is cleared by the write it hits. */
export function setStaffOpsFaultForTests(kind) {
  if (kind !== null && !['lost', 'error500', 'garbage', 'slow'].includes(kind)) throw new RangeError('Unknown staff ops fault.');
  fault = kind;
}
export function takeStaffOpsFault() {
  const taken = fault;
  fault = null;
  return taken;
}

/** Another operator changed this event (a test: it is no longer DEAD). */
export function setOutboxEventStatusForTests(id, status) {
  ensure();
  const found = events.find((event) => event.outboxEventId === id);
  if (!found) throw new RangeError('No such outbox event in the mock.');
  found.status = status;
}

/** A test: put a switch in a given state without a write (`change` null = never switched). */
export function setServiceControlForTests(serviceCode, change) {
  ensure();
  controls[serviceCode] = change === null ? null : { expiresAt: null, ...change };
}

/** The writes that were COMMITTED so far in this test, in order. */
export const staffOpsWritesForTests = () => clone(writes);
