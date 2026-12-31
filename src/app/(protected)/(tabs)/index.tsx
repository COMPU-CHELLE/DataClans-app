import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '../../../auth';
import { apiRequest } from '../../../api';
import { getCaptureSettings } from '../../../capture-api';
import { isScreenCaptureRunning } from '../../../native-capture';
import { BrandHeader } from '../../../components/BrandHeader';
import { OptionPicker } from '../../../components/OptionPicker';
import { colors, styles } from '../../../ui';

type Row = { y?: number; m?: number; f?: string; r?: string; ri?: string; j?: string; g?: string; o?: string; pi?: string; part?: number; pa?: number; k?: number; pts?: number; t?: any; sk?: (number | null)[] };
function sum(rows: Row[], field: keyof Row) { return rows.reduce((total, row) => total + Number(row[field] ?? 0), 0); }
const months = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('es', { month: 'long' }).format(new Date(2020, index, 1)));

function rowPeriod(row: Row) {
  if (typeof row.f === 'string' && row.f.length >= 7) {
    const date = new Date(`${row.f.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      const monday = new Date(date);
      monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      return { year: monday.getUTCFullYear(), month: monday.getUTCMonth() + 1 };
    }
  }
  return { year: Number(row.y) || 0, month: Number(row.m) || 0 };
}

function buildLivePlayerRows(state: any, playerId: string): Row[] {
  if (!playerId) return [];
  const positions = Array.isArray(state?.cfg?.pos) ? state.cfg.pos : [];
  const slotKills = Array.isArray(state?.cfg?.slotKills) ? state.cfg.slotKills : [];
  const baseKillValue = Number(state?.cfg?.vk ?? 1);
  const rosters = state?.R ?? [];
  const players = state?.J ?? [];
  const rows: Row[] = [];

  rosters.forEach((roster: any) => {
    const captures = state?.C?.[roster.id] ?? {};
    Object.entries(captures).forEach(([date, rawDay]) => {
      const day = rawDay as any;
      const rosterPlayers = players.filter((item: any) => item.e !== false && item.e !== 0 && String(item.r) === String(roster.id));
      const supportIds = Array.isArray(day?.a) ? day.a : [];
      const includedPlayers = [...new Map([...rosterPlayers, ...supportIds.map((id: any) => players.find((item: any) => String(item.id) === String(id))).filter(Boolean)].map((item: any) => [String(item.id), item])).values()];
      const playerTotals = new Map<string, { kills: number; matches: number; tops: number; points: number; slotKills: (number | null)[] }>();
      let matches = 0;
      Object.entries(day?.s ?? {}).forEach(([slot, rawCapture]) => {
        const slotMatch = slot.match(/^(\d{1,2})S([12])$/);
        if (!slotMatch || !rawCapture || typeof rawCapture !== 'object') return;
        const hour = Number(slotMatch[1]); const room = Number(slotMatch[2]);
        const slotIndex = (hour - 7) * 2 + room - 1;
        if (slotIndex < 0 || slotIndex > 7) return;
        const capture = rawCapture as any;
        const placement = capture.p == null || capture.p === '' ? null : Number(capture.p);
        const placementValue = placement && placement > 0 ? Number(positions[placement - 1] ?? 0) : 0;
        const killValue = Number(slotKills[slotIndex] ?? baseKillValue);
        const recordedKills = includedPlayers.map((player: any) => ({ player, value: capture.k?.[player.id] })).filter((entry: any) => entry.value != null && entry.value !== '' && Number.isFinite(Number(entry.value)));
        if (placement == null && recordedKills.length === 0) return;
        matches++;
        recordedKills.forEach(({ player, value }: any) => {
          const totals = playerTotals.get(String(player.id)) ?? { kills: 0, matches: 0, tops: 0, points: 0, slotKills: Array(8).fill(null) };
          const count = Number(value);
          totals.kills += count; totals.matches++; totals.points += count * killValue + placementValue;
          if (placement === 1) totals.tops++;
          totals.slotKills[slotIndex] = count;
          playerTotals.set(String(player.id), totals);
        });
      });
      if (!matches) return;
      const player = players.find((item: any) => String(item.id) === playerId);
      const totals = playerTotals.get(playerId);
      if (!player || !totals) return;
      const period = rowPeriod({ f: date });
      rows.push({ y: period.year, m: period.month, f: date, r: String(roster.n ?? ''), ri: String(roster.id), j: String(player.n ?? ''), g: String(player.g ?? player.game_name ?? ''), o: String(roster.n ?? ''), k: totals.kills, pa: totals.matches, t: totals.tops, pts: totals.points, pi: playerId, sk: totals.slotKills });
    });
  });
  return rows;
}

function sumPlayerRows(rows: Row[]): { pa: number; k: number; t: number; pts: number } {
  return rows.reduce<{ pa: number; k: number; t: number; pts: number }>((total, row) => ({
    pa: total.pa + Number(row.pa ?? row.part ?? 0),
    k: total.k + Number(row.k ?? 0),
    t: total.t + (Array.isArray(row.t) ? Number(row.t[0] ?? 0) : Number(row.t ?? 0)),
    pts: total.pts + Number(row.pts ?? 0),
  }), { pa: 0, k: 0, t: 0, pts: 0 });
}

function PlayerDashboard({ snapshot }: { snapshot: any }) {
  const [playerYear, setPlayerYear] = useState('current');
  const [playerMonth, setPlayerMonth] = useState('current');
  const state = snapshot?.state ?? {};
  const history = snapshot?.history ?? {};
  const currentYear = Number(state.cfg?.y ?? new Date().getFullYear());
  const currentMonth = Number(state.cfg?.m ?? new Date().getMonth() + 1);
  const playerId = String(snapshot?.access?.playerId ?? state.J?.[0]?.id ?? '');
  const player = (state.J ?? []).find((item: any) => String(item.id) === playerId) ?? state.J?.[0];
  const rows = useMemo(() => {
    const historyRows = (history.P ?? []).filter((row: Row) => row.pi === playerId || (player && String(row.j ?? '').toLocaleLowerCase() === String(player.n ?? '').toLocaleLowerCase()));
    return [...historyRows, ...buildLivePlayerRows(state, playerId)] as Row[];
  }, [history.P, playerId, player, state]);
  const years = [...new Set([...rows.map(row => rowPeriod(row).year), currentYear].filter(Boolean))].sort((a, b) => b - a);
  const selectedYear = playerYear === 'all' ? null : playerYear === 'current' ? currentYear : Number(playerYear);
  const selectedMonth = playerMonth === 'all' ? null : playerMonth === 'current' ? currentMonth : Number(playerMonth);
  const filteredRows = rows.filter(row => {
    const period = rowPeriod(row);
    return (selectedYear === null || period.year === selectedYear) && (selectedMonth === null || period.month === selectedMonth);
  });
  const filteredTotal = sumPlayerRows(filteredRows);
  const historicalTotal = sumPlayerRows(rows);
  const monthLabel = selectedMonth === null ? 'Todos los meses' : months[selectedMonth - 1];
  const yearLabel = selectedYear === null ? 'Todos los años' : String(selectedYear);
  const yearOptions = [{ value: 'current', label: `Año actual · ${currentYear}` }, { value: 'all', label: 'Todos los años' }, ...years.filter(year => year !== currentYear).map(year => ({ value: String(year), label: String(year) }))];
  const monthOptions = [{ value: 'current', label: `Mes actual · ${months[currentMonth - 1]}` }, { value: 'all', label: 'Todos los meses' }, ...months.map((month, index) => ({ value: String(index + 1), label: month }))];
  const cards: [string, number][] = [['PARTIDAS DEL FILTRO', filteredTotal.pa], ['KILLS DEL FILTRO', filteredTotal.k], ['TOPS DEL FILTRO', filteredTotal.t], ['PUNTOS DEL FILTRO', filteredTotal.pts], ['PARTIDAS HISTÓRICAS', historicalTotal.pa], ['KILLS HISTÓRICAS', historicalTotal.k], ['TOPS HISTÓRICOS', historicalTotal.t], ['PUNTOS HISTÓRICOS', historicalTotal.pts]];

  return <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: 18, paddingBottom: 30 }]}>
    <Text style={styles.eyebrow}>MYTHIC SHADOWS · JUGADOR</Text>
    <Text style={styles.title}>Hola, {snapshot?.access?.name ?? player?.n ?? 'Jugador'}</Text>
    <Text style={styles.muted}>Panel principal · {months[currentMonth - 1]} {currentYear}</Text>
    <View style={[styles.card, { marginTop: 16 }]}>
      <Text style={styles.filterLabel}>PERÍODO DE CAPTURA</Text>
      <View style={styles.filterGrid}>
        <View style={styles.filterHalf}><OptionPicker label="Año" value={playerYear} options={yearOptions} onChange={setPlayerYear} /></View>
        <View style={styles.filterHalf}><OptionPicker label="Mes" value={playerMonth} options={monthOptions} onChange={setPlayerMonth} /></View>
      </View>
      <Text style={styles.muted}>Período mostrado: {monthLabel} · {yearLabel}</Text>
    </View>
    <View style={styles.metricGrid}>{cards.map(([label, value], index) => <View key={label} style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, index === 1 || index === 2 ? { color: colors.orange } : index === 3 || index === 7 ? { color: colors.blue } : undefined]}>{value}</Text></View>)}</View>
    <View style={styles.tableCard}>
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ minWidth: 930 }}>
        <View style={{ minWidth: 930 }}>
          <View style={styles.tableHeader}>{['Fecha', 'Roster', 'Partidas', 'Kills', 'Tops', 'Puntos', '7 · S1', '7 · S2', '8 · S1', '8 · S2', '9 · S1', '9 · S2', '10 · S1', '10 · S2'].map(label => <Text key={label} style={[styles.tableCell, { minWidth: label === 'Roster' ? 110 : 64 }]}>{label}</Text>)}</View>
          {filteredRows.map((row, index) => <View key={`${row.f ?? row.y}-${row.pi ?? playerId}-${index}`} style={styles.tableRow}><Text style={[styles.tableValue, { minWidth: 90 }]}>{row.f ?? `${row.y}-${String(row.m).padStart(2, '0')}`}</Text><Text style={[styles.tableValue, { minWidth: 110, fontWeight: '800' }]}>{row.r ?? '—'}</Text><Text style={[styles.tableValue, { minWidth: 64 }]}>{row.pa ?? 0}</Text><Text style={[styles.tableValue, { minWidth: 64, color: colors.orange, fontWeight: '800' }]}>{row.k ?? 0}</Text><Text style={[styles.tableValue, { minWidth: 64 }]}>{Array.isArray(row.t) ? row.t[0] ?? 0 : row.t ?? 0}</Text><Text style={[styles.tableValue, { minWidth: 64, color: colors.blue, fontWeight: '800' }]}>{row.pts ?? 0}</Text>{Array.from({ length: 8 }, (_, slot) => <Text key={slot} style={[styles.tableValue, { minWidth: 64 }]}>{row.sk?.[slot] == null ? '—' : row.sk[slot]}</Text>)}</View>)}
          {filteredRows.length === 0 && <Text style={styles.empty}>No hay datos para ese período.</Text>}
          <Text style={[styles.muted, { padding: 10 }]}>Detalle diario de kills por sala. “—” indica que el histórico no guardó el desglose de esa sala.</Text>
        </View>
      </ScrollView>
    </View>
  </ScrollView>;
}

export default function Dashboard() {
  const router = useRouter();
  const { session, token, signOut } = useAuth();
  const manager = session?.usuario?.role === 'manager' || session?.usuario?.role === 'admin';
  const [snapshot, setSnapshot] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!token || !manager) return;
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
  }, [manager, router, token]);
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
      old.t = (old.t ?? [0, 0, 0, 0]).map((value: number, index: number) => value + Number(row.t?.[index] ?? 0));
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

  if (session?.usuario?.role === 'player') {
    return <View style={styles.safe}>
      <BrandHeader showCaptureSettings onSignOut={() => { void signOut(); }} />
      {!!error && <View style={[styles.error, { margin: 20 }]}><Text style={{ color: colors.red }}>{error}</Text></View>}
      {loading && !snapshot ? <ActivityIndicator color={colors.navy} style={{ marginTop: 30 }} /> : <PlayerDashboard snapshot={snapshot} />}
    </View>;
  }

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
