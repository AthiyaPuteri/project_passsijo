import { DevicesPanel } from './DevicesPanel.jsx';
import { NotificationSettingsPanel } from './NotificationSettingsPanel.jsx';
import { ProfilePanel } from './ProfilePanel.jsx';
import { useDeviceManagement } from './useDeviceManagement.js';
import { useAccountProfile, useNotificationSettings } from './useSettingsReads.js';

/** The content of each tab: it reads its own data ONLY while it is the open tab (so the devices are read fresh each time the tab is opened, and nothing is read for a tab nobody looked at) and gives it to the panel. */
export function ProfileTab() {
  return <ProfilePanel section={useAccountProfile()} />;
}

export function DevicesTab() {
  return <DevicesPanel view={useDeviceManagement()} />;
}

export function NotificationSettingsTab() {
  return <NotificationSettingsPanel view={useNotificationSettings()} />;
}
