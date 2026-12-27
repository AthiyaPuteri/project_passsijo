import { useContext } from 'react';
import { useT } from '../../i18n/index.js';
import { IconButton } from '../atoms/IconButton.jsx';
import { COMPONENT_MESSAGES } from '../messages.js';
import { MoneyPrivacyContext } from '../moneyPrivacy.js';

/** The eye button that hides or shows every balance of the page (molecule). The eye is open while they can be read, as in the mobile app. Draws nothing on a page that can not hide them. */
export function BalanceToggle() {
  const t = useT(COMPONENT_MESSAGES);
  const privacy = useContext(MoneyPrivacyContext);
  if (!privacy) return null;
  const { hidden, toggle } = privacy;
  return <IconButton icon={hidden ? 'visibility-off' : 'visibility'} size={20} tip={null} label={t(hidden ? 'balance.show' : 'balance.hide')} onClick={toggle} className="-my-3 -mr-3" />;
}
