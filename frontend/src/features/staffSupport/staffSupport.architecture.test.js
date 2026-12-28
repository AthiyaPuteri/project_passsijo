import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getReadTransport } from '../../services/readTransport.js';
import { STAFF_SUPPORT_WRITE_OPERATIONS } from '../../services/staffSupportWritePolicy.js';
import { STAFF_OPS_WRITE_OPERATIONS } from '../../services/staffOpsWritePolicy.js';
import { SUPPORT_WRITE_OPERATIONS } from '../../services/supportWritePolicy.js';

/** Batch 21d: Staff Support keeps the layering, writes only through its own closed boundary of three, never lets an internal note near a customer, and stays apart from the customer's Support. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const src = walk(join(root, 'src')).map((path) => relative(root, path).split('\\').join('/'));
const read = (file) => readFileSync(join(root, file), 'utf8');
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const production = (file) => !/\.test\.jsx?$/.test(file);
const feature = src.filter((file) => file.startsWith('src/features/staffSupport/') && production(file));
const HOOKS = ['src/features/staffSupport/useStaffSupportReads.js', 'src/features/staffSupport/useStaffSupportWrites.js'];
const importsOf = (file) => [...code(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);

describe('layers', () => {
  it('the screens draw and ask through their hooks: no router, HTTP client, storage, console, timer, store, service or raw HTML', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) {
      expect(code(file), file).not.toMatch(/react-router|createHttpClient|\bfetch\s*\(|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|\bset(?:Timeout|Interval)\b|useAuthStore|getStaffSupport|staffServices|authServices|dangerously[S]etInnerHTML|innerHTML/);
    }
  });

  it('only the two hooks reach the Staff Support services, each its own; only they and staffServices.js name them', () => {
    expect(src.filter((file) => production(file) && /getStaffSupportApi/.test(code(file))).sort()).toEqual(['src/features/staffSupport/useStaffSupportReads.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /getStaffSupportWriteApi/.test(code(file))).sort()).toEqual(['src/features/staffSupport/useStaffSupportWrites.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /staffSupportWrite(Transport|Policy|Api)/.test(code(file)) && !/^src\/services\/staffSupportWrite/.test(file)).sort()).toEqual(['src/services/staffServices.js']);
  });

  it('the hooks do not poll, keep no timer, use no browser storage, and log nothing; reads and writes are in separate hooks', () => {
    for (const file of HOOKS) expect(code(file), file).not.toMatch(/\bset(?:Timeout|Interval)\b|usePolling|localStorage|sessionStorage|indexedDB|react-router|createHttpClient|\bfetch\s*\(|console\./);
    expect(code(HOOKS[0])).not.toMatch(/getStaffSupportWriteApi/);
    expect(code(HOOKS[1])).not.toMatch(/getStaffSupportApi|useReadResource/);
  });

  it('the router stays in src/app: the screens are drawn by the staff routes', () => {
    expect(src.filter((file) => production(file) && /staffSupport/i.test(file) && /from ['"]react-router/.test(read(file)))).toEqual([]);
    expect(importsOf('src/app/pages/StaffRoutes.jsx')).toEqual(expect.arrayContaining(['../../features/staffSupport/SupportCaseScreen.jsx', '../../features/staffSupport/SupportQueueScreen.jsx']));
  });

  it('the contract and the permission model are pure: no React, store, service or network', () => {
    for (const file of ['src/utils/staffSupportContract.js', 'src/utils/staffSupportPermissions.js', 'src/utils/staffWriteOutcome.js', 'src/services/staffSupportWritePolicy.js']) {
      expect(read(file), file).not.toMatch(/from ['"](react|\.\.\/(stores|hooks|components|features|app))/);
      expect(code(file), file).not.toMatch(/fetch\s*\(|localStorage|sessionStorage|import\.meta\.env|\bset(?:Timeout|Interval)\b/);
    }
  });
});

describe('the write boundary', () => {
  it('has exactly three operations, all POST to /staff/support/cases/{id}/..., and the other write allowlists are unchanged (customer Support two, Staff Ops two)', () => {
    expect(STAFF_SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['assignCase', 'postMessage', 'resolveCase']);
    expect(SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['openCase', 'replyCase']);
    expect(STAFF_OPS_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['changeServiceControl', 'replayOutboxEvent', 'revokeRole', 'setUserStatus', 'endSessions', 'openIncident', 'addIncidentStep', 'switchAssistant', 'approveAssistant', 'approveLegalText']);
    expect(code('src/services/staffSupportWritePolicy.js')).not.toMatch(/'(PUT|PATCH|DELETE|GET)'|method:/);
  });

  it('the transport imports only the error type and the policy; no store, storage, timer, loop, header or Idempotency-Key; it never replays', () => {
    expect(importsOf('src/services/staffSupportWriteTransport.js').sort()).toEqual(['./appError.js', './staffSupportWritePolicy.js']);
    const text = code('src/services/staffSupportWriteTransport.js');
    expect(text).not.toMatch(/useAuthStore|localStorage|sessionStorage|\bset(?:Timeout|Interval)\b|\bwhile\s*\(|for\s*\(\s*let [a-z]+ = 0|headers|Idempotency|idempotency|replay:\s*['"](?:safe|always)|transport\.(put|patch|delete)\s*\(/);
    expect(text).toMatch(/replay: 'never'/);
    for (const file of ['src/services/staffSupportWritePolicy.js', 'src/services/staffSupportWriteApi.js']) expect(code(file), file).not.toMatch(/Idempotency|idempotency|headers|\bset(?:Timeout|Interval)\b/);
  });

  it('the write API sends once: three calls of the transport (one per function), no loop, no retry', () => {
    const text = code('src/services/staffSupportWriteApi.js');
    expect(text.match(/writeTransport\.request\(/g)).toHaveLength(1);
    expect(text.match(/send\(caseId, '/g)).toHaveLength(3);
    expect(text).not.toMatch(/\bwhile\s*\(|\bfor\s*\(|\.catch\(|retry/);
  });

  it('the screens never send a write: the buttons call the write hook only', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) expect(code(file), file).not.toMatch(/assignCase|resolveCase|postMessage\(\{ caseId|\.request\(|writeTransport/);
  });

  it('the Staff read list holds the two Support GETs and the customer read transport refuses them', () => {
    for (const path of ['/staff/support/cases', '/staff/support/cases/5']) expect(() => getReadTransport().get(path), path).toThrow(expect.objectContaining({ code: 'INVALID_REQUEST' }));
  });
});

describe('confidentiality of internal notes', () => {
  it('the customer handlers of the mock import no staff function of the Support state and never name a visibility or an assignee', () => {
    const handler = code('src/mocks/handlers/support.js');
    expect(handler).not.toMatch(/staff[A-Z]|INTERNAL|visibility|assignedTo|authorUsername/);
  });

  it('every customer-facing function of the Support state answers through the whitelist `customerView`', () => {
    const state = code('src/mocks/supportState.js');
    for (const name of ['listSupportCases', 'findSupportCase', 'openSupportCase', 'addCustomerMessage']) {
      const body = state.slice(state.indexOf(`export function ${name}`), state.indexOf('\n}\n', state.indexOf(`export function ${name}`)));
      expect(body, name).toMatch(/customerView\(/);
      expect(body, name).not.toMatch(/return clone\(/);
    }
    const view = state.slice(state.indexOf('function customerView'), state.indexOf('let nextCaseId'));
    expect(view).toMatch(/message\.visibility === 'CUSTOMER'/);
  });

  it('the staff Support mock is reached only behind the staff gate, on all five routes', () => {
    const handlers = code('src/mocks/handlers/staffSupport.js');
    expect(handlers.match(/http\.(get|post|put|patch|delete)\(/g)).toEqual(['http.get(', 'http.get(', 'http.post(', 'http.post(', 'http.post(']);
    expect(handlers.match(/authenticateStaff\(request, GRANTS\)/g)).toHaveLength(5);
  });

  it('nothing of the customer Support (feature, services) imports the Staff Support code, and no non-staff service names a staff support route', () => {
    for (const file of src.filter((name) => production(name) && (/^src\/features\/support\//.test(name) || /^src\/services\/support/.test(name)))) expect(importsOf(file).filter((spec) => /staffSupport|staffServices/.test(spec)), file).toEqual([]);
  });
});
