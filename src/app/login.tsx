import { useState } from 'react';
import { ActivityIndicator, Image, ImageBackground, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../auth';
import { API_BASE_URL, ApiError, Company, explainError } from '../api';
import { colors, styles } from '../ui';

export default function LoginScreen() {
  const router = useRouter(); const { signIn, notice } = useAuth();
  const [login, setLogin] = useState(''); const [password, setPassword] = useState('');
  const [companies, setCompanies] = useState<Company[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function submit(companyId?: number) {
    setBusy(true); setError('');
    try { await signIn(login, password, companyId); router.replace('/(protected)/(tabs)'); }
    catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.status === 409 && apiErr.body?.code === 'company_required') { setCompanies(apiErr.body.empresas ?? []); setError('Selecciona la empresa para continuar.'); }
      else setError(explainError(err));
    } finally { setBusy(false); }
  }
  return <ImageBackground source={require('../../assets/mythic-shadows-icon.jpg')} resizeMode="cover" style={{ flex: 1, backgroundColor: '#0B0618' }}>
    <View style={{ flex: 1, backgroundColor: 'rgba(8, 3, 24, 0.78)' }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 28 }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: 'rgba(12, 8, 27, 0.94)', borderColor: '#43206D', borderWidth: 1, borderRadius: 18, padding: 24 }}>
        <Image source={require('../../assets/mythic-shadows-icon.jpg')} style={{ width: 112, height: 112, borderRadius: 18, alignSelf: 'center', marginBottom: 18 }} />
        <Text style={{ color: '#FFFFFF', fontSize: 25, fontStyle: 'italic', fontWeight: '900', textAlign: 'center', letterSpacing: 1 }}>MYTHIC SHADOWS</Text><Text style={{ color: '#B9A9C9', fontSize: 13, textAlign: 'center', marginTop: 7 }}>Ingresa con tu usuario, correo o nombre</Text>
        <Text style={{ color: '#F3EFFF', fontWeight: '700', fontSize: 13, marginTop: 24, marginBottom: 8 }}>Usuario, correo o nombre</Text><TextInput autoCapitalize="none" autoCorrect={false} value={login} onChangeText={setLogin} placeholder="usuario, correo o nombre" placeholderTextColor="#8F819D" style={[styles.input, { backgroundColor: '#0B0715', borderColor: '#56317A', color: '#FFFFFF' }]} />
        <Text style={{ color: '#F3EFFF', fontWeight: '700', fontSize: 13, marginTop: 18, marginBottom: 8 }}>Contraseña</Text><TextInput value={password} onChangeText={setPassword} placeholder="Contraseña" placeholderTextColor="#8F819D" secureTextEntry style={[styles.input, { backgroundColor: '#0B0715', borderColor: '#56317A', color: '#FFFFFF' }]} onSubmitEditing={() => submit()} />
        {!!(error || notice) && <Text style={styles.error}>{error || notice}</Text>}
        {companies.length > 0 && <View><Text style={styles.label}>Empresa</Text>{companies.map(company => <Pressable key={company.id} onPress={() => submit(company.id)} style={[styles.buttonOutline, { marginTop: 7 }]}><Text style={{ color: colors.forest, fontWeight: '700' }}>{company.nombre} · {company.codigo}</Text></Pressable>)}</View>}
        <Pressable disabled={busy || !login.trim() || !password} onPress={() => submit()} style={[styles.button, { backgroundColor: '#8525FF', shadowColor: '#8525FF', shadowOpacity: 0.5, shadowRadius: 12 }, (busy || !login.trim() || !password) && { opacity: 0.5 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Entrar</Text>}</Pressable>
        <Text style={[styles.apiHint, { color: '#8F819D' }]}>API: {API_BASE_URL}</Text>
      </View>
    </ScrollView></KeyboardAvoidingView></View>
  </ImageBackground>;
}
