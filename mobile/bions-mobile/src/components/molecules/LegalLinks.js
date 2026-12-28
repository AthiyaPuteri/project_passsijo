import { View } from 'react-native';
import { useLanguage } from '../../theme';
import { texts } from '../../i18n/texts';
import Button from '../atoms/Button';

/** Dua tautan untuk membaca ketentuan layanan dan kebijakan privasi yang berlaku. */
export default function LegalLinks({ navigation }) {
  useLanguage();
  return (
    <View>
      {['terms', 'privacy'].map((name) => (
        <Button key={name} title={texts.legalTitles[name]} variant="link" onPress={() => navigation.navigate('LegalText', { name })} />
      ))}
    </View>
  );
}
