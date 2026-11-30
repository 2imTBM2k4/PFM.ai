import { createStore } from 'zustand/vanilla';
import type { BiometricAuthOutcome } from './biometrics';
import type { PinLock } from './service';

export interface BiometricPort {
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
  authenticate(): Promise<BiometricAuthOutcome>;
}

const defaultBiometricPort: BiometricPort = {
  isEnabled: async () => false,
  setEnabled: async () => undefined,
  authenticate: async () => 'unavailable',
};

interface LockSession {
  status: 'checking' | 'locked' | 'unlocked' | 'error';
  storageError: 'pinStorageError' | 'databaseKeyError';
  enabled: boolean;
  biometricEnabled: boolean;
  visible: boolean;
  busy: boolean;
  biometricPromptActive: boolean;
  blockedUntil: number;
  initialize(): Promise<void>;
  refresh(): Promise<void>;
  unlock(pin: string): Promise<'unlocked' | 'invalid' | 'cancelled'>;
  unlockWithBiometrics(): Promise<
    'unlocked' | 'cancelled' | 'lockout' | 'failed' | 'unavailable'
  >;
  setBiometricEnabled(enabled: boolean): Promise<void>;
  lock(): void;
  setVisible(visible: boolean): void;
}

function storageErrorMessage(error: unknown): LockSession['storageError'] {
  return error instanceof Error &&
    [
      'DATABASE_KEY_MISSING',
      'DATABASE_KEY_INVALID',
      'DATABASE_KEY_UNAVAILABLE',
    ].includes(error.message)
    ? 'databaseKeyError'
    : 'pinStorageError';
}

export function createLockSession(
  service: Pick<PinLock, 'status' | 'verify'> & Partial<Pick<PinLock, 'resetAttempts'>>,
  now: () => number,
  enforcePin = true,
  biometrics: BiometricPort = defaultBiometricPort,
) {
  let backgroundAt: number | undefined;
  let revision = 0;
  return createStore<LockSession>()((set, get) => ({
    status: 'checking',
    storageError: 'pinStorageError',
    enabled: false,
    biometricEnabled: false,
    visible: true,
    busy: false,
    biometricPromptActive: false,
    blockedUntil: 0,
    async initialize() {
      if (!enforcePin) {
        set({
          status: 'unlocked',
          enabled: false,
          biometricEnabled: false,
          blockedUntil: 0,
        });
        return;
      }
      set({ status: 'checking', storageError: 'pinStorageError' });
      try {
        const record = await service.status();
        let biometricEnabled = false;
        if (record.enabled) {
          try {
            biometricEnabled = await biometrics.isEnabled();
          } catch {
            biometricEnabled = false;
          }
        }
        set({
          enabled: record.enabled,
          biometricEnabled,
          blockedUntil: record.blockedUntil,
          status: record.enabled ? 'locked' : 'unlocked',
        });
      } catch (error) {
        set({ status: 'error', storageError: storageErrorMessage(error) });
      }
    },
    async refresh() {
      if (!enforcePin) {
        set({
          status: 'unlocked',
          enabled: false,
          biometricEnabled: false,
          blockedUntil: 0,
        });
        return;
      }
      try {
        const record = await service.status();
        let biometricEnabled = false;
        if (record.enabled) {
          try {
            biometricEnabled = await biometrics.isEnabled();
          } catch {
            biometricEnabled = false;
          }
        }
        set({
          enabled: record.enabled,
          biometricEnabled,
          blockedUntil: record.blockedUntil,
          status:
            record.enabled && (get().status !== 'unlocked' || !get().visible)
              ? 'locked'
              : 'unlocked',
        });
      } catch (error) {
        set({ status: 'error', storageError: storageErrorMessage(error) });
        throw error;
      }
    },
    async unlock(pin) {
      if (!enforcePin) return 'cancelled';
      if (get().busy || !get().visible || get().status !== 'locked')
        return 'cancelled';
      set({ busy: true });
      const startedAtRevision = revision;
      try {
        const valid = await service.verify(pin);
        if (!valid) {
          const record = await service.status();
          set({ blockedUntil: record.blockedUntil });
          if (startedAtRevision !== revision || !get().visible)
            return 'cancelled';
          return 'invalid';
        }
        set({ blockedUntil: 0 });
        if (startedAtRevision !== revision || !get().visible)
          return 'cancelled';
        set({ status: 'unlocked' });
        return 'unlocked';
      } catch (error) {
        try {
          set({ blockedUntil: (await service.status()).blockedUntil });
        } catch (storageError) {
          set({
            status: 'error',
            storageError: storageErrorMessage(storageError),
          });
        }
        throw error;
      } finally {
        set({ busy: false });
      }
    },
    async unlockWithBiometrics() {
      if (!enforcePin) return 'cancelled';
      if (
        get().busy ||
        !get().visible ||
        get().status !== 'locked' ||
        !get().biometricEnabled
      ) {
        return 'cancelled';
      }
      if (now() < get().blockedUntil) return 'lockout';
      set({ busy: true, biometricPromptActive: true });
      const startedAtRevision = revision;
      try {
        const outcome = await biometrics.authenticate();
        if (startedAtRevision !== revision || !get().visible) {
          return 'cancelled';
        }
        if (outcome === 'success') {
          await service.resetAttempts?.().catch(() => undefined);
          if (startedAtRevision !== revision || !get().visible) {
            return 'cancelled';
          }
          set({ status: 'unlocked', blockedUntil: 0 });
          return 'unlocked';
        }
        return outcome;
      } finally {
        set({ busy: false, biometricPromptActive: false });
      }
    },
    async setBiometricEnabled(enabled) {
      if (!enforcePin || !get().enabled) {
        set({ biometricEnabled: false });
        return;
      }
      await biometrics.setEnabled(enabled);
      set({ biometricEnabled: enabled });
    },
    lock() {
      revision++;
      if (enforcePin && get().enabled) set({ status: 'locked' });
    },
    setVisible(visible) {
      if (visible === get().visible) return;
      if (!visible) {
        revision++;
        backgroundAt = now();
        set({ visible: false });
      } else {
        const elapsed = backgroundAt === undefined ? 0 : now() - backgroundAt;
        const shouldLock =
          enforcePin && get().enabled && (elapsed >= 60000 || elapsed < 0);
        backgroundAt = undefined;
        set({
          visible: true,
          ...(shouldLock ? { status: 'locked' as const } : {}),
        });
      }
    },
  }));
}

/**
 * Computes whether the app surface should remain visible for LockGate.
 * Native Touch ID / Face ID sheets briefly move iOS AppState to "inactive"
 * and Android focus to blurred; those transitions must not cancel the prompt,
 * while genuine backgrounding always conceals immediately.
 */
export function computeLockVisibility(params: {
  appState: string | null | undefined;
  focused: boolean;
  biometricActive: boolean;
}): boolean {
  const { appState, focused, biometricActive } = params;
  if (appState === 'active') {
    return focused || biometricActive;
  }
  if (appState === 'inactive') {
    return biometricActive;
  }
  return false;
}
