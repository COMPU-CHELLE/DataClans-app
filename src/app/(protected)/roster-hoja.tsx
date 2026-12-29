import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../auth';
import { apiRequest } from '../../api';
import { uploadManualCapture } from '../../capture-api';
import { BrandHeader } from '../../components/BrandHeader';
import { OptionPicker } from '../../components/OptionPicker';
import { colors, styles } from '../../ui';

const slots = ['7S1', '7S2', '8S1', '8S2', '9S1', '9S2', '10S1', '10S2'];
const hours = [7, 8, 9, 10];
function isoWeek(dateText: string) { const date = new Date(`${dateText}T12:00:00`); const day = date.getDay() || 7; date.setDate(date.getDate() + 4 - day); const yearStart = new Date(date.getFullYear(), 0, 1); return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7); }
function today() { return new Date().toISOString().slice(0, 10); }

export default function RosterSheetScreen() {
  const router = useRouter();
  const { rosterId } = useLocalSearchParams<{ rosterId?: string }>();
  const { token } = useAuth();
  const [snapshot, setSnapshot] = useState<any>();
  const [selectedRoster, setSelectedRoster] = useState(String(rosterId ?? ''));
  const [selectedYear, setSelectedYear] = useState(''); const [selectedMonth, setSelectedMonth] = useState(''); const [selectedWeek, setSelectedWeek] = useState('');
  const [loading, setLoading] = useState(true); const [savingDay, setSavingDay] = useState(''); const [uploading, setUploading] = useState(false);
  const [manualDate, setManualDate] = useState(today()); const [manualHour, setManualHour] = useState('7'); const [manualRoom, setManualRoom] = useState('1'); const [manualPosition, setManualPosition] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const load = useCallback(async () => { if (!token) return; setLoading(true); try { const response = await apiRequest('/state', token); setSnapshot(response); if (!selectedRoster) setSelectedRoster(response.state?.R?.[0]?.id ?? ''); } catch (e) { Alert.alert('No se pudo cargar', e instanceof Error ? e.message : 'Error'); } finally { setLoading(false); } }, [token, selectedRoster]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const data = useMemo(() => {
    const state = snapshot?.state ?? {};
    const roster = (state.R ?? []).find((item: any) => item.id === selectedRoster) ?? state.R?.[0];
    const players = (state.J ?? []).filter((item: any) => item.r === roster?.id && item.e !== false && item.e !== 0);
    const captures = state.C?.[roster?.id] ?? {};
    const dates = Object.keys(captures).sort();
    const fallbackYear = String(state.cfg?.y ?? dates.at(-1)?.slice(0, 4) ?? new Date().getFullYear());
    const fallbackMonth = String(state.cfg?.m ?? Number(dates.at(-1)?.slice(5, 7) ?? new Date().getMonth() + 1));
    const year = selectedYear || fallbackYear; const month = selectedMonth || fallbackMonth;
    const filteredDates = dates.filter(date => date.startsWith(`${year}-${String(month).padStart(2, '0')}-`) && (!selectedWeek || String(isoWeek(date)) === selectedWeek));
    const dayRows = filteredDates.map(date => ({ date, day: captures[date] ?? { s: {}, a: [] } }));
    const slotKills = slots.map(slot => dayRows.reduce((total, row) => total + Object.values(row.day?.s?.[slot]?.k ?? {}).reduce((sum: number, value: any) => sum + Number(value ?? 0), 0), 0));
    const monthKills = dayRows.reduce((total: number, row: any) => total + Object.values(row.day?.s ?? {}).reduce((dayTotal: number, entry: any) => dayTotal + Object.values(entry?.k ?? {}).reduce((sum: number, value: any) => sum + Number(value ?? 0), 0), 0), 0);
    return { state, roster, players, captures, dates, dayRows, slotKills, monthKills, year, month };
  }, [snapshot, selectedRoster, selectedYear, selectedMonth, selectedWeek]);

  const years = [...new Set([String(data.state.cfg?.y ?? ''), ...data.dates.map(date => date.slice(0, 4))].filter(Boolean))];
  const months = [...new Set([String(data.state.cfg?.m ?? ''), ...data.dates.filter(date => !selectedYear || date.startsWith(`${selectedYear}-`)).map(date => date.slice(5, 7))].filter(Boolean))];
  const weeks = [...new Set(data.dates.filter(date => (!selectedYear || date.startsWith(`${selectedYear}-`)) && (!selectedMonth || date.slice(5, 7) === String(selectedMonth).padStart(2, '0'))).map(date => String(isoWeek(date))))];

  function draftValue(key: string, fallback: string) { return Object.prototype.hasOwnProperty.call(draft, key) ? draft[key] : fallback; }
  function setDraftValue(key: string, value: string) { setDraft(old => ({ ...old, [key]: value.replace(/[^0-9]/g, '') })); }
  async function saveDay(date: string, day: any) {
    if (!token || !data.roster?.id) return; setSavingDay(date);
    try {
      const values = Object.fromEntries(slots.map(slot => {
        const existing = day?.s?.[slot] ?? {};
        const positionKey = `${date}|${slot}|position`;
        const positionText = draftValue(positionKey, existing.p == null ? '' : String(existing.p));
        const killEntries: [string, number | null][] = data.players.map((player: any) => { const key = `${date}|${slot}|${player.id}`; const fallback = existing.k?.[player.id] == null ? '' : String(existing.k[player.id]); const value = draftValue(key, fallback); return [player.id, value === '' ? null : Number(value)]; });
        const kills = Object.fromEntries(killEntries.filter((entry) => entry[1] !== null));
        return [slot, { position: positionText === '' ? null : Number(positionText), kills }];
      }));
      await apiRequest('/manager/captures/sheet', token, { method: 'PUT', body: JSON.stringify({ roster_id: data.roster.id, played_on: date, slots: values }) });
      setDraft(old => Object.fromEntries(Object.entries(old).filter(([key]) => !key.startsWith(`${date}|`)))); await load(); Alert.alert('Guardado', `Hoja del ${date} actualizada.`);
    } catch (e) { Alert.alert('No se pudo guardar', e instanceof Error ? e.message : 'Error'); } finally { setSavingDay(''); }
  }

  async function uploadResultImage() {
    if (!token || !data.roster?.id) return;
    let ImagePicker: typeof import('expo-image-picker');
    try {
      const pickerModule = await import('expo-image-picker');
      ImagePicker = ((pickerModule as unknown as { default?: typeof import('expo-image-picker') }).default ?? pickerModule) as typeof import('expo-image-picker');
    }
    catch { Alert.alert('Función no disponible', 'Este APK no contiene todavía el módulo nativo para seleccionar imágenes. Instala el APK actualizado y vuelve a intentarlo.'); return; }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permiso requerido', 'Permite acceder a las imágenes para subir la captura de resultados.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.85 });
    if (result.canceled || !result.assets[0]?.uri) return;
    setUploading(true);
    try { await uploadManualCapture(token, result.assets[0].uri, new Date().toISOString(), { roster_id: data.roster.id, played_on: manualDate, hour: Number(manualHour), room: Number(manualRoom), position: manualPosition === '' ? null : Number(manualPosition) }); Alert.alert('Captura guardada', 'La imagen quedó registrada en la hoja de datos para revisión.'); }
    catch (e) { Alert.alert('No se pudo subir', e instanceof Error ? e.message : 'Error'); } finally { setUploading(false); }
  }

  return <View style={styles.safe}><BrandHeader /><ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: 14, paddingBottom: 36 }]}>
    <Pressable onPress={() => router.back()}><Text style={{ color: colors.navy, fontWeight: '800' }}>← Rosters</Text></Pressable>
    {loading && !snapshot ? <ActivityIndicator color={colors.navy} style={{ marginTop: 30 }} /> : <>
      <View style={[styles.card, { marginTop: 12 }]}><Text style={styles.title}>Hoja de datos · {data.roster?.n ?? 'Roster'}</Text><Text style={styles.muted}>{data.players.length} jugadores · filtros y edición como en la web</Text><OptionPicker label="Roster" value={data.roster?.id ?? ''} options={(data.state.R ?? []).map((item: any) => ({ value: item.id, label: item.n }))} onChange={value => { setSelectedRoster(value); setSelectedWeek(''); }} /><View style={styles.filterGrid}><View style={styles.filterHalf}><OptionPicker label="Año" value={selectedYear} options={[{ value: '', label: 'Automático' }, ...years.map(value => ({ value, label: value }))]} onChange={value => { setSelectedYear(value); setSelectedWeek(''); }} /></View><View style={styles.filterHalf}><OptionPicker label="Mes" value={selectedMonth} options={[{ value: '', label: 'Automático' }, ...months.map(value => ({ value, label: new Date(2026, Number(value) - 1, 1).toLocaleDateString('es-CO', { month: 'long' }) }))]} onChange={value => { setSelectedMonth(value); setSelectedWeek(''); }} /></View><View style={styles.filterHalf}><OptionPicker label="Semana" value={selectedWeek} options={[{ value: '', label: 'Todas las semanas' }, ...weeks.map(value => ({ value, label: `Semana ${value}` }))]} onChange={setSelectedWeek} /></View></View><View style={styles.summaryGrid}><View style={styles.summaryBox}><Text style={styles.muted}>Kills del período</Text><Text style={styles.summaryValue}>{data.monthKills}</Text></View><View style={styles.summaryBox}><Text style={styles.muted}>Días mostrados</Text><Text style={styles.summaryValue}>{data.dayRows.length}</Text></View></View></View>
      <View style={styles.card}><Text style={styles.sectionTitle}>Toma de captura</Text><Text style={styles.muted}>Sube aquí la imagen de resultados y asígnala al día, horario, sala y puesto correspondientes.</Text><Text style={styles.label}>Día de la partida</Text><TextInput value={manualDate} onChangeText={setManualDate} style={styles.input} placeholder="AAAA-MM-DD" placeholderTextColor={colors.muted} /><View style={styles.filterGrid}><View style={styles.filterHalf}><OptionPicker label="Horario" value={manualHour} options={hours.map(hour => ({ value: String(hour), label: `${hour}:00 p. m.` }))} onChange={setManualHour} /></View><View style={styles.filterHalf}><OptionPicker label="Sala" value={manualRoom} options={[{ value: '1', label: 'S1' }, { value: '2', label: 'S2' }]} onChange={setManualRoom} /></View></View><Text style={styles.label}>Puesto (opcional)</Text><TextInput value={manualPosition} onChangeText={value => setManualPosition(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" style={styles.input} placeholder="Ej. 1" placeholderTextColor={colors.muted} /><Pressable disabled={uploading} onPress={() => void uploadResultImage()} style={[styles.button, uploading && { opacity: 0.5 }]}><Text style={styles.buttonText}>{uploading ? 'Subiendo...' : '📷 Subir captura de resultados'}</Text></Pressable></View>
      <View style={styles.card}><Text style={styles.sectionTitle}>Estadísticas de horarios</Text><View style={styles.tableHeader}><Text style={[styles.tableCell, { flex: 1.5 }]}>Horario</Text><Text style={styles.tableCell}>Kills</Text><Text style={styles.tableCell}>Puntos</Text></View>{hours.map((hour, index) => <View key={hour} style={styles.tableRow}><Text style={[styles.tableValue, { flex: 1.5 }]}>{hour}:00 p. m.</Text><Text style={styles.tableValue}>{data.slotKills[index * 2] + data.slotKills[index * 2 + 1]}</Text><Text style={styles.tableValue}>{(data.slotKills[index * 2] + data.slotKills[index * 2 + 1]).toFixed(1)}</Text></View>)}</View>
      <View style={styles.sectionBar}><Text style={styles.sectionBarText}>DETALLE DE CAPTURAS · {data.roster?.n ?? ''}</Text></View>
      {data.dayRows.length === 0 ? <View style={styles.card}><Text style={styles.empty}>No hay capturas registradas para los filtros seleccionados.</Text></View> : data.dayRows.map((row: any) => <View key={row.date} style={styles.card}><View style={styles.row}><View><Text style={styles.sectionTitle}>{new Date(`${row.date}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: '2-digit', month: '2-digit' })}</Text><Text style={styles.muted}>Puedes editar kills y puesto, igual que en la hoja web.</Text></View><Pressable disabled={savingDay === row.date} onPress={() => void saveDay(row.date, row.day)} style={[styles.smallButtonOutline, savingDay === row.date && { opacity: 0.5 }]}><Text style={styles.smallButtonOutlineText}>{savingDay === row.date ? 'Guardando' : 'Guardar'}</Text></Pressable></View><ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={{ minWidth: 720 }}><View style={styles.sheetHeader}><Text style={[styles.sheetCell, { width: 125, textAlign: 'left' }]}>Jugador / puesto</Text>{slots.map(slot => <Text key={slot} style={styles.sheetCell}>{slot}</Text>)}<Text style={styles.sheetCell}>Kills</Text></View><View style={styles.sheetRow}><Text style={[styles.sheetValue, { width: 125, textAlign: 'left', fontWeight: '800' }]}>Puesto</Text>{slots.map(slot => <TextInput key={slot} value={draftValue(`${row.date}|${slot}|position`, row.day?.s?.[slot]?.p == null ? '' : String(row.day.s[slot].p))} onChangeText={value => setDraftValue(`${row.date}|${slot}|position`, value)} keyboardType="number-pad" style={[styles.sheetInput, { width: 66 }]} placeholder="—" />)}<Text style={styles.sheetValue}>—</Text></View>{data.players.map((player: any) => { const values = slots.map(slot => Number(row.day?.s?.[slot]?.k?.[player.id] ?? 0)); return <View key={player.id} style={styles.sheetRow}><Text numberOfLines={1} style={[styles.sheetValue, { width: 125, textAlign: 'left', fontWeight: '800' }]}>{player.game_name || player.n}</Text>{slots.map(slot => <TextInput key={`${player.id}-${slot}`} value={draftValue(`${row.date}|${slot}|${player.id}`, row.day?.s?.[slot]?.k?.[player.id] == null ? '' : String(row.day.s[slot].k[player.id]))} onChangeText={value => setDraftValue(`${row.date}|${slot}|${player.id}`, value)} keyboardType="number-pad" style={[styles.sheetInput, { width: 66 }]} placeholder="—" />)}<Text style={[styles.sheetValue, { fontWeight: '900', color: colors.orange }]}>{values.reduce((sum, value) => sum + value, 0)}</Text></View>; })}</View></ScrollView></View>)}
    </>}
  </ScrollView></View>;
}
