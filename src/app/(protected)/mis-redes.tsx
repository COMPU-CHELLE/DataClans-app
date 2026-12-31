import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../auth';
import { apiRequest } from '../../api';
import { BrandHeader } from '../../components/BrandHeader';
import { colors, styles } from '../../ui';

const labels: Record<string, string> = {
  instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube',
  twitch: 'Twitch', kick: 'Kick', gosh: 'Gosh', discord: 'Discord', x: 'X',
};

type NetworksData = {
  playerName: string;
  gameName?: string | null;
  socials: Record<string, string>;
  shareSocials: boolean;
  networks: string[];
};

export default function MyNetworksScreen() {
  const router = useRouter();
  const { token, signOut } = useAuth();
  const [data, setData] = useState<NetworksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try {
      const response = await apiRequest('/my-networks', token);
      setData(response.data as NetworksData);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudieron cargar tus redes.';
      setError(message);
    } finally { setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const updateSocial = (network: string, value: string) => {
    setData(current => current ? { ...current, socials: { ...current.socials, [network]: value } } : current);
  };

  const save = async () => {
    if (!token || !data) return;
    setSaving(true);
    try {
      const response = await apiRequest('/my-networks', token, {
        method: 'PUT',
        body: JSON.stringify({ socials: data.socials, share_socials: data.shareSocials }),
      });
      setData(response.data as NetworksData);
      Alert.alert('Redes actualizadas', 'Tus redes se guardaron correctamente.');
    } catch (cause) {
      Alert.alert('No se pudo guardar', cause instanceof Error ? cause.message : 'Revisa los datos e inténtalo de nuevo.');
    } finally { setSaving(false); }
  };

  return <View style={styles.safe}>
    <BrandHeader onSignOut={() => { void signOut(); }} />
    <ScrollView style={styles.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} contentContainerStyle={[styles.content, { paddingTop: 16, paddingBottom: 36 }]}>
      <Pressable onPress={() => router.back()}><Text style={{ color: colors.navy, fontWeight: '800' }}>← Volver</Text></Pressable>
      <Text style={styles.eyebrow}>CUENTA</Text>
      <Text style={styles.title}>Mis redes</Text>
      <Text style={styles.muted}>{data?.playerName ?? 'Jugador'}{data?.gameName ? ` · ${data.gameName}` : ''}</Text>
      {!!error && <View style={styles.error}><Text style={{ color: colors.red }}>{error}</Text></View>}
      {loading && !data ? <ActivityIndicator color={colors.navy} style={{ marginTop: 30 }} /> : data && <View style={[styles.card, { marginTop: 16 }]}>
        <View style={[styles.row, { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 16 }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.moduleTitle}>Compartir mis redes</Text>
            <Text style={styles.muted}>Si activas esta opción, aparecerán en la vista de redes del clan.</Text>
          </View>
          <Switch value={data.shareSocials} onValueChange={value => setData(current => current ? { ...current, shareSocials: value } : current)} trackColor={{ false: colors.border, true: colors.blue }} thumbColor={colors.white} />
        </View>
        <View style={styles.filterGrid}>
          {(data.networks?.length ? data.networks : Object.keys(labels)).map(network => <View key={network} style={styles.filterHalf}>
            <Text style={styles.label}>{labels[network] ?? network}</Text>
            <TextInput value={data.socials?.[network] ?? ''} onChangeText={value => updateSocial(network, value)} maxLength={160} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder="Usuario o enlace" placeholderTextColor={colors.muted} />
          </View>)}
        </View>
        <Pressable disabled={saving} onPress={() => { void save(); }} style={[styles.button, saving && { opacity: 0.5 }]}><Text style={styles.buttonText}>{saving ? 'Guardando...' : 'Guardar mis redes'}</Text></Pressable>
      </View>}
    </ScrollView>
  </View>;
}
