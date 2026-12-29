import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '../../../auth';
import { apiRequest } from '../../../api';
import { getCaptureSettings } from '../../../capture-api';
import { isScreenCaptureRunning } from '../../../native-capture';
import { BrandHeader } from '../../../components/BrandHeader';
import { colors, styles } from '../../../ui';

type Row = { y?: number; m?: number; r?: string; ri?: string; part?: number; k?: number; pts?: number; t?: number[] };
function sum(rows: Row[], field: keyof Row) { return rows.reduce((total, row) => total + Number(row[field] ?? 0), 0); }

export default function Dashboard() {
  const router = useRouter();
  const { session, token, signOut } = useAuth();
  const manager = session?.usuario?.role === 'manager' || session?.usuario?.role === 'admin';
  const [snapshot, setSnapshot] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      const promptKey = 'mythicshadows.special-permission-prompt.v1';
      try {
        if (await SecureStore.getItemAsync(promptKey)) return;
        const settings = await getCaptureSettings(token);
        const running = settings.enabled ? await isScreenCaptureRunning() : false;
        if (settings.enabled && running || cancelled) return;
        await SecureStore.setItemAsync(promptKey, 'shown');
        Alert.alert(
          'Permiso especial',
          'Mythic Shadows solicita autorización para la captura de imágenes. Puedes autorizarla ahora o hacerlo después desde Configuración y perfil.',
          [
            { text: 'Ahora no', style: 'cancel' },
            { text: 'Autorizar permiso', onPress: () => router.push('/(protected)/perfil?authorize=1') },
          ],
        );
      } catch { /* The permission can still be enabled manually from the profile. */ }
    })();
    return () => { cancelled = true; };
  }, [router, token]);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try { setSnapshot(await apiRequest('/state', token)); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar el estado'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const view = useMemo(() => {
    const state = snapshot?.state ?? {};
    const history = snapshot?.history ?? {};
    const year = Number(state.cfg?.y ?? new Date().getFullYear());
    const month = Number(state.cfg?.m ?? new Date().getMonth() + 1);
    const historicRows = (history.R ?? []).filter((row: Row) => Number(row.y) === year && Number(row.m) === month);
    const source: Row[] = historicRows.length ? historicRows : (history.R ?? []);
    const grouped = new Map<string, Row>();
    source.forEach((row: Row) => {
      const key = String(row.ri ?? row.r ?? 'roster');
      const old = grouped.get(key) ?? { r: row.r, ri: row.ri, part: 0, k: 0, pts: 0, t: [0, 0, 0, 0] };
      old.part = Number(old.part) + Number(row.part ?? 0); old.k = Number(old.k) + Number(row.k ?? 0); old.pts = Number(old.pts) + Number(row.pts ?? 0);
      old.t = (old.t ?? [0, 0, 0, 0]).map((value, index) => value + Number(row.t?.[index] ?? 0));
      grouped.set(key, old);
    });
    const rosterRows: Row[] = ((grouped.size ? [...grouped.values()] : (state.LR ?? [])) as Row[]).sort((a: Row, b: Row) => Number(b.pts) - Number(a.pts));
    const players = (state.J ?? []).filter((player: any) => player.e !== false && player.e !== 0);
    const playerSource = (history.P ?? []).filter((row: any) => Number(row.y) === year && Number(row.m) === month);
    const playerGrouped = new Map<string, any>();
    playerSource.forEach((row: any) => { const key = String(row.pi ?? row.j); const old = playerGrouped.get(key) ?? { j: row.j, r: row.r, k: 0, pa: 0, pts: 0 }; old.k += Number(row.k ?? 0); old.pa += Number(row.pa ?? 0); old.pts += Number(row.pts ?? 0); playerGrouped.set(key, old); });
    return { year, month, rosters: state.R ?? [], players, rosterRows, playerRows: [...playerGrouped.values()].sort((a, b) => b.k - a.k) };
  }, [snapshot]);
  const totals = { matches: sum(view.rosterRows, 'part'), kills: sum(view.rosterRows, 'k'), points: sum(view.rosterRows, 'pts'), tops: view.rosterRows.reduce((total: number, row: Row) => total + Number(row.t?.[0] ?? 0), 0) };
  const monthLabel = new Date(view.year, view.month - 1, 1).toLocaleDateString('es-CO', { month: 'long' });
  const bestPoints = [...view.rosterRows].sort((a, b) => Number(b.pts) - Number(a.pts))[0];

  return <View style={styles.safe}>
    <BrandHeader showCaptureSettings onSignOut={() => { void signOut(); }} />
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: 18, paddingBottom: 30 }]} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}>
      <Text style={styles.eyebrow}>MYTHIC SHADOWS · {manager ? 'MANAGER' : 'JUGADOR'}</Text>
      <Text style={styles.title}>Hola, {session?.usuario?.nombre ?? 'Usuario'}</Text>
      <Text style={styles.muted}>Panel principal · {monthLabel} {view.year}</Text>
      {!!error && <View style={styles.error}><Text style={{ color: colors.red }}>{error}</Text></View>}
      {loading && !snapshot ? <ActivityIndicator color={colors.navy} style={{ marginTop: 30 }} /> : <>
        <View style={styles.filterBar}><Text style={styles.filterLabel}>PERÍODO DE CAPTURA</Text><Text style={styles.period}>{monthLabel} {view.year}</Text></View>
        <View style={styles.metricGrid}>{[[manager ? view.rosters.length : view.rosterRows.length, 'ROSTERS'], [view.players.length, 'JUGADORES ACTIVOS'], [totals.matches, 'PARTIDAS'], [totals.kills, 'KILLS'], [totals.tops, 'TOPS'], [totals.points.toFixed(0), 'PUNTOS']].map(([value, label], index) => <View key={String(label)} style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, index === 3 || index === 4 ? { color: colors.orange } : index === 5 ? { color: colors.blue } : undefined]}>{value}</Text></View>)}</View>
        <View style={styles.highlightGrid}>{[['SQUAD CON MÁS KILLS', view.rosterRows[0]?.r ?? '—', `${view.rosterRows[0]?.k ?? 0} KILLS`], ['SQUAD CON MÁS PUNTOS', bestPoints?.r ?? '—', `${bestPoints?.pts ?? 0} PUNTOS`], ['JUGADOR CON MÁS KILLS', view.playerRows[0]?.j ?? '—', `${view.playerRows[0]?.k ?? 0} KILLS`]].map(item => <View key={item[0]} style={styles.highlight}><Text style={styles.highlightLabel}>{item[0]}</Text><Text style={styles.highlightTitle}>{item[1]}</Text><Text style={styles.highlightValue}>{item[2]}</Text></View>)}</View>
        <View style={styles.sectionBar}><Text style={styles.sectionBarText}>RANKING GENERAL DE ROSTERS · PUNTOS › TOPS › KILLS</Text></View>
        <View style={styles.tableCard}><View style={styles.tableHeader}><Text style={[styles.tableCell, { width: 32 }]}>#</Text><Text style={[styles.tableCell, { flex: 1.5 }]}>Roster</Text><Text style={styles.tableCell}>Part.</Text><Text style={styles.tableCell}>Kills</Text><Text style={styles.tableCell}>Tops</Text><Text style={styles.tableCell}>Puntos</Text></View>{view.rosterRows.length === 0 ? <Text style={styles.empty}>Sin estadísticas para el período.</Text> : view.rosterRows.map((row: Row, index: number) => <View key={`${row.ri}-${index}`} style={styles.tableRow}><Text style={[styles.tableValue, { width: 32 }]}>{index + 1}</Text><Text style={[styles.tableValue, { flex: 1.5, fontWeight: '800' }]}>{row.r ?? 'Roster'}</Text><Text style={styles.tableValue}>{row.part ?? 0}</Text><Text style={[styles.tableValue, { color: colors.orange, fontWeight: '800' }]}>{row.k ?? 0}</Text><Text style={styles.tableValue}>{row.t?.[0] ?? 0}</Text><Text style={[styles.tableValue, { color: colors.blue, fontWeight: '800' }]}>{Number(row.pts ?? 0).toFixed(0)}</Text></View>)}</View>
      </>}
    </ScrollView>
  </View>;
}
