import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { API_BASE_URL } from './api';

const native = NativeModules.MythicScreenCapture as {
  requestPermission: (token: string, apiBaseUrl: string) => Promise<boolean>;
  stop: () => void;
  isRunning?: () => Promise<boolean>;
} | undefined;

export async function requestScreenCapturePermission(token: string): Promise<boolean> {
  if (Platform.OS !== 'android' || !native) return false;
  if (Number(Platform.Version) >= 33) {
    // Ask once for the optional notification. The foreground service remains
    // silent/low-priority so the player is not interrupted every hour.
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
  }
  return native.requestPermission(token, API_BASE_URL);
}

export function stopScreenCapture() { if (Platform.OS === 'android') native?.stop(); }

/** Returns the real Android foreground-service state, not only the server flag. */
export async function isScreenCaptureRunning(): Promise<boolean> {
  if (Platform.OS !== 'android' || !native?.isRunning) return false;
  try { return await native.isRunning(); } catch { return false; }
}
