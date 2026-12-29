import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../../../auth';
import { apiRequest } from '../../../api';
import { BrandHeader } from '../../../components/BrandHeader';
import { colors, styles } from '../../../ui';

const platforms = [
  ['tiktok', 'TikTok'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'],
  ['kick', 'Kick'], ['gosh', 'Gosh'], ['twitch', 'Twitch'], ['discord', 'Discord'], ['x', 'X'],
] as const;

function networkUrl(platform: string, value: string): string | null {
  const clean = value.trim();
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  const handle = clean.replace(/^@/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  const paths: Record<string, string> = { tiktok: `https://www.tiktok.com/@${handle}`, facebook: `https://facebook.com/${handle}`, instagram: `https://instagram.com/${handle}`, youtube: `https://youtube.com/@${handle}`, kick: `https://kick.com/${handle}`, gosh: `https://gosh.com/${handle}`, twitch: `https://twitch.tv/${handle}`, discord: `https://discord.com/users/${handle}`, x: `https://x.com/${handle}` };
  return paths[platform] ?? null;
}

export default function RedesScreen() {
  const { token } = useAuth();
  const [players, setPlayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try { setPlayers((await apiRequest('/networks', token)).players ?? []); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron cargar las redes'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return <View style={styles.safe}><BrandHeader showCaptureSettings /><ScrollView style={styles.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} contentContainerStyle={[styles.content, { paddingTop: 18 }]}>
    <Text style={styles.eyebrow}>COMUNIDAD</Text><Text style={styles.title}>Redes de jugadores</Text><Text style={styles.muted}>Perfiles que eligieron compartir sus redes con el clan.</Text>
    {!!error && <View style={styles.error}><Text style={{ color: colors.red }}>{error}</Text></View>}
    <View style={[styles.filterBar, { marginTop: 18 }]}><Text style={styles.filterLabel}>JUGADORES CON REDES COMPARTIDAS</Text><Text style={styles.period}>{players.length} jugadores</Text></View>
    {loading ? <ActivityIndicator color={colors.navy} style={{ marginTop: 30 }} /> : players.length === 0 ? <View style={styles.card}><Text style={styles.empty}>No hay jugadores con redes compartidas.</Text></View> : players.map(player => {
      const networks = player.networks ?? {};
      return <View key={player.id} style={styles.networkCard}>
        <View style={styles.networkIdentity}><Text style={styles.networkName}>{player.name}</Text><Text style={styles.networkNick}>{player.game_name || 'Sin nick'}</Text><Text style={styles.networkRoster}>{player.roster_name || 'Sin roster'}</Text></View>
        <View style={styles.networkGrid}>{platforms.map(([key, label]) => { const value = Array.isArray(networks) ? networks.find((item: string) => item.toLowerCase().includes(label.toLowerCase())) : networks[key]; const url = value ? networkUrl(key, String(value)) : null; return <View key={key} style={styles.networkItem}><Text style={styles.networkLabel}>{label}</Text>{url ? <Pressable onPress={() => void Linking.openURL(url)} accessibilityRole="link"><Text numberOfLines={1} style={[styles.networkValue, styles.networkLink]}>{value}</Text></Pressable> : <Text style={[styles.networkValue, { color: '#AAA6B9' }]}>—</Text>}</View>; })}</View>
      </View>;
    })}
  </ScrollView></View>;
}
