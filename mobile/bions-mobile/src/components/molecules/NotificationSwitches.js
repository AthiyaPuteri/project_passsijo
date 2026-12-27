import { Fragment, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { texts } from '../../i18n/texts';
import { updateNotificationPreferences } from '../../services/meService';
import { space, useLanguage } from '../../theme';
import { errorMessage } from '../../utils/errors';
import Loading from '../atoms/Loading';
import Skeleton from '../atoms/Skeleton';
import Divider from './Divider';
import InlineError from './InlineError';
import Notice from './Notice';
import SwitchRow from './SwitchRow';

/** Urutan kategori di layar (frame A9 dimulai dari "Order dan settlement", lalu "Komunitas"). */
const ORDER = ['ORDER', 'SETTLEMENT', 'CASH', 'COMMUNITY', 'RESEARCH', 'SUPPORT', 'ACCOUNT', 'SECURITY', 'MARKETING'];

/**
 * Saklar notifikasi satu saluran (frame A9 "Notifikasi di aplikasi"). Setiap perubahan langsung disimpan
 * (PUT, aman diulang); saklar terkunci sampai server menjawab, lalu daftar dari jawaban server dipakai.
 * Pemberitahuan wajib (`locked`) tidak bisa dimatikan, jadi tidak punya saklar; layarnya menyebutkannya.
 *
 * @param {object} props
 * @param {{ data: import('../../services/meService').NotificationPreference[]|null, error: any, refetch: () => void }} props.query
 * @param {'IN_APP'|'EMAIL'} props.channel
 * @returns {JSX.Element | null}
 */
export default function NotificationSwitches({ query, channel }) {
  useLanguage();
  const [list, setList] = useState(null);
  const [savingKey, setSavingKey] = useState(null);
  const [failure, setFailure] = useState(null);

  useEffect(() => setList(query.data), [query.data]);

  if (!list && query.error) {
    return (
      <View style={styles.padded}>
        <InlineError title={texts.settingsNotifError} error={query.error} onRetry={query.refetch} />
      </View>
    );
  }
  if (!list) {
    return (
      <Loading style={styles.padded}>
        <Skeleton width="70%" height={18} />
      </Loading>
    );
  }

  const rows = list
    .filter((item) => item.channel === channel && !item.locked && (channel === 'IN_APP' || item.deliveryAvailable))
    .sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
  if (!rows.length) return null;

  async function change(item, enabled) {
    if (savingKey) return;
    setSavingKey(item.category);
    setFailure(null);
    try {
      setList(await updateNotificationPreferences([{ category: item.category, channel, enabled }]));
    } catch (error) {
      setFailure(error);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <View>
      {failure ? (
        <View style={styles.padded}>
          <Notice kind="error" title={texts.settingsSaveFailed} body={errorMessage(failure)} />
        </View>
      ) : null}
      {rows.map((item, index) => {
        const needsConsent = item.requiresConsent && !item.consentGiven;
        return (
          <Fragment key={`${item.category}:${item.channel}`}>
            {index > 0 ? <Divider kind="inset" /> : null}
            <SwitchRow
              title={texts.notifCategories[item.category] ?? item.category}
              subtitle={needsConsent ? texts.settingsNeedsConsent : texts.notifCategoryHelp[item.category]}
              value={item.enabled}
              onValueChange={(next) => change(item, next)}
              disabled={savingKey !== null}
            />
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  padded: {
    paddingHorizontal: space.s20,
    paddingVertical: space.s12,
  },
});
