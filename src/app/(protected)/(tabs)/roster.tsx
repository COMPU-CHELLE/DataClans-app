import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../../auth';
import { apiRequest } from '../../../api';
import { BrandHeader } from '../../../components/BrandHeader';
import { colors, styles } from '../../../ui';

export default function RosterScreen() {
  const { token } = useAuth(); const router = useRouter(); const [state, setState] = useState<any>(); const [loading, setLoading] = useState(true); const [name, setName] = useState(''); const [formOpen, setFormOpen] = useState(false); const [editingId, setEditingId] = useState('');
  const load = useCallback(async () => { if (!token) return; setLoading(true); try { setState((await apiRequest('/state', token)).state); } finally { setLoading(false); } }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function save() { if (!token || !name.trim()) return; try { if (editingId) { await apiRequest(`/manager/rosters/${editingId}`, token, { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) }); Alert.alert('Guardado', 'Roster actualizado.'); } else { await apiRequest('/manager/rosters', token, { method: 'POST', body: JSON.stringify({ name: name.trim() }) }); Alert.alert('Guardado', 'Roster creado.'); } setName(''); setEditingId(''); setFormOpen(false); await load(); } catch (e) { Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar'); } }
  function startCreate() { setEditingId(''); setName(''); setFormOpen(value => !value); }
  function startEdit(roster: any) { setEditingId(roster.id); setName(roster.n ?? roster.name ?? ''); setFormOpen(true); }
  return <View style={styles.safe}><BrandHeader showCaptureSettings /><ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>MANAGER</Text><Text style={styles.title}>Roster</Text>
    <Text style={styles.muted}>Hoja de datos y estado general del clan.</Text>
    <Pressable onPress={startCreate} style={[styles.buttonOutline, { marginTop: 18, alignItems: 'center' }]}><Text style={styles.buttonOutlineText}>{formOpen && !editingId ? 'Ocultar creación' : '＋ Crear roster'}</Text></Pressable>
    {formOpen && <View style={styles.card}><Text style={styles.sectionTitle}>{editingId ? 'Editar roster' : 'Crear roster'}</Text><TextInput value={name} onChangeText={setName} style={styles.input} placeholder="Nombre del roster" placeholderTextColor={colors.muted} /><View style={styles.formActions}><Pressable disabled={!name.trim()} onPress={() => void save()} style={[styles.button, { flex: 1 }, !name.trim() && { opacity: 0.5 }]}><Text style={styles.buttonText}>{editingId ? 'Guardar cambios' : 'Crear roster'}</Text></Pressable><Pressable onPress={() => { setEditingId(''); setName(''); setFormOpen(false); }} style={[styles.buttonOutline, { flex: 1, alignItems: 'center', marginTop: 18 }]}><Text style={styles.buttonOutlineText}>Cancelar</Text></Pressable></View></View>}
    <View style={styles.card}><Text style={styles.sectionTitle}>Rosters</Text>{loading ? <ActivityIndicator color={colors.navy} /> : (state?.R ?? []).map((roster: any) => { const active = (state?.J ?? []).filter((p: any) => p.r === roster.id && p.e !== false && p.e !== 0).length; return <View key={roster.id} style={styles.rosterRow}><View style={[styles.rosterColor, { backgroundColor: roster.color || colors.navy }]} /><View style={{ flex: 1 }}><Text style={styles.playerName}>{roster.n ?? roster.name}</Text><Text style={styles.muted}>{active} jugadores activos · Activo</Text></View><View style={{ gap: 6 }}><Pressable onPress={() => startEdit(roster)} style={styles.smallButtonOutline}><Text style={styles.smallButtonOutlineText}>Editar</Text></Pressable><Pressable onPress={() => router.push({ pathname: '/roster-hoja', params: { rosterId: roster.id } })} style={styles.smallButtonOutline}><Text style={styles.smallButtonOutlineText}>Hoja de datos</Text></Pressable></View></View>; })}</View>
  </ScrollView></View>;
}
