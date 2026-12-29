import { useCallback, useEffect, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { BrandHeader } from '../../../components/BrandHeader';
import { colors, styles } from '../../../ui';
import { useAuth } from '../../../auth';
import { getCaptureSettings, updateCaptureSettings } from '../../../capture-api';
import { isScreenCaptureRunning, requestScreenCapturePermission, stopScreenCapture } from '../../../native-capture';

export default function CapturasScreen() {
  const { token } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [lastCaptureAt, setLastCaptureAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const refresh = useCallback(() => { if (token) void getCaptureSettings(token).then(async (settings) => { const running = await isScreenCaptureRunning(); setEnabled(Boolean(settings.enabled && running)); setLastCaptureAt(settings.last_capture_at ?? null); }).catch(() => undefined); }, [token]);
  useEffect(() => { refresh(); const timer = setInterval(refresh, 15000); return () => clearInterval(timer); }, [refresh]);
  const toggle = useCallback(async (value: boolean) => {
    if (!token) return;
    setSaving(true);
    try {
      if (value) {
        // Enable the server first so the first frame from MediaProjection is accepted.
        const settings = await updateCaptureSettings(token, true);
        setEnabled(settings.enabled); setLastCaptureAt(settings.last_capture_at ?? null);
        const granted = await requestScreenCapturePermission(token);
        if (!granted) {
          await updateCaptureSettings(token, false); setEnabled(false);
          Alert.alert('Permiso requerido', 'No se activaron las capturas porque no se concedió el permiso de Android.');
        } else {
          Alert.alert('Permiso especial activado', 'La captura de imágenes queda activa cada 60 segundos mientras el teléfono esté desbloqueado.');
        }
      } else {
        stopScreenCapture();
        const settings = await updateCaptureSettings(token, false);
        setEnabled(settings.enabled); setLastCaptureAt(settings.last_capture_at ?? null);
      }
    } catch { if (value) stopScreenCapture(); setEnabled(false); Alert.alert('No se pudo guardar', 'Revisa tu conexión y vuelve a intentarlo.'); }
    finally { setSaving(false); }
  }, [token]);

  return <View style={styles.safe}>
    <BrandHeader />
    <View style={styles.content}>
      <Text style={styles.eyebrow}>PRIVACIDAD Y CAPTURAS</Text>
      <Text style={styles.title}>Capturas periódicas</Text>
      <Text style={styles.muted}>Autoriza la captura de imágenes para adjuntar evidencias al reporte del jugador.</Text>
      <View style={[styles.card, { marginTop: 20 }]}>
        <View style={styles.row}>
          <View style={{ flex: 1, paddingRight: 12 }}>
             <Text style={styles.moduleTitle}>Permiso especial</Text>
             <Text style={[styles.muted, { fontSize: 12 }]}>Autoriza la captura de imágenes dentro o fuera de la app cada 60 segundos cuando el teléfono esté desbloqueado.</Text>
          </View>
          <Switch value={enabled} onValueChange={(value) => { void toggle(value); }} disabled={saving} trackColor={{ false: colors.border, true: colors.blue }} thumbColor={colors.white} />
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ESTADO</Text>
        <Text style={[styles.moduleTitle, { marginTop: 8 }]}>{enabled ? 'Permiso especial activo' : 'Permiso especial desactivado'}</Text>
        <Text style={styles.muted}>{enabled ? 'Las imágenes se suben automáticamente cada 60 segundos.' : 'No se tomarán ni subirán imágenes.'}</Text>
        <Text style={styles.muted}>{lastCaptureAt ? `Última captura recibida: ${new Date(lastCaptureAt).toLocaleString()}` : 'Todavía no hay una captura confirmada por el servidor.'}</Text>
        {enabled && <Text style={[styles.muted, { marginTop: 8, fontSize: 12 }]}>Para probarlo, desactiva y vuelve a activar el permiso especial: Android pedirá la autorización y se intentará una captura inicial.</Text>}
      </View>
      <Text style={styles.apiHint}>Las capturas se asociarán exclusivamente a tu cuenta y reporte.</Text>
    </View>
  </View>;
}
