import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getReadTransport } from '../../services/readTransport.js';
import { STAFF_MODERATION_WRITE_OPERATIONS } from '../../services/staffModerationWritePolicy.js';
import { STAFF_OPS_WRITE_OPERATIONS } from '../../services/staffOpsWritePolicy.js';
import { STAFF_SUPPORT_WRITE_OPERATIONS } from '../../services/staffSupportWritePolicy.js';
import { SUPPORT_WRITE_OPERATIONS } from '../../services/supportWritePolicy.js';
import { COMMUNITY_WRITE_OPERATIONS } from '../../services/communityWritePolicy.js';

/** Batch 21e: Staff Moderation keeps the layering, writes only through its own closed boundary of three, never reaches the customer's Community code, and never lets what is internal near a customer. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const src = walk(join(root, 'src')).map((path) => relative(root, path).split('\\').join('/'));
const read = (file) => readFileSync(join(root, file), 'utf8');
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const production = (file) => !/\.test\.jsx?$/.test(file);
const feature = src.filter((file) => file.startsWith('src/features/staffModeration/') && production(file));
const HOOKS = ['src/features/staffModeration/useStaffModerationReads.js', 'src/features/staffModeration/useStaffModerationWrites.js', 'src/features/staffModeration/useAttachmentDownload.js'];
const importsOf = (file) => [...code(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);

describe('layers', () => {
  it('the screens and pages draw and ask through their hooks: no router, HTTP client, storage, console, timer, store, service or raw HTML', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) {
      expect(code(file), file).not.toMatch(/react-router|createHttpClient|\bfetch\s*\(|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|\bset(?:Timeout|Interval)\b|useAuthStore|getStaffModeration|staffServices|authServices|dangerously[S]etInnerHTML|innerHTML|createObjectURL/);
    }
  });

  it('only the hooks reach the Staff Moderation services, each its own; only they and staffServices.js name them', () => {
    expect(src.filter((file) => production(file) && /getStaffModerationApi/.test(code(file))).sort()).toEqual(['src/features/staffModeration/useAttachmentDownload.js', 'src/features/staffModeration/useStaffModerationReads.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /getStaffModerationWriteApi/.test(code(file))).sort()).toEqual(['src/features/staffModeration/useStaffModerationWrites.js', 'src/services/staffServices.js']);
    expect(src.filter((file) => production(file) && /staffModerationWrite(Transport|Policy|Api)/.test(code(file)) && !/^src\/services\/staffModerationWrite/.test(file)).sort()).toEqual(['src/services/staffServices.js']);
  });

  it('the hooks do not poll, keep no timer, use no browser storage, and log nothing; reads and writes are in separate hooks', () => {
    for (const file of HOOKS) expect(code(file), file).not.toMatch(/\bset(?:Timeout|Interval)\b|usePolling|localStorage|sessionStorage|indexedDB|react-router|createHttpClient|\bfetch\s*\(|console\./);
    expect(code(HOOKS[0])).not.toMatch(/getStaffModerationWriteApi/);
    expect(code(HOOKS[1])).not.toMatch(/getStaffModerationApi|useReadResource/);
  });

  it('a file is saved only by the download hook, as a download, through the shared download helper', () => {
    expect(src.filter((file) => production(file) && file.startsWith('src/features/staffModeration/') && /downloadBlob/.test(code(file)))).toEqual(['src/features/staffModeration/useAttachmentDownload.js']);
    for (const file of feature) expect(code(file), file).not.toMatch(/<(img|iframe|embed|object|video|audio|a)\s[^>]*(src|href)=\{?[^>]*(blob|download)/i);
  });

  it('the router stays in src/app: the screens are drawn by the staff routes', () => {
    expect(src.filter((file) => production(file) && /staffModeration/i.test(file) && /from ['"]react-router/.test(read(file)))).toEqual([]);
    expect(importsOf('src/app/pages/StaffRoutes.jsx')).toEqual(expect.arrayContaining(['../../features/staffModeration/ModerationQueueScreen.jsx', '../../features/staffModeration/RevisionScreen.jsx', '../../features/staffModeration/RestrictionsScreen.jsx']));
  });

  it('the contract and the permission model are pure: no React, store, service or network', () => {
    for (const file of ['src/utils/staffModerationContract.js', 'src/utils/staffModerationPermissions.js', 'src/services/staffModerationWritePolicy.js']) {
      expect(read(file), file).not.toMatch(/from ['"](react|\.\.\/(stores|hooks|components|features|app))/);
      expect(code(file), file).not.toMatch(/fetch\s*\(|localStorage|sessionStorage|import\.meta\.env|\bset(?:Timeout|Interval)\b/);
    }
  });
});

describe('the write boundary', () => {
  it('has exactly three operations, all POST, and every other write allowlist is unchanged (customer Support two, Staff Ops two, Staff Support three)', () => {
    expect(STAFF_MODERATION_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['decide', 'grantRestriction', 'revokeRestriction']);
    expect(STAFF_SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['assignCase', 'postMessage', 'resolveCase']);
    expect(SUPPORT_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['openCase', 'replyCase']);
    expect(STAFF_OPS_WRITE_OPERATIONS.map((operation) => operation.name)).toEqual(['changeServiceControl', 'replayOutboxEvent', 'revokeRole', 'setUserStatus', 'endSessions', 'openIncident', 'addIncidentStep', 'switchAssistant', 'approveAssistant', 'approveLegalText']);
    expect(Array.isArray(COMMUNITY_WRITE_OPERATIONS) ? COMMUNITY_WRITE_OPERATIONS.some((operation) => /moderation/i.test(JSON.stringify(operation))) : false).toBe(false);
    expect(code('src/services/staffModerationWritePolicy.js')).not.toMatch(/'(PUT|PATCH|DELETE|GET)'|method:/);
  });

  it('the customer Community write policy and transports know nothing of moderation', () => {
    for (const file of ['src/services/communityWritePolicy.js', 'src/services/communityWriteApi.js', 'src/services/communityTransport.js', 'src/services/communityApi.js']) expect(code(file), file).not.toMatch(/staff|moderat/i);
  });

  it('the transport imports only the error type and the policy; no store, storage, timer, loop, header or Idempotency-Key; it never replays', () => {
    expect(importsOf('src/services/staffModerationWriteTransport.js').sort()).toEqual(['./appError.js', './staffModerationWritePolicy.js']);
    const text = code('src/services/staffModerationWriteTransport.js');
    expect(text).not.toMatch(/useAuthStore|localStorage|sessionStorage|\bset(?:Timeout|Interval)\b|\bwhile\s*\(|for\s*\(\s*let [a-z]+ = 0|headers|Idempotency|idempotency|replay:\s*['"](?:safe|always)|transport\.(put|patch|delete)\s*\(/);
    expect(text).toMatch(/replay: 'never'/);
    for (const file of ['src/services/staffModerationWritePolicy.js', 'src/services/staffModerationWriteApi.js']) expect(code(file), file).not.toMatch(/Idempotency|idempotency|headers|\bset(?:Timeout|Interval)\b/);
  });

  it('the write API sends once: one call of the transport, three functions, no loop, no retry', () => {
    const text = code('src/services/staffModerationWriteApi.js');
    expect(text.match(/writeTransport\.request\(/g)).toHaveLength(1);
    expect(text.match(/return send\(/g)).toHaveLength(3);
    expect(text).not.toMatch(/\bwhile\s*\(|\bfor\s*\(|\.catch\(|retry/);
  });

  it('the screens never send a write: the buttons call the write hook only', () => {
    for (const file of feature.filter((name) => !HOOKS.includes(name))) expect(code(file), file).not.toMatch(/grantRestriction\(\{|revokeRestriction\(\{|\.request\(|writeTransport/);
  });

  it('the Staff read list holds the four Moderation GETs (two of the whole list are files: this attachment and the review PDF of Research), and the customer read transport refuses all of them', () => {
    for (const path of ['/staff/moderation/queue', '/staff/moderation/revisions/5', '/staff/moderation/revisions/5/attachments/6', '/staff/moderation/users/5/restrictions']) expect(() => getReadTransport().get(path), path).toThrow(expect.objectContaining({ code: 'INVALID_REQUEST' }));
    expect(code('src/services/staffReadTransport.js').match(/binary: true/g)).toHaveLength(2);
  });
});

describe('confidentiality: what only a moderator reads', () => {
  it('the customer handlers of the mock never name a report, a flag, a reporter, a restriction event or a moderator', () => {
    expect(code('src/mocks/handlers/community.js')).not.toMatch(/staffModeration|moderationState|reportMeta|reporter\b|automated|\bflags?\b|moderatorUser|reportList|restrictionEvent|authorRestrictions/i);
  });

  it('the community state only gives the moderation state seams and keeps the reporters apart from the customer\'s answer', () => {
    const state = code('src/mocks/communityState.js');
    expect(state).toMatch(/reportMeta\.set\(report\.reportId/);
    expect(state.slice(state.indexOf('export function reportPost'), state.indexOf('export const onCommunityReset'))).toMatch(/return jsonResponse\(report, \{ status: 201 \}\)/);
    expect(state).not.toMatch(/reporterUserId[^\n]*jsonResponse/);
  });

  it('the staff Moderation mock is reached only behind the staff gate with the MODERATOR grant alone, on all seven routes', () => {
    const handlers = code('src/mocks/handlers/staffModeration.js');
    expect(handlers.match(/http\.(get|post|put|patch|delete)\(/g)).toEqual(['http.get(', 'http.get(', 'http.get(', 'http.post(', 'http.get(', 'http.post(', 'http.post(']);
    expect(handlers.match(/authenticateStaff\(request, GRANTS\)/g)).toHaveLength(7);
    expect(handlers).toMatch(/const GRANTS = \['MODERATOR'\];/);
  });

  it('nothing of the customer Community or Profile (feature, services) imports the Staff Moderation code', () => {
    for (const file of src.filter((name) => production(name) && (/^src\/features\/(community|profile)\//.test(name) || /^src\/services\/community/.test(name)))) expect(importsOf(file).filter((spec) => /staffModeration|staffServices/.test(spec)), file).toEqual([]);
  });

  it('the one extension of the customer\'s Community mock state is the seams and two guards: the other customer functions are untouched in meaning', () => {
    const state = code('src/mocks/communityState.js');
    expect(state.match(/writeGuard\?\./g)).toHaveLength(2); // a new post or reply, and an edit
    expect(state.match(/resetListeners/g).length).toBeGreaterThan(0);
  });
});
