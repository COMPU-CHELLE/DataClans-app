import { Image, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import { colors, styles } from '../ui';

export function BrandHeader({ centered = false, onSignOut, showCaptureSettings = false }: { centered?: boolean; onSignOut?: () => void; showCaptureSettings?: boolean }) {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const router = useRouter();

  return (
    <View style={[styles.header, {
      paddingTop: Math.max(8, insets.top + 4),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: centered ? 'center' : 'space-between',
    }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
        <Image source={require('../../assets/mythic-shadows-icon.jpg')} resizeMode="cover" style={{ width: 38, height: 38, borderRadius: 8 }} />
        {centered ? (
          <View style={{ marginLeft: 8 }}>
            <Text style={{ color: colors.navy, fontWeight: '900', fontSize: 16, letterSpacing: 0.5 }}>MYTHIC SHADOWS</Text>
            <Text style={{ color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: 1 }}>CONTROL RENDIMIENTO</Text>
          </View>
        ) : (
          <View style={{ marginLeft: 9, flexShrink: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.navy, fontWeight: '900', fontSize: 15, letterSpacing: 0.4 }}>
              MYTHIC SHADOWS
            </Text>
            <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 10, fontWeight: '600', marginTop: 2 }}>CONTROL RENDIMIENTO</Text>
          </View>
        )}
      </View>
      {!centered && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 8 }}>
        {showCaptureSettings && <Pressable accessibilityRole="button" accessibilityLabel="Configuración y perfil" onPress={() => router.push('/(protected)/perfil')} style={{ backgroundColor: '#EEEAFB', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 }}><Text style={{ color: colors.navy, fontSize: 17, fontWeight: '800', lineHeight: 18 }}>⚙</Text></Pressable>}
        {onSignOut && <Pressable accessibilityRole="button" accessibilityLabel="Salir de la sesión" onPress={onSignOut} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#EEEAFB', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 }}><Text style={{ color: colors.navy, fontSize: 17, fontWeight: '800', lineHeight: 18 }}>↪</Text><Text style={{ color: colors.navy, fontWeight: '800', fontSize: 10, letterSpacing: 0.8 }}>SALIR</Text></Pressable>}
      </View>}
    </View>
  );
}
