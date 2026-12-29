import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../../ui';
import { useAuth } from '../../../auth';

const playerDestinations = [
  { name: 'index', title: 'Inicio', mark: 'IN' },
  { name: 'asistencia', title: 'Asistencia', mark: 'AS' },
  { name: 'redes', title: 'Redes', mark: 'RE' },
];
const managerDestinations = [
  { name: 'index', title: 'Inicio', mark: 'IN' },
  { name: 'roster', title: 'Roster', mark: 'RO' },
  { name: 'jugadores', title: 'Jugadores', mark: 'JU' },
  { name: 'asistencia', title: 'Asistencia', mark: 'AS' },
  { name: 'redes', title: 'Redes', mark: 'RE' },
];

export default function AppLayout() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const destinations = session?.usuario?.role === 'manager' || session?.usuario?.role === 'admin' ? managerDestinations : playerDestinations;
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.border, height: 68 + insets.bottom, paddingTop: 7, paddingBottom: Math.max(7, insets.bottom) },
    tabBarActiveTintColor: colors.white,
    tabBarInactiveTintColor: colors.muted,
    tabBarLabelStyle: { fontSize: 9, fontWeight: '700', marginTop: 1 },
  }}>
    {destinations.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{
      title: tab.title,
      tabBarIcon: ({ focused }) => <View style={{ width: 28, height: 25, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.navy : 'transparent', borderBottomWidth: focused ? 2 : 0, borderBottomColor: colors.orange }}><Text style={{ color: focused ? colors.white : colors.muted, fontSize: 9, fontWeight: '900' }}>{tab.mark}</Text></View>,
    }} />)}
  </Tabs>;
}
