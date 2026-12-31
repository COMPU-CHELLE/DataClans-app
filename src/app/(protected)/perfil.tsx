import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../auth';
import { apiRequest } from '../../api';
import { getCaptureSettings, updateCaptureSettings } from '../../capture-api';
import { isScreenCaptureRunning, requestScreenCapturePermission, stopScreenCapture } from '../../native-capture';
import { BrandHeader } from '../../components/BrandHeader';
import { colors, styles } from '../../ui';

type ProfilePlayer = { player_name: string; uid: string; game_name: string; whatsapp_number: string };
type ProfileData = { usuario: { nombre: string; email?: string | null; role?: string }; player?: ProfilePlayer | null };

export default function ProfileScreen() {
  const router = useRouter();
  const { authorize } = useLocalSearchParams<{ authorize?: string }>();
  const { token, session, signOut } = useAuth();
  const canManageCapture = session?.usuario?.role === 'manager' || session?.usuario?.role === 'admin';
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [username, setUsername] = useState(session?.usuario?.nombre ?? '');
  const [email, setEmail] = useState(session?.usuario?.email ?? '');
  const [playerName, setPlayerName] = useState('');
  const [gameName, setGameName] = useState('');
  const [uid, setUid] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [captureEnabled, setCaptureEnabled] = useState(false);
  const [captureSuspended, setCaptureSuspended] = useState(false);
  const [lastCaptureAt, setLastCaptureAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [captureSaving, setCaptureSaving] = useState(false);
  const autoAuthorizationRequested = useRef(false);

  const loadProfile = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await apiRequest('/profile', token);
      const value = response.data as ProfileData;
      setProfile(value);
      setUsername(value.usuario?.nombre ?? '');
      setEmail(value.usuario?.email ?? '');
      setPlayerName(value.player?.player_name ?? '');
      setGameName(value.player?.game_name ?? '');
      setUid(value.player?.uid ?? '');
      setWhatsapp(value.player?.whatsapp_number ?? '');
    } catch (error) {
      Alert.alert('No se pudo cargar el perfil', error instanceof Error ? error.message : 'Error de conexión');
    } finally { setLoading(false); }
  }, [token]);

  const loadCaptureSettings = useCallback(async () => {
    if (!token || !canManageCapture) return;
    try {
      const settings = await getCaptureSettings(token);
      const running = await isScreenCaptureRunning();
      setCaptureEnabled(Boolean(settings.enabled && running));
      setCaptureSuspended(Boolean(settings.enabled && !running));
      setLastCaptureAt(settings.last_capture_at ?? null);
      if (settings.enabled && !running) {
        // The foreground service was closed by Android (for example after the
        // emulator was shut down). Keep the server flag consistent with reality.
        await updateCaptureSettings(token, false).catch(() => undefined);
      }
    } catch { /* The profile remains usable if this optional permission endpoint is unavailable. */ }
  }, [canManageCapture, token]);

  useFocusEffect(useCallback(() => {
    void loadProfile();
    void loadCaptureSettings();
  }, [loadProfile, loadCaptureSettings]));

  async function saveProfile() {
    if (!token) return;
    setSaving(true);
    try {
      const body: Record<string, string> = { username: username.trim(), email: email.trim() };
      if (profile?.player) {
        body.player_name = playerName.trim();
        body.game_name = gameName.trim();
        body.uid = uid.trim();
        body.whatsapp_number = whatsapp.trim();
      }
      const response = await apiRequest('/profile', token, { method: 'PATCH', body: JSON.stringify(body) });
      setProfile(response.data as ProfileData);
      Alert.alert('Perfil actualizado', 'Los cambios se guardaron correctamente.');
    } catch (error) {
      Alert.alert('No se pudo guardar', error instanceof Error ? error.message : 'Revisa los datos e inténtalo de nuevo.');
    } finally { setSaving(false); }
  }

  const toggleCapture = useCallback(async (value: boolean) => {
    if (!token || !canManageCapture) return;
    setCaptureSaving(true);
    try {
      if (value) {
        const settings = await updateCaptureSettings(token, true);
        setCaptureEnabled(settings.enabled);
        setLastCaptureAt(settings.last_capture_at ?? null);
        const granted = await requestScreenCapturePermission(token);
        if (!granted) {
          await updateCaptureSettings(token, false);
          setCaptureEnabled(false);
          setCaptureSuspended(false);
          Alert.alert('Permiso requerido', 'No se activaron las capturas porque no se concedió el permiso de compartir pantalla.');
        } else {
          setCaptureSuspended(false);
          Alert.alert('Permiso especial activado', 'Se mantendrá una notificación silenciosa mientras el permiso esté activo.');
        }
      } else {
        stopScreenCapture();
        const settings = await updateCaptureSettings(token, false);
        setCaptureEnabled(settings.enabled);
        setCaptureSuspended(false);
        setLastCaptureAt(settings.last_capture_at ?? null);
      }
    } catch (error) {
      if (value) stopScreenCapture();
      setCaptureEnabled(false);
      setCaptureSuspended(false);
      Alert.alert('No se pudo actualizar el permiso', error instanceof Error ? error.message : 'Revisa la conexión con la API.');
    } finally { setCaptureSaving(false); }
  }, [canManageCapture, token]);

  useEffect(() => {
    if (authorize !== '1' || !profile || autoAuthorizationRequested.current) return;
    autoAuthorizationRequested.current = true;
    const timer = setTimeout(() => { void toggleCapture(true); }, 250);
    return () => clearTimeout(timer);
  }, [authorize, profile, toggleCapture]);

  return <View style={styles.safe}>
    <BrandHeader onSignOut={() => { void signOut(); }} />
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: 16, paddingBottom: 36 }]}>
      <Pressable onPress={() => router.back()}><Text style={{ color: colors.navy, fontWeight: '800' }}>← Volver</Text></Pressable>
      <Text style={styles.eyebrow}>CUENTA</Text>
      <Text style={styles.title}>Configuración y perfil</Text>
      <Text style={styles.muted}>Actualiza tus datos de acceso y la ficha vinculada, igual que en la web.</Text>

      <View style={[styles.card, { marginTop: 16 }]}>
        <Text style={styles.sectionTitle}>Perfil</Text>
        <Text style={styles.label}>Usuario de acceso</Text>
        <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" style={styles.input} placeholder="Usuario" placeholderTextColor={colors.muted} />
        <Text style={styles.label}>Correo electrónico</Text>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" style={styles.input} placeholder="correo@ejemplo.com" placeholderTextColor={colors.muted} />
        {profile?.player && <>
          <Text style={styles.sectionTitle}>Datos de jugador</Text>
          <Text style={styles.label}>Nombre real del jugador</Text>
          <TextInput value={playerName} onChangeText={setPlayerName} style={styles.input} placeholder="Nombre real" placeholderTextColor={colors.muted} />
          <Text style={styles.label}>Nick del juego</Text>
          <TextInput value={gameName} onChangeText={setGameName} style={styles.input} placeholder="Como aparece en el juego" placeholderTextColor={colors.muted} />
          <Text style={styles.label}>UID</Text>
          <TextInput value={uid} onChangeText={setUid} style={styles.input} placeholder="UID" placeholderTextColor={colors.muted} />
          <Text style={styles.label}>WhatsApp</Text>
          <TextInput value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" style={styles.input} placeholder="+57 300 000 0000" placeholderTextColor={colors.muted} />
        </>}
        <Pressable disabled={saving || loading} onPress={() => void saveProfile()} style={[styles.button, (saving || loading) && { opacity: 0.5 }]}><Text style={styles.buttonText}>{saving ? 'Guardando...' : 'Guardar cambios'}</Text></Pressable>
      </View>

      {profile?.player && (session?.usuario?.role === 'manager' || session?.usuario?.role === 'player') && <View style={styles.card}>
        <Text style={styles.sectionTitle}>Mis redes</Text>
        <Text style={styles.muted}>Administra los perfiles que decides compartir con el clan.</Text>
        <Pressable onPress={() => router.push('/(protected)/mis-redes')} style={[styles.buttonOutline, { alignItems: 'center', marginTop: 14 }]}><Text style={styles.buttonOutlineText}>Editar mis redes</Text></Pressable>
      </View>}

      {canManageCapture && <View style={styles.card}>
        <Text style={styles.sectionTitle}>Permiso especial</Text>
        <View style={styles.row}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.moduleTitle}>Captura de imágenes</Text>
          </View>
          <Switch value={captureEnabled} onValueChange={(value) => { void toggleCapture(value); }} disabled={captureSaving} trackColor={{ false: colors.border, true: colors.blue }} thumbColor={colors.white} />
        </View>
      </View>}
    </ScrollView>
  </View>;
}
