import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL ?? 'https://mythic-shadows.compuchelle.com.co/api').replace(/\/$/, '');
const TOKEN_KEY = 'mythicshadows.mobile.token';

export type Company = { id: number; codigo: string; nombre: string };
export type SessionInfo = { usuario: { id: number; nombre: string; codigo: string; email?: string; role?: 'player' | 'manager' | 'admin' }; empresa: Company; permisos?: Record<string, { ver: boolean; crear: boolean; editar?: boolean }> };
export type ApiResponse = { data?: any; state?: any; history?: any; meta?: any; message?: string; code?: string; url?: string; timezone?: string; empresas?: Company[]; players?: any[]; rosters?: any[]; errors?: Record<string, string[]> };
export type ApiError = Error & { status?: number; body?: ApiResponse; timeout?: boolean };
export type ApiOptions = RequestInit & { idempotencyKey?: string; timeoutMs?: number };

// Lo registra AuthProvider: se invoca cuando el servidor responde 401 (token vencido o revocado)
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (handler: (() => void) | null) => { onUnauthorized = handler; };

export async function apiRequest(path: string, token?: string, options: ApiOptions = {}): Promise<ApiResponse> {
  const { idempotencyKey, timeoutMs = 30000, headers, ...init } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    const isMultipart = typeof FormData !== 'undefined' && init.body instanceof FormData;
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(isMultipart ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        ...headers,
      },
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw Object.assign(
        new Error('La solicitud tardó demasiado. Revisa tu conexión y consulta la lista antes de reintentar: el documento pudo haberse creado.'),
        { timeout: true },
      ) as ApiError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const body = (await response.json().catch(() => ({}))) as ApiResponse;

  if (!response.ok) {
    // Cualquier endpoint protegido puede detectar un token vencido o revocado.
    // Antes solo /me limpiaba la sesión, por eso el usuario podía entrar y ser
    // expulsado al abrir el Dashboard sin volver al login correctamente.
    if (response.status === 401 && token) onUnauthorized?.();

    const validation = body.errors ? Object.values(body.errors).flat().join('\n') : '';
    throw Object.assign(new Error(validation || body.message || `Error HTTP ${response.status}`), {
      status: response.status,
      body,
    }) as ApiError;
  }

  return body;
}

export async function saveToken(token: string) {
  if (Platform.OS === 'web') {
    window.sessionStorage.setItem(TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getToken() {
  if (Platform.OS === 'web') return window.sessionStorage.getItem(TOKEN_KEY);
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    // La clave puede quedar inválida después de reinstalar el APK o cambiar el keystore.
    try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* Keychain already unavailable. */ }
    return null;
  }
}

export async function clearToken() {
  if (Platform.OS === 'web') {
    window.sessionStorage.removeItem(TOKEN_KEY);
    return;
  }
  try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* Nothing to clear. */ }
}

export function explainError(error: unknown) {
  if (error instanceof TypeError) return `No fue posible conectar con la API (${API_BASE_URL}). Revisa la URL y que el teléfono/PC puedan acceder al servidor.`;
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.';
}
