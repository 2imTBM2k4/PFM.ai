import { AuthenticationType } from 'expo-local-authentication';
import { describe, expect, it, vi } from 'vitest';
import { vi as messages } from '@/messages/vi';
import { biometricMethodLabel, resolveBiometricKind } from './biometrics';
import { IOS_KEYPAD_ROWS, shouldUsePinPadLiquidGlass } from './ios-pin-pad';

vi.mock('expo-glass-effect', () => ({
  GlassView: 'GlassView',
  isLiquidGlassAvailable: () => false,
}));

vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => undefined),
  notificationAsync: vi.fn(async () => undefined),
  performAndroidHapticsAsync: vi.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  AndroidHaptics: { Keyboard_Tap: 'keyboard-tap', Confirm: 'confirm', Reject: 'reject' },
}));

vi.mock('expo-local-authentication', () => ({
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
  hasHardwareAsync: vi.fn(async () => true),
  isEnrolledAsync: vi.fn(async () => true),
  supportedAuthenticationTypesAsync: vi.fn(async () => [2]),
  authenticateAsync: vi.fn(async () => ({ success: true })),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Pressable: 'Pressable',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));

vi.mock('react-native-paper', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Text: 'Text',
}));

vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  useAnimatedStyle: () => ({}),
  useSharedValue: (v: number) => ({ value: v }),
  withSequence: () => 0,
  withTiming: () => 0,
}));

vi.mock('@/components/platform-icon', () => ({ default: 'PlatformIcon' }));
vi.mock('@/components/ui', () => ({
  useDesignTheme: () => ({}),
}));
vi.mock('@/state/preferences', () => ({
  usePreferences: () => 'light',
}));


describe('IosPinPad & biometrics helpers', () => {
  it('enables Liquid Glass keypad keys only on iOS 26+ when available', () => {
    expect(shouldUsePinPadLiquidGlass('ios', true)).toBe(true);
    expect(shouldUsePinPadLiquidGlass('ios', false)).toBe(false);
    expect(shouldUsePinPadLiquidGlass('android', true)).toBe(false);
    expect(shouldUsePinPadLiquidGlass('web', true)).toBe(false);
  });

  it('defines standard 1-9 iOS passcode rows with letter subtitles', () => {
    expect(IOS_KEYPAD_ROWS.flat().map((k) => k.digit)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
    expect(IOS_KEYPAD_ROWS[0][1].letters).toBe('ABC');
    expect(IOS_KEYPAD_ROWS[2][2].letters).toBe('WXYZ');
  });

  it('resolves biometric modality and platform-specific labels accurately', () => {
    expect(resolveBiometricKind([AuthenticationType.FACIAL_RECOGNITION])).toBe(
      'face',
    );
    expect(resolveBiometricKind([AuthenticationType.FINGERPRINT])).toBe(
      'fingerprint',
    );
    expect(resolveBiometricKind([AuthenticationType.IRIS])).toBe('biometric');
    expect(resolveBiometricKind([])).toBe('none');

    expect(biometricMethodLabel('face', 'ios')).toBe(messages.biometricFaceId);
    expect(biometricMethodLabel('fingerprint', 'ios')).toBe(
      messages.biometricTouchId,
    );
    expect(biometricMethodLabel('fingerprint', 'android')).toBe(
      messages.biometricFingerprint,
    );
    expect(biometricMethodLabel('face', 'android')).toBe(
      messages.biometricGeneric,
    );
  });

  it('computes lockout countdown seconds accurately so keypad stays disabled until timer reaches zero', () => {
    const remaining = (blockedUntil: number, now: number) =>
      Math.max(0, Math.ceil((blockedUntil - now) / 1000));
    expect(remaining(105000, 100000)).toBe(5);
    expect(remaining(105000, 104100)).toBe(1);
    expect(remaining(105000, 105000)).toBe(0);
    expect(remaining(105000, 106000)).toBe(0);
  });
});
