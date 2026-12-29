import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../auth';
import { apiRequest, API_BASE_URL } from '../../api';
import { BrandHeader } from '../../components/BrandHeader';
import { styles } from '../../ui';

export default function ManagerCapturesScreen() {
  const router = useRouter(); const { token } = useAuth(); const [captures, setCaptures] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [selected, setSelected] = useState<number | null>(null);
  const load = useCallback(async () => { if (!token) return; setLoading(true); try { setCaptures((await apiRequest('/manager/captures', token)).data ?? []); } catch (e) { Alert.alert('Error', e instanceof Error ? e.message : 'No se pudieron cargar'); } finally { setLoading(false); } }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return <View style={styles.safe}><BrandHeader /><ScrollView style={styles.page} contentContainerStyle={styles.content}><Pressable onPress={() => router.back()}><Text style={{ color: '#2563EB', fontWeight: '800' }}>← Volver</Text></Pressable><Text style={styles.eyebrow}>MANAGER</Text><Text style={styles.title}>Capturas recibidas</Text><Text style={styles.muted}>Revisa las capturas autorizadas por los jugadores.</Text>{loading ? <ActivityIndicator style={{ marginTop: 30 }} /> : captures.length === 0 ? <Text style={styles.empty}>No hay capturas recibidas.</Text> : captures.map(capture => <View key={capture.id} style={styles.card}><Text style={{ fontWeight: '800' }}>{capture.username} · {new Date(capture.captured_at).toLocaleString()}</Text><Text style={styles.muted}>{Math.round(Number(capture.size_bytes ?? 0) / 1024)} KB</Text>{selected === capture.id && <Image source={{ uri: `${API_BASE_URL}/manager/captures/${capture.id}`, headers: { Authorization: `Bearer ${token}` } }} style={{ width: '100%', height: 360, marginTop: 12, borderRadius: 10 }} resizeMode="contain" />}<Pressable onPress={() => setSelected(selected === capture.id ? null : capture.id)} style={styles.button}><Text style={styles.buttonText}>{selected === capture.id ? 'Ocultar' : 'Ver captura'}</Text></Pressable></View>)}</ScrollView></View>;
}
