import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getReadTransport } from '../../services/readTransport.js';
import { STAFF_MODERATION_WRITE_OPERATIONS } from '../../services/staffModerationWritePolicy.js';
import { STAFF_OPS_WRITE_OPERATIONS } from '../../services/staffOpsWritePolicy.js';
import { STAFF_RESEARCH_WRITE_OPERATIONS } from '../../services/staffResearchWritePolicy.js';
import { STAFF_SUPPORT_WRITE_OPERATIONS } from '../../services/staffSupportWritePolicy.js';
import { SUPPORT_WRITE_OPERATIONS } from '../../services/supportWritePolicy.js';

/** Batch 21f: Staff Research keeps the layering, writes only through its own closed boundary of nine, never reaches the customer's Research code, uploads only through its one raw-PDF route, and never lets what is staff-only near a customer. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const src = walk(join(root, 'src')).map((path) => relative(root, path).split('\\').join('/'));
const read = (file) => readFileSync(join(root, file), 'utf8');
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const production = (file) => !/\.test\.jsx?$/.test(file);
const feature = src.filter((file) => file.startsWith('src/features/staffResearch/') && production(file));
const HOOKS = ['src/features/staffResearch/useStaffResearchReads.js', 'src/features/staffResearch/useStaffResearchWrites.js', 'src/features/staffResearch/useResearchFileTools.js'];
const importsOf = (file) => [...code(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);

describe('layers', () => {
  it('the screens and pages draw and ask through their hooks: no router, HTTP client, storage, console, timer, store, service, raw HTML or form data', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) {
      expect(code(file), file).not.toMatch(/react-router|createHttpClient|\bfetch\s*\(|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|\bset(?:Timeout|Interval)\b|useAuthStore|getStaffResearch|staffServices|authServices|dangerously[S]etInnerHTML|innerHTML|createObjectURL|FormData|FileReader|\.readAsText/);
    }
  });

  it('only the hooks reach the Staff Research services; only they and staffServices.js name them', () => {
    expect(src.filter((file) => production(file) && /getStaffResearchApi/.test(code(file))).sort()).toEqual(['src/features/staffResearch/useResearchFileTools.js', 'src/features/staffResearch/useStaffResearchReads.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /getStaffResearchWriteApi/.test(code(file))).sort()).toEqual(['src/features/staffResearch/useStaffResearchWrites.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /staffResearchWrite(Transport|Policy|Api)/.test(code(file)) && !/^src\/services\/staffResearchWrite/.test(file)).sort()).toEqual(['src/services/staffServices.js']);
  });

  it('the hooks do not poll, keep no timer, use no browser storage, and log nothing; the write hook never reads, the read hook never writes', () => {
    for (const file of HOOKS) expect(code(file), file).not.toMatch(/\bset(?:Timeout|Interval)\b|usePolling|localStorage|sessionStorage|indexedDB|react-router|createHttpClient|\bfetch\s*\(|console\./);
    expect(code(HOOKS[0])).not.toMatch(/getStaffResearchWriteApi/);
    expect(code(HOOKS[1])).not.toMatch(/getStaffResearchApi|useReadResource/);
    expect(code(HOOKS[2])).not.toMatch(/getStaffResearchWriteApi/);
  });

  it('a file is saved only by the file-tools hook, as a download, through the shared download helper; no PDF is ever drawn in the page', () => {
    expect(feature.filter((file) => /downloadBlob/.test(code(file)))).toEqual(['src/features/staffResearch/useResearchFileTools.js']);
    for (const file of feature) expect(code(file), file).not.toMatch(/<(iframe|embed|object|video|audio)\b|<img\b[^>]*src=\{?[^>]*(blob|pdf)|window\.open|location\.href/i);
  });

  it('the router stays in src/app: the screens are drawn by the staff routes', () => {
    expect(src.filter((file) => production(file) && /staffResearch/i.test(file) && /from ['"]react-router/.test(read(file)))).toEqual([]);
    expect(importsOf('src/app/pages/StaffRoutes.jsx')).toEqual(expect.arrayContaining(['../../features/staffResearch/ResearchListScreen.jsx', '../../features/staffResearch/DocumentScreen.jsx', '../../features/staffResearch/NewDocumentScreen.jsx', '../../features/staffResearch/AuthorsScreen.jsx']));
  });

  it('the contract and the permission model are pure: no React, store, service or network', () => {
    for (const file of ['src/utils/staffResearchContract.js', 'src/utils/staffResearchPermissions.js', 'src/services/staffResearchWritePolicy.js']) {
      expect(read(file), file).not.toMatch(/from ['"](react|\.\.\/(stores|hooks|components|features|app))/);
      expect(code(file), file).not.toMatch(/fetch\s*\(|localStorage|sessionStorage|import\.meta\.env|\bset(?:Timeout|Interval)\b/);
    }
  });
});

describe('the write boundary', () => {
  it('has exactly nine operations, only POST and PATCH, and every other write allowlist is unchanged', () => {
    expect(STAFF_RESEARCH_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['uploadPdf', 'createDocument', 'updateDocument', 'createVersion', 'updateVersion', 'workflow', 'createGrant', 'revokeGrant', 'createAuthor']);
    expect([...new Set(STAFF_RESEARCH_WRITE_OPERATIONS.map((operation) => operation.method))].sort()).toEqual(['PATCH', 'POST']);
    expect(STAFF_MODERATION_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['decide', 'grantRestriction', 'revokeRestriction']);
    expect(STAFF_SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['assignCase', 'postMessage', 'resolveCase']);
    expect(SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['openCase', 'replyCase']);
    expect(STAFF_OPS_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['changeServiceControl', 'replayOutboxEvent', 'revokeRole', 'setUserStatus', 'endSessions', 'openIncident', 'addIncidentStep', 'switchAssistant', 'approveAssistant', 'approveLegalText']);
    expect(code('src/services/staffResearchWritePolicy.js')).not.toMatch(/'(PUT|DELETE|GET)'/);
  });

  it('the one upload route is POST /staff/research/uploads with a raw PDF: no multipart, no form, no other upload path anywhere in the staff write code', () => {
    for (const file of ['src/services/staffResearchWritePolicy.js', 'src/services/staffResearchWriteTransport.js', 'src/services/staffResearchWriteApi.js']) {
      expect(code(file), file).not.toMatch(/FormData|multipart|new File\b/);
      expect((code(file).match(/\/uploads/g) ?? []).length, file).toBe(file.endsWith('Transport.js') ? 0 : 1);
    }
    expect(code('src/services/staffResearchWriteApi.js')).toMatch(/'application\/pdf'/);
  });

  it('the transport imports only the error type and the policy; no store, storage, timer, loop, header or Idempotency-Key; it never replays', () => {
    expect(importsOf('src/services/staffResearchWriteTransport.js').sort()).toEqual(['./appError.js', './staffResearchWritePolicy.js']);
    const text = code('src/services/staffResearchWriteTransport.js');
    expect(text).not.toMatch(/useAuthStore|localStorage|sessionStorage|\bset(?:Timeout|Interval)\b|\bwhile\s*\(|for\s*\(\s*let [a-z]+ = 0|headers|Idempotency|idempotency|replay:\s*['"](?:safe|always)|transport\.(put|delete)\s*\(/);
    expect(text).toMatch(/replay: 'never'/);
    for (const file of ['src/services/staffResearchWritePolicy.js', 'src/services/staffResearchWriteApi.js']) expect(code(file), file).not.toMatch(/Idempotency|idempotency|headers|\bset(?:Timeout|Interval)\b/);
  });

  it('the write API sends once: one call of the transport, no loop, no retry', () => {
    const text = code('src/services/staffResearchWriteApi.js');
    expect(text.match(/writeTransport\.request\(/g)).toHaveLength(1);
    expect(text).not.toMatch(/\bwhile\s*\(|\bfor\s*\(|\.catch\(|retry/);
  });

  it('the screens never send a write: the buttons call the write hook only', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) expect(code(file), file).not.toMatch(/\.request\(|writeTransport|uploadPdf\(\{|createGrant\(\{ documentId, body|workflow\(\{ documentId, versionNo, body/);
  });

  it('the Staff read list holds the six Research GETs (two of the whole list are files) and the customer read transport refuses all of them', () => {
    for (const path of ['/staff/research/documents', '/staff/research/documents/5', '/staff/research/documents/5/grants', '/staff/research/authors', '/staff/research/documents/5/versions/1/download']) expect(() => getReadTransport().get(path), path).toThrow(expect.objectContaining({ code: 'INVALID_REQUEST' }));
    expect(code('src/services/staffReadTransport.js').match(/binary: true/g)).toHaveLength(2);
    expect(code('src/services/staffReadTransport.js').match(/\^\\\/uploads/g)).toHaveLength(1);
  });
});

describe('the customer Research is left alone', () => {
  it('no file of the customer Research (feature, API, contract, handler) imports or names the Staff Research code', () => {
    for (const file of ['src/services/researchApi.js', 'src/utils/researchContract.js', 'src/utils/researchFilters.js', 'src/mocks/handlers/research.js', ...src.filter((name) => production(name) && /^src\/features\/research\//.test(name))]) {
      expect(importsOf(file).filter((spec) => /staffResearch|staffServices|researchStaffState/.test(spec)), file).toEqual([]);
      expect(code(file), file).not.toMatch(/staffStatus|researchStaffState|workflow|approvedByUserId|scheduledPublishAt/);
    }
  });

  it('the customer Research stays GET only: its handler has no write and its services no write transport', () => {
    expect(code('src/mocks/handlers/research.js').match(/http\.(get|post|put|patch|delete)\(/g)).toEqual(Array(5).fill('http.get('));
    expect(code('src/services/researchApi.js')).not.toMatch(/\.(post|put|patch|delete)\(/);
  });

  it('the shared state gives the staff state only seams: a hidden document is not readable, the grant resolver may only deny or allow, nothing else of the customer functions changed', () => {
    const state = code('src/mocks/researchState.js');
    expect(state).toMatch(/staffStatus === 'DRAFT' \|\| document\.staffStatus === 'WITHDRAWN'/);
    expect(state).toMatch(/grantResolver\?\.\(userId, document\.documentId\) \?\? grants\.get/);
    for (const name of ['onResearchReset', 'setResearchGrantResolver', 'registerUploadedPdf', 'researchForStaff']) expect(state).toMatch(new RegExp(`export (const|function) ${name}\\b`));
  });

  it('the staff mock is reached only behind the staff gate with the RESEARCH_PUBLISHER grant alone, on all fourteen staff routes; the one other route only needs a sign-in and the caller\'s own file', () => {
    const handlers = code('src/mocks/handlers/staffResearch.js');
    expect(handlers.match(/authenticateStaff\(request, GRANTS\)/g)).toHaveLength(7); // six routes call the gate themselves, and `guarded` calls it for the eight others
    expect(handlers.match(/guarded\(request, params/g)).toHaveLength(9); // its definition and the eight calls
    expect(handlers.match(/http\.(get|post|put|patch|delete)\(/g)).toHaveLength(15);
    expect(handlers).toMatch(/const GRANTS = \['RESEARCH_PUBLISHER'\];/);
    expect(handlers).toMatch(/authenticateBearer\(request\)/);
  });

  it('nothing of the customer Community, Profile or Support imports the Staff Research code', () => {
    for (const file of src.filter((name) => production(name) && /^src\/features\/(community|profile|support)\//.test(name))) expect(importsOf(file).filter((spec) => /staffResearch|staffServices/.test(spec)), file).toEqual([]);
  });
});
