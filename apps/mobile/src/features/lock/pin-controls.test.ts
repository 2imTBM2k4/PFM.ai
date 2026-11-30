import { describe, expect, it, vi } from 'vitest';
import { vi as messages } from '@/messages/vi';
import {
  computeRemainingLockoutSeconds,
  formatLockoutDuration,
} from './pin-controls';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  View: 'View',
}));

vi.mock('react-native-paper', () => ({
  Button: 'Button',
  Divider: 'Divider',
  Switch: 'Switch',
  Text: 'Text',
  TextInput: 'TextInput',
  useTheme: () => ({ colors: {} }),
}));

vi.mock('@/components/platform-icon', () => ({ default: 'PlatformIcon' }));
vi.mock('@/components/screen', () => ({ styles: {} }));
vi.mock('@/components/ui', () => ({ useDesignTheme: () => ({}) }));
vi.mock('@/hooks/use-transient-state', () => ({ useTransientState: () => ['', () => undefined] }));
vi.mock('@/hooks/use-unsaved-changes-guard', () => ({
  useUnsavedChangesGuard: () => ({ requestLeave: () => undefined }),
}));
vi.mock('@/services/logger', () => ({ logAppEvent: () => undefined }));
vi.mock('./biometrics', () => ({
  authenticateWithBiometrics: async () => 'unavailable',
  biometricMethodLabel: () => '',
  getBiometricCapability: async () => ({ available: false, enrolled: false, kind: 'none' }),
  triggerErrorHaptic: () => undefined,
  triggerSuccessHaptic: () => undefined,
}));
vi.mock('./ios-pin-pad', () => ({ IosPinPad: 'IosPinPad' }));
vi.mock('./mobile', () => ({
  checkPinStorage: async () => undefined,
  isPinDeferred: false,
  lockSession: { getState: () => ({}) },
  pinLock: {},
  useLockSession: () => 0,
}));

describe('lockout helpers in pin-controls', () => {
  it('computes whole remaining lockout seconds and clamps past timestamps to zero', () => {
    expect(computeRemainingLockoutSeconds(105000, 100000)).toBe(5);
    expect(computeRemainingLockoutSeconds(105000, 104100)).toBe(1);
    expect(computeRemainingLockoutSeconds(105000, 105000)).toBe(0);
    expect(computeRemainingLockoutSeconds(105000, 106000)).toBe(0);
  });

  it('formats lockout duration for seconds, exact minutes, and minutes + seconds', () => {
    expect(formatLockoutDuration(0)).toBe(
      messages.pinWaitSeconds.replace('{seconds}', '0'),
    );
    expect(formatLockoutDuration(5)).toBe(
      messages.pinWaitSeconds.replace('{seconds}', '5'),
    );
    expect(formatLockoutDuration(59)).toBe(
      messages.pinWaitSeconds.replace('{seconds}', '59'),
    );
    expect(formatLockoutDuration(60)).toBe(
      messages.pinWaitMinutes.replace('{minutes}', '1'),
    );
    expect(formatLockoutDuration(120)).toBe(
      messages.pinWaitMinutes.replace('{minutes}', '2'),
    );
    expect(formatLockoutDuration(61)).toBe(
      messages.pinWaitMinutesSeconds
        .replace('{minutes}', '1')
        .replace('{seconds}', '1'),
    );
    expect(formatLockoutDuration(185)).toBe(
      messages.pinWaitMinutesSeconds
        .replace('{minutes}', '3')
        .replace('{seconds}', '5'),
    );
  });
});
