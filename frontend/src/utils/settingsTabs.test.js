// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseSettingsTab, settingsTabSearch } from './settingsTabs.js';

describe('the Settings tab in the address', () => {
  it('no parameter is Profil; the three known tabs are accepted; anything else is ignored and reported', () => {
    expect(parseSettingsTab(new URLSearchParams(''))).toEqual({ tab: 'profile', invalidTab: false });
    expect(parseSettingsTab(new URLSearchParams('tab=devices'))).toEqual({ tab: 'devices', invalidTab: false });
    expect(parseSettingsTab(new URLSearchParams('tab=notifications'))).toEqual({ tab: 'notifications', invalidTab: false });
    expect(parseSettingsTab(new URLSearchParams('tab=profile'))).toEqual({ tab: 'profile', invalidTab: false });
    for (const raw of ['billing', 'DEVICES', '', '../x', 'devices%20', '<script>']) expect(parseSettingsTab(new URLSearchParams({ tab: raw }))).toEqual({ tab: 'profile', invalidTab: true });
  });
  it('the search for a tab has no parameter for Profil and none for an unknown tab', () => {
    expect(settingsTabSearch('profile')).toEqual({});
    expect(settingsTabSearch('devices')).toEqual({ tab: 'devices' });
    expect(settingsTabSearch('nope')).toEqual({});
  });
});
