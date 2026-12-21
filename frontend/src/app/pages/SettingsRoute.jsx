import { useSearchParams } from 'react-router';
import { SettingsPage } from '../../features/settings/SettingsPage.jsx';
import { parseSettingsTab, settingsTabSearch } from '../../utils/settingsTabs.js';

/**
 * Route element of /app/settings (Batch 17d): "Pengaturan" with its three tabs. The tab is part of the address (`?tab=devices`); changing it replaces nothing else. This is ACCOUNT settings; the Community profile stays at
 * /app/profile (MyProfileRoute) and shares no state with it. The route guard has already decided that a signed-in customer is here.
 */
export function SettingsRoute() {
  const [params, setParams] = useSearchParams();
  const { tab, invalidTab } = parseSettingsTab(params);
  return <SettingsPage tab={tab} invalidTab={invalidTab} onTabChange={(next) => setParams(settingsTabSearch(next))} />;
}
