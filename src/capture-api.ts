import { apiRequest, ApiResponse } from './api';

export type CaptureSettings = { enabled: boolean; interval_seconds: number; last_capture_at?: string | null };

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

export async function uploadCapture(token: string, uri: string, capturedAt: string): Promise<ApiResponse> {
  const form = new FormData();
  form.append('image', { uri, name: `screen-${Date.now()}.jpg`, type: 'image/jpeg' } as unknown as Blob);
  form.append('captured_at', capturedAt);
  return apiRequest('/mobile/captures', token, {
    method: 'POST',
    body: form,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeoutMs: 60000,
  });
}
