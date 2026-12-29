import { useCallback, useEffect, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { BrandHeader } from '../../../components/BrandHeader';
import { colors, styles } from '../../../ui';
import { useAuth } from '../../../auth';
import { getCaptureSettings, updateCaptureSettings } from '../../../capture-api';

export default function CapturasScreen() {
  const { token } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (token) void getCaptureSettings(token).then((settings) => setEnabled(settings.enabled)).catch(() => undefined); }, [token]);
  const toggle = useCallback(async (value: boolean) => {
    if (value) {
      Alert.alert('Permiso de captura', 'Android solicitará autorización para capturar la pantalla. La captura funcionará cada minuto mientras el teléfono esté desbloqueado.');
    }
    if (!token) return;
    setSaving(true);
    try { const settings = await updateCaptureSettings(token, value); setEnabled(settings.enabled); }
    catch { Alert.alert('No se pudo guardar', 'Revisa tu conexión y vuelve a intentarlo.'); }
    finally { setSaving(false); }
  }, [token]);

  return <View style={styles.safe}>
    <BrandHeader />
    <View style={styles.content}>
      <Text style={styles.eyebrow}>PRIVACIDAD Y CAPTURAS</Text>
      <Text style={styles.title}>Capturas periódicas</Text>
      <Text style={styles.muted}>Registra la pantalla visible del teléfono para adjuntar evidencias al reporte del jugador.</Text>
      <View style={[styles.card, { marginTop: 20 }]}>
        <View style={styles.row}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.moduleTitle}>Capturar cada minuto</Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>Solo funciona con el teléfono desbloqueado. Se detiene al desactivar esta opción.</Text>
          </View>
          <Switch value={enabled} onValueChange={(value) => { void toggle(value); }} disabled={saving} trackColor={{ false: colors.border, true: colors.blue }} thumbColor={colors.white} />
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ESTADO</Text>
        <Text style={[styles.moduleTitle, { marginTop: 8 }]}>{enabled ? 'Captura autorizada' : 'Captura desactivada'}</Text>
        <Text style={styles.muted}>{enabled ? 'Android mostrará una notificación mientras el servicio esté activo.' : 'No se tomarán ni subirán imágenes.'}</Text>
      </View>
      <Text style={styles.apiHint}>Las capturas se asociarán exclusivamente a tu cuenta y reporte.</Text>
    </View>
  </View>;
}
