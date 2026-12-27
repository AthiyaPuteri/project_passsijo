import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View } from 'react-native';
import AssistantButton from '../components/molecules/AssistantButton';
import TabBar from '../components/molecules/TabBar';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { texts } from '../i18n/texts';
import CommunityScreen from '../screens/CommunityScreen';
import HomeScreen from '../screens/HomeScreen';
import InvestScreen from '../screens/InvestScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ResearchScreen from '../screens/ResearchScreen';
import { useLanguage } from '../theme';

const Tab = createBottomTabNavigator();

/**
 * Lima tab sesuai desain (bilah tab H1, A6): Beranda · Investasi · Riset · Komunitas · Profil.
 * Fase 2 membuka Riset, Komunitas, dan Profil (keputusan pemilik 17 Des 2026, menggantikan guide §6.1 MVP).
 * Header bawaan dimatikan: setiap layar memakai Screen (label Simulasi di atas header).
 * Pindah tab menggeser isinya sedikit ke arah tab yang dipilih.
 * Tombol asisten mengambang di atas isi kelima tab, seperti di web.
 *
 * @returns {JSX.Element}
 */
export default function MainTabs() {
  useLanguage();
  const isReduced = useReduceMotion();
  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false, animation: isReduced ? 'none' : 'shift' }}
      tabBar={(props) => <TabBar {...props} />}
      screenLayout={({ children, navigation }) => (
        <View style={{ flex: 1 }}>
          {children}
          <AssistantButton onPress={() => navigation.navigate('Assistant')} />
        </View>
      )}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: texts.tabHome, tabBarIconName: 'house' }} />
      <Tab.Screen
        name="Invest"
        component={InvestScreen}
        options={{ title: texts.tabInvest, tabBarIconName: 'chart-line-up' }}
      />
      <Tab.Screen
        name="Research"
        component={ResearchScreen}
        options={{ title: texts.tabResearch, tabBarIconName: 'book-open-text' }}
      />
      <Tab.Screen
        name="Community"
        component={CommunityScreen}
        options={{ title: texts.tabCommunity, tabBarIconName: 'users-three' }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ title: texts.tabProfile, tabBarIconName: 'user-circle' }}
      />
    </Tab.Navigator>
  );
}
