// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Batch 17d boundaries of Settings: it is READ-ONLY except the removal of a verified non-current device through the Batch 17a write API; the Community profile stays separate; nothing asks the browser for permission, polls or subscribes.
 */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const full = join(dir, name);
  return statSync(full).isDirectory() ? walk(full) : [full];
});
const rel = (file) => relative(root, file).replaceAll('\\', '/');
const all = walk(join(root, 'src')).map(rel);
const read = (file) => readFileSync(join(root, file), 'utf8');
/** The code without its comments (the comments name the endpoints that are NOT used, on purpose). */
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const feature = all.filter((f) => f.startsWith('src/features/settings/') && !/\.test\./.test(f));
const importsOf = (file) => [...read(file).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);

describe('Batch 17d: Settings boundaries', () => {
  it('the feature has exactly the files that were designed (no stray module)', () => {
    expect(feature.map((f) => f.split('/').pop()).sort()).toEqual([
      'DevicesPanel.jsx', 'NotificationSettingsPanel.jsx', 'ProfilePanel.jsx', 'RevokeDeviceDialog.jsx', 'SettingsCard.jsx', 'SettingsPage.jsx', 'SettingsTabs.jsx', 'settingsModel.js', 'useDeviceManagement.js', 'useSettingsReads.js',
    ]);
  });

  it('presentation (panels, dialog, page, card) imports no service, store, router or HTTP', () => {
    for (const file of feature.filter((f) => /(Panel|Dialog|Card|SettingsPage)\.jsx$/.test(f))) {
      expect(importsOf(file).filter((i) => /services\/|stores\/|react-router|httpClient|fetch/.test(i)), file).toEqual([]);
      expect(read(file), file).not.toMatch(/\bfetch\(|localStorage|sessionStorage|useAuthStore/);
    }
  });

  it('only src/app imports the router; the route reads the tab from the address', () => {
    for (const file of all.filter((f) => /^src\/(features|components|hooks|services|utils)\//.test(f) && !/\.test\./.test(f))) expect(importsOf(file).filter((i) => i === 'react-router'), file).toEqual([]);
    expect(importsOf('src/app/pages/SettingsRoute.jsx')).toContain('react-router');
  });

  it('the feature has no write of its own: no POST, PUT, PATCH or DELETE call, no Idempotency-Key, and no PUT /me/profile', () => {
    for (const file of feature) {
      const text = code(file);
      expect(text, file).not.toMatch(/\.(post|put|patch|delete)\(/);
      expect(text, file).not.toMatch(/Idempotency-Key|\/me\/profile|\/me\/preferences|notification-preferences|\/me\/consents/);
    }
    // the one write: the revocation, through the 17a write API (only this hook imports the write setup)
    expect(read('src/features/settings/useDeviceManagement.js')).toMatch(/writeApi\.revokeDevice\(/);
    expect(feature.filter((f) => importsOf(f).some((i) => /accountWriteSetup/.test(i)))).toEqual(['src/features/settings/useDeviceManagement.js']);
  });

  it('the read service has GET only; the preferences are never written and consents never changed (K5, K6)', () => {
    const api = code('src/services/settingsApi.js');
    expect(api).not.toMatch(/\.(post|put|patch|delete|request)\(/);
    expect(api).not.toMatch(/transport\.(post|put|patch|delete)/);
    const policy = code('src/services/accountWritePolicy.js');
    expect(policy).not.toMatch(/notification-preferences|\/me\/consents|\/me\/profile|\/me\/preferences|deep-links|push-registration/);
    expect(policy.match(/name: '/g)).toHaveLength(6); // the 17a allowlist is unchanged: six operations
  });

  it('Settings and the Community profile share nothing: no import of the profile or community features, no store of the Community profile', () => {
    for (const file of feature) {
      expect(importsOf(file).filter((i) => /features\/(profile|community)|profileApi|communityApi|communityWrite|usePreferencesStore|useOwnProfile/.test(i)), file).toEqual([]);
    }
    for (const file of all.filter((f) => /^src\/features\/(profile|community)\//.test(f) && !/\.test\./.test(f))) {
      expect(importsOf(file).filter((i) => /features\/settings|settingsApi|settingsContract/.test(i)), file).toEqual([]);
    }
    expect(read('src/app/pages/MyProfileRoute.jsx')).not.toMatch(/settings/i);
  });

  it('no browser permission, push subscription, polling, timer, WebSocket or EventSource anywhere in Settings', () => {
    for (const file of [...feature, 'src/app/pages/SettingsRoute.jsx', 'src/services/settingsApi.js', 'src/utils/settingsContract.js', 'src/utils/settingsTabs.js']) {
      expect(code(file), file).not.toMatch(/requestPermission|Notification\.|serviceWorker|PushManager|pushManager|setInterval|setTimeout|EventSource|WebSocket/);
    }
  });

  it('the server preferences stay disconnected: the preferences store is not imported by Settings (K5)', () => {
    for (const file of [...feature, 'src/services/settingsApi.js']) expect(code(file), file).not.toMatch(/usePreferencesStore/);
  });

  it('the route is registered once, and the Community profile route is unchanged', () => {
    const routes = read('src/app/routes.jsx');
    expect(routes.match(/path="settings"/g)).toHaveLength(1);
    expect(routes).toMatch(/path="settings" element=\{<SettingsRoute \/>\}/);
    expect(routes).toMatch(/path="profile" element=\{<MyProfileRoute \/>\}/);
  });

  it('server text is drawn as text: no dangerouslySetInnerHTML, no raw server message', () => {
    for (const file of feature) {
      expect(code(file), file).not.toMatch(/dangerouslySetInnerHTML|innerHTML|\.message\b/);
    }
  });
});
