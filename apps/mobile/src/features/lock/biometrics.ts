import { vi } from '@/messages/vi';

export type BiometricKind = 'face' | 'fingerprint' | 'biometric' | 'none';

export interface BiometricCapability {
  available: boolean;
  enrolled: boolean;
  kind: BiometricKind;
}

export type BiometricAuthOutcome =
  | 'success'
  | 'cancelled'
  | 'lockout'
  | 'failed'
  | 'unavailable';

function currentOs(): string {
  return process.env.EXPO_OS ?? 'web';
}

let activeBiometricPrompts = 0;

/** Returns true while an OS biometric authentication sheet is currently presented. */
export function isBiometricPromptActive(): boolean {
  return activeBiometricPrompts > 0;
}

const AUTH_TYPE_FINGERPRINT = 1;
const AUTH_TYPE_FACIAL_RECOGNITION = 2;
const AUTH_TYPE_IRIS = 3;

/** Resolves the primary biometric modality supported by the device. */
export function resolveBiometricKind(types: readonly number[]): BiometricKind {
  if (types.includes(AUTH_TYPE_FACIAL_RECOGNITION)) {
    return 'face';
  }
  if (types.includes(AUTH_TYPE_FINGERPRINT)) {
    return 'fingerprint';
  }
  if (types.includes(AUTH_TYPE_IRIS)) {
    return 'biometric';
  }
  return 'none';
}

/** Returns the localized label for the active biometric modality and platform. */
export function biometricMethodLabel(
  kind: BiometricKind,
  platformOs: string = currentOs(),
): string {
  if (kind === 'face') {
    return platformOs === 'ios' ? vi.biometricFaceId : vi.biometricGeneric;
  }
  if (kind === 'fingerprint') {
    return platformOs === 'ios' ? vi.biometricTouchId : vi.biometricFingerprint;
  }
  return vi.biometricGeneric;
}

/** Detects whether biometric hardware is present and enrolled on this device. */
export async function getBiometricCapability(): Promise<BiometricCapability> {
  if (currentOs() === 'web') {
    return { available: false, enrolled: false, kind: 'none' };
  }
  try {
    const LocalAuthentication = await import('expo-local-authentication');
    const [hasHardware, enrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const kind = resolveBiometricKind(types);
    return {
      available: hasHardware && enrolled && kind !== 'none',
      enrolled,
      kind,
    };
  } catch {
    return { available: false, enrolled: false, kind: 'none' };
  }
}

/** Prompts the OS biometric sheet while keeping app PIN as the fallback path. */
export async function authenticateWithBiometrics(options: {
  promptMessage: string;
  cancelLabel?: string;
}): Promise<BiometricAuthOutcome> {
  if (currentOs() === 'web') return 'unavailable';
  activeBiometricPrompts++;
  try {
    const capability = await getBiometricCapability();
    if (!capability.available) return 'unavailable';
    const LocalAuthentication = await import('expo-local-authentication');
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: options.promptMessage,
      cancelLabel: options.cancelLabel ?? vi.cancel,
      fallbackLabel: '',
      disableDeviceFallback: true,
    });
    if (result.success) return 'success';
    switch (result.error) {
      case 'user_cancel':
      case 'app_cancel':
      case 'system_cancel':
      case 'user_fallback':
        return 'cancelled';
      case 'lockout':
        return 'lockout';
      case 'not_available':
      case 'not_enrolled':
      case 'passcode_not_set':
        return 'unavailable';
      default:
        return 'failed';
    }
  } catch {
    return 'failed';
  } finally {
    activeBiometricPrompts = Math.max(0, activeBiometricPrompts - 1);
  }
}

/** Triggers a subtle tactile tap for numeric keypad presses. */
export function triggerKeyHaptic(): void {
  if (currentOs() === 'web') return;
  void import('expo-haptics')
    .then((Haptics) => {
      if (currentOs() === 'android') {
        return Haptics.performAndroidHapticsAsync(
          Haptics.AndroidHaptics.Keyboard_Tap,
        );
      }
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    })
    .catch(() => undefined);
}

/** Triggers a success notification haptic after unlocking or saving PIN. */
export function triggerSuccessHaptic(): void {
  if (currentOs() === 'web') return;
  void import('expo-haptics')
    .then((Haptics) => {
      if (currentOs() === 'android') {
        return Haptics.performAndroidHapticsAsync(
          Haptics.AndroidHaptics.Confirm,
        );
      }
      return Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      );
    })
    .catch(() => undefined);
}

/** Triggers an error notification haptic when an entered PIN is rejected. */
export function triggerErrorHaptic(): void {
  if (currentOs() === 'web') return;
  void import('expo-haptics')
    .then((Haptics) => {
      if (currentOs() === 'android') {
        return Haptics.performAndroidHapticsAsync(
          Haptics.AndroidHaptics.Reject,
        );
      }
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    })
    .catch(() => undefined);
}
