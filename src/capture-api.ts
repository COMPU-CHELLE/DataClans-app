import { apiRequest, ApiResponse } from './api';
import { File } from 'expo-file-system';

export type CaptureSettings = { enabled: boolean; interval_seconds: number; last_capture_at?: string | null };

/**
 * Expo's current fetch implementation only accepts strings or real Blob/File
 * parts in FormData. The old React Native `{ uri, name, type }` object is no
 * longer serialized on Android and causes `Unsupported FormDataPart
 * implementation`.
 */
function appendImage(form: FormData, uri: string, filename: string) {
  const file = new File(uri);
  form.append('image', file, filename);
}

export async function getCaptureSettings(token: string): Promise<CaptureSettings> {
  const response = await apiRequest('/mobile/captures/settings', token);
  return (response.data ?? { enabled: false, interval_seconds: 60 }) as CaptureSettings;
}

export async function updateCaptureSettings(token: string, enabled: boolean): Promise<CaptureSettings> {
  const response: ApiResponse = await apiRequest('/mobile/captures/settings', token, {
    method: 'PUT',
    body: JSON.stringify({ enabled, interval_seconds: 60 }),
  });
  return (response.data ?? { enabled, interval_seconds: 60 }) as CaptureSettings;
}

export async function uploadManualCapture(token: string, uri: string, capturedAt: string, metadata: { roster_id: string; played_on: string; hour: number; room: number; position?: number | null }): Promise<ApiResponse> {
  const form = new FormData();
  appendImage(form, uri, `roster-sheet-${Date.now()}.jpg`);
  form.append('captured_at', capturedAt);
  form.append('roster_id', metadata.roster_id);
  form.append('played_on', metadata.played_on);
  form.append('hour', String(metadata.hour));
  form.append('room', String(metadata.room));
  if (metadata.position != null) form.append('position', String(metadata.position));
  return apiRequest('/manager/captures/manual', token, { method: 'POST', body: form, timeoutMs: 60000 });
}

export async function uploadCapture(token: string, uri: string, capturedAt: string): Promise<ApiResponse> {
  const form = new FormData();
  appendImage(form, uri, `screen-${Date.now()}.jpg`);
  form.append('captured_at', capturedAt);
  return apiRequest('/mobile/captures', token, {
    method: 'POST',
    body: form,
    timeoutMs: 60000,
  });
}
