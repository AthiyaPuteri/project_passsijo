import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import AppText from '../components/atoms/AppText';
import DisplaySettings from '../components/molecules/DisplaySettings';
import Divider from '../components/molecules/Divider';
import InlineError from '../components/molecules/InlineError';
import MenuRow from '../components/molecules/MenuRow';
import Notice from '../components/molecules/Notice';
import NotificationSwitches from '../components/molecules/NotificationSwitches';
import Screen from '../components/molecules/Screen';
import PageIntro from '../components/molecules/PageIntro';
import SectionCard from '../components/molecules/SectionCard';
import SwitchRow from '../components/molecules/SwitchRow';
import { isFirebaseBackend } from '../firebase/config';
import { useDevices, useNotificationPreferences } from '../hooks/useAccountData';
import { useFocusReload } from '../hooks/useFocusReload';
import { useOrderNotices } from '../hooks/useOrderNotices';
import { texts } from '../i18n/texts';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { useUiStore } from '../store/useUiStore';
import { space, useTheme } from '../theme';
import { errorMessage } from '../utils/errors';

/**
 * Pengaturan (frame A9), satu kartu per kelompok. Hanya pengaturan yang benar-benar ada di server; keterbatasan ditulis
 * jujur (notifikasi order di HP baru ada di mode Firebase). Tema, bahasa, ukuran teks, dan Sembunyikan saldo disimpan di akun
 * (PUT /me/preferences), bukan hanya di perangkat. Baris ringkas dan notifikasi order di HP hanya untuk HP ini (useUiStore).
 *
 * @returns {JSX.Element}
 */
export default function SettingsScreen({ navigation }) {
  const { colors } = useTheme();
  const reloadKey = useFocusReload();
  const prefStatus = usePreferencesStore((s) => s.status);
  const hideBalances = usePreferencesStore((s) => s.hideBalances);
  const prefError = usePreferencesStore((s) => s.error);
  const loadPrefs = usePreferencesStore((s) => s.load);
  const saveHideBalances = usePreferencesStore((s) => s.saveHideBalances);
  const compactRows = useUiStore((s) => s.prefs.compactRows);
  const setCompactRows = useUiStore((s) => s.setCompactRows);
  const notif = useNotificationPreferences(reloadKey);
  const devices = useDevices(reloadKey);
  const orderNotices = useOrderNotices();
  const [isSaving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs, reloadKey]);

  async function toggleHide(next) {
    if (isSaving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveHideBalances(next);
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  const hasEmail = (notif.data ?? []).some((item) => item.channel === 'EMAIL' && item.deliveryAvailable && !item.locked);
  const deviceCount = devices.data?.length ?? 0;
  const deviceLine = devices.data
    ? texts.settingsDevicesLine(deviceCount)
    : devices.error
      ? texts.settingsDevicesError
      : texts.loadingShort;

  return (
    <Screen title={texts.menuSettings} onBack={() => navigation.goBack()} fullWidth>
      <PageIntro text={texts.heroSettings} />
      <View style={styles.sections}>
        <SectionCard title={texts.settingsDisplay}>
          <DisplaySettings withTextSize />
          <Divider />
          <SwitchRow
            title={texts.settingsCompactRows}
            subtitle={texts.settingsCompactRowsHelp}
            value={compactRows}
            onValueChange={setCompactRows}
          />
          <Divider kind="inset" />
          {prefStatus === 'error' ? (
            <View style={styles.padded}>
              <InlineError title={texts.settingsPrefsError} error={prefError} onRetry={loadPrefs} />
            </View>
          ) : (
            <SwitchRow
              title={texts.settingsHideBalance}
              subtitle={texts.settingsHideBalanceHelp}
              value={hideBalances}
              onValueChange={toggleHide}
              disabled={isSaving || prefStatus !== 'ready'}
            />
          )}
          {saveError ? (
            <View style={styles.padded}>
              <Notice kind="error" title={texts.settingsSaveFailed} body={errorMessage(saveError)} />
            </View>
          ) : null}
        </SectionCard>

        <SectionCard title={texts.settingsInApp}>
          <NotificationSwitches query={notif} channel="IN_APP" />
          <Divider kind="inset" />
          <SwitchRow
            title={texts.orderNotices}
            subtitle={isFirebaseBackend ? texts.orderNoticesHelp : texts.orderNoticesUnavailable}
            value={isFirebaseBackend && orderNotices.isOn}
            onValueChange={orderNotices.toggle}
            disabled={!isFirebaseBackend}
          />
          {isFirebaseBackend && orderNotices.isBlocked ? (
            <View style={styles.padded}>
              <Notice
                kind="warning"
                title={texts.orderNoticesBlocked}
                action={{ label: texts.openPhoneSettings, onPress: () => Linking.openSettings() }}
              />
            </View>
          ) : null}
          {notif.data?.some((item) => item.locked) ? (
            <View style={styles.padded}>
              <AppText variant="caption" color={colors.ink3}>
                {texts.settingsLocked}
              </AppText>
            </View>
          ) : null}
        </SectionCard>

        {hasEmail ? (
          <SectionCard title={texts.settingsEmail}>
            <NotificationSwitches query={notif} channel="EMAIL" />
          </SectionCard>
        ) : null}

        <SectionCard title={texts.settingsSecurity}>
          <MenuRow
            icon="device-mobile"
            title={texts.settingsDevices}
            subtitle={deviceLine}
            onPress={() => navigation.navigate('Devices')}
          />
          <Divider kind="inset" />
          <MenuRow
            icon="pencil-simple"
            title={texts.settingsPassword}
            onPress={() => navigation.navigate('ChangePassword')}
          />
        </SectionCard>

        <SectionCard title={texts.settingsPrivacy}>
          <MenuRow
            icon="shield-check"
            title={texts.menuConsents}
            subtitle={texts.settingsConsentsSub}
            onPress={() => navigation.navigate('Consents')}
          />
        </SectionCard>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: space.s12,
    paddingTop: space.s12,
  },
  padded: {
    paddingHorizontal: space.s20,
    paddingVertical: space.s12,
  },
});
