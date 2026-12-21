import { useRef } from 'react';
import { SETTINGS_TABS } from '../../utils/settingsTabs.js';
import { DevicesTab, NotificationSettingsTab, ProfileTab } from './SettingsTabs.jsx';

const TABS = Object.freeze({ profile: ProfileTab, devices: DevicesTab, notifications: NotificationSettingsTab });

/**
 * "Pengaturan" (FigCraft s30 Profil, s31 Perangkat & sesi, s32 Notifikasi & izin; Batch 17d): the title and three tabs. The tab is part of the address (`?tab=devices`), so a reload, the back button and a link all open the same tab.
 * The tabs follow the WAI-ARIA tabs pattern: ArrowLeft/ArrowRight/Home/End move and select, only the selected tab is in the Tab order, the panel is named by its tab. It draws and decides nothing about data.
 *
 * @param {{ tab: string, invalidTab?: boolean, onTabChange: (tab: string) => void }} props
 */
export function SettingsPage({ tab, invalidTab = false, onTabChange }) {
  const refs = useRef({});
  const Panel = TABS[tab] ?? ProfileTab;
  const move = (event, index) => {
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % SETTINGS_TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = SETTINGS_TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    const id = SETTINGS_TABS[next].id;
    onTabChange(id);
    refs.current[id]?.focus();
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="mt-2">
        <h1 id="settings-title" tabIndex={-1} className="text-page font-bold text-ink">Pengaturan</h1>
        <p className="mt-1 text-body text-ink-2">Akun, perangkat, dan notifikasi Anda.</p>
      </header>

      {invalidTab ? <p role="status" className="rounded-card bg-warning-soft px-5 py-4 text-label text-warning sm:px-8">Tab pada alamat tidak dikenal, jadi diabaikan. Menampilkan Profil.</p> : null}

      <div role="tablist" aria-label="Bagian pengaturan" className="inline-flex max-w-full flex-wrap self-start rounded-pill bg-disabled">
        {SETTINGS_TABS.map((item, index) => {
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              ref={(node) => { refs.current[item.id] = node; }}
              id={`settings-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="settings-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onTabChange(item.id)}
              onKeyDown={(event) => move(event, index)}
              className={`mo-tint focus-ring min-h-11 rounded-pill px-3 text-label text-ink sm:px-4 ${selected ? 'bg-panel font-bold shadow-card' : ''}`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
        <Panel />
      </div>
    </div>
  );
}
