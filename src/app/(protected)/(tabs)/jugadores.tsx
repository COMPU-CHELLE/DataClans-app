import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../../../auth';
import { apiRequest } from '../../../api';
import { BrandHeader } from '../../../components/BrandHeader';
import { OptionPicker } from '../../../components/OptionPicker';
import { colors, styles } from '../../../ui';

type Draft = { name: string; game_name: string; uid: string; whatsapp_number: string; roster_id: string; active: boolean };
const emptyDraft: Draft = { name: '', game_name: '', uid: '', whatsapp_number: '', roster_id: '', active: true };

export default function JugadoresScreen() {
  const { token } = useAuth();
  const [state, setState] = useState<any>();
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const load = useCallback(async () => { if (!token) return; setLoading(true); try { setState((await apiRequest('/state', token)).state); } catch (e) { Alert.alert('No se pudo cargar', e instanceof Error ? e.message : 'Error'); } finally { setLoading(false); } }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) { setDraft(old => ({ ...old, [key]: value })); }
  function startCreate() { setEditingId(''); setDraft(emptyDraft); setFormOpen(value => !value); }
  function startEdit(player: any) { setEditingId(player.id); setDraft({ name: player.n ?? player.name ?? '', game_name: player.game_name ?? player.g ?? '', uid: player.uid ?? '', whatsapp_number: player.whatsapp_number ?? '', roster_id: player.r ?? '', active: player.e !== false && player.e !== 0 }); setFormOpen(true); }
  async function save() {
    if (!token || !draft.name.trim()) return;
    const payload = { name: draft.name.trim(), game_name: draft.game_name.trim() || null, uid: draft.uid.trim() || null, whatsapp_number: draft.whatsapp_number.trim() || null, roster_id: draft.roster_id || null, ...(editingId ? { active: draft.active } : {}) };
    try { await apiRequest(editingId ? `/manager/players/${editingId}` : '/manager/players', token, { method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(payload) }); Alert.alert('Guardado', editingId ? 'Jugador actualizado.' : 'Jugador registrado.'); setEditingId(''); setDraft(emptyDraft); setFormOpen(false); await load(); } catch (e) { Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo guardar'); }
  }

  return <View style={styles.safe}><BrandHeader showCaptureSettings /><ScrollView style={styles.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>MANAGER</Text><Text style={styles.title}>Jugadores</Text><Text style={styles.muted}>El nombre de cuenta y el nick del juego son campos distintos.</Text>
    <Pressable onPress={startCreate} style={[styles.buttonOutline, { marginTop: 18, alignItems: 'center' }]}><Text style={styles.buttonOutlineText}>{formOpen && !editingId ? 'Ocultar registro' : '＋ Registrar jugador'}</Text></Pressable>
    {formOpen && <View style={styles.card}><Text style={styles.sectionTitle}>{editingId ? 'Editar jugador' : 'Registrar jugador'}</Text><TextInput value={draft.name} onChangeText={value => setField('name', value)} style={styles.input} placeholder="Nombre real" placeholderTextColor={colors.muted} /><TextInput value={draft.game_name} onChangeText={value => setField('game_name', value)} style={[styles.input, { marginTop: 10 }]} placeholder="Nick en el juego" placeholderTextColor={colors.muted} /><TextInput value={draft.uid} onChangeText={value => setField('uid', value)} style={[styles.input, { marginTop: 10 }]} placeholder="UID" placeholderTextColor={colors.muted} /><TextInput value={draft.whatsapp_number} onChangeText={value => setField('whatsapp_number', value)} keyboardType="phone-pad" style={[styles.input, { marginTop: 10 }]} placeholder="WhatsApp +57..." placeholderTextColor={colors.muted} /><OptionPicker label="Roster" value={draft.roster_id} options={[{ value: '', label: 'Sin roster' }, ...(state?.R ?? []).map((item: any) => ({ value: item.id, label: item.n }))]} onChange={value => setField('roster_id', value)} placeholder="Sin roster" />{editingId && <View style={styles.row}><Text style={styles.muted}>Jugador activo</Text><Switch value={draft.active} onValueChange={value => setField('active', value)} trackColor={{ false: colors.border, true: colors.blue }} /></View>}<View style={styles.formActions}><Pressable disabled={!draft.name.trim()} onPress={() => void save()} style={[styles.button, { flex: 1 }, !draft.name.trim() && { opacity: 0.5 }]}><Text style={styles.buttonText}>{editingId ? 'Guardar cambios' : 'Agregar jugador'}</Text></Pressable><Pressable onPress={() => { setEditingId(''); setDraft(emptyDraft); setFormOpen(false); }} style={[styles.buttonOutline, { flex: 1, alignItems: 'center', marginTop: 18 }]}><Text style={styles.buttonOutlineText}>Cancelar</Text></Pressable></View></View>}
    <View style={styles.card}><Text style={styles.sectionTitle}>Lista de jugadores · {(state?.J ?? []).length}</Text>{loading ? <ActivityIndicator color={colors.navy} /> : (state?.J ?? []).map((player: any) => <View key={player.id} style={styles.playerRow}><View style={{ flex: 1 }}><Text style={styles.playerName}>{player.n ?? player.name}</Text><Text style={styles.muted}>{player.game_name || player.g || 'Sin nick'} · {player.uid || 'Sin UID'}</Text><Text style={styles.playerRoster}>{(state?.R ?? []).find((roster: any) => roster.id === player.r)?.n ?? 'Sin roster'}</Text></View><View style={{ alignItems: 'flex-end', gap: 7 }}><Text style={[styles.statusPill, { color: player.e === false || player.e === 0 ? colors.red : colors.green }]}>{player.e === false || player.e === 0 ? 'Inactivo' : 'Activo'}</Text><Pressable onPress={() => startEdit(player)} style={styles.smallButtonOutline}><Text style={styles.smallButtonOutlineText}>Editar</Text></Pressable></View></View>)}</View>
  </ScrollView></View>;
}
