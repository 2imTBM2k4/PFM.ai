import { expect, it, vi } from 'vitest';
import { computeLockVisibility, createLockSession } from './session';

function fixture(enabled = true) {
  let now = 100000;
  const port = {
    status: vi.fn(async () => ({ enabled, blockedUntil: 0, attempts: 0 })),
    verify: vi.fn(async (_pin: string) => true),
  };
  const session = createLockSession(port, () => now);
  return {
    session,
    port,
    advance: (milliseconds: number) => {
      now += milliseconds;
    },
  };
}

it.each([
  'DATABASE_KEY_MISSING',
  'DATABASE_KEY_INVALID',
  'DATABASE_KEY_UNAVAILABLE',
])('shows a database key error for %s and allows retry', async (code) => {
  const { session, port } = fixture(false);
  port.status.mockRejectedValueOnce(new Error(code));
  await session.getState().initialize();
  expect(session.getState()).toMatchObject({
    status: 'error',
    storageError: 'databaseKeyError',
  });
  await session.getState().initialize();
  expect(session.getState()).toMatchObject({
    status: 'unlocked',
    storageError: 'pinStorageError',
  });
  port.status.mockRejectedValueOnce(new Error(code));
  await expect(session.getState().refresh()).rejects.toThrow(code);
  expect(session.getState()).toMatchObject({
    status: 'error',
    storageError: 'databaseKeyError',
  });
});

it('preview deferral skips all PIN reads/verifications, keeps the app accessible and still conceals background content', async () => {
  const port = {
    status: vi.fn(async () => {
      throw new Error('MUST_NOT_READ_PIN');
    }),
    verify: vi.fn(async (_pin: string) => {
      throw new Error('MUST_NOT_DERIVE_PIN');
    }),
  };
  const session = createLockSession(port, () => 100000, false);
  await session.getState().initialize();
  expect(session.getState().status).toBe('unlocked');
  await session.getState().refresh();
  session.getState().lock();
  session.getState().setVisible(false);
  expect(session.getState().visible).toBe(false);
  session.getState().setVisible(true);
  expect(session.getState().status).toBe('unlocked');
  expect(await session.getState().unlock('123456')).toBe('cancelled');
  expect(port.status).not.toHaveBeenCalled();
  expect(port.verify).not.toHaveBeenCalled();
});

it('cold start stays gated until storage is read and requires PIN when enabled', async () => {
  const { session } = fixture();
  expect(session.getState().status).toBe('checking');
  await session.getState().initialize();
  expect(session.getState().status).toBe('locked');
  expect(await session.getState().unlock('123456')).toBe('unlocked');
  expect(session.getState().status).toBe('unlocked');
});

it('allows startup without PIN but fails closed if secure storage is unreadable', async () => {
  const { session, port } = fixture(false);
  await session.getState().initialize();
  expect(session.getState().status).toBe('unlocked');
  port.status.mockRejectedValueOnce(new Error('STORAGE_UNAVAILABLE'));
  await session.getState().initialize();
  expect(session.getState().status).toBe('error');
});

it('conceals immediately, resumes before 60s, locks exactly at 60s and rejects clock rollback', async () => {
  const { session, advance } = fixture();
  await session.getState().initialize();
  await session.getState().unlock('123456');
  session.getState().setVisible(false);
  expect(session.getState().visible).toBe(false);
  advance(59999);
  session.getState().setVisible(true);
  expect(session.getState().status).toBe('unlocked');
  session.getState().setVisible(false);
  advance(60000);
  session.getState().setVisible(true);
  expect(session.getState().status).toBe('locked');
  await session.getState().unlock('123456');
  session.getState().setVisible(false);
  advance(-1);
  session.getState().setVisible(true);
  expect(session.getState().status).toBe('locked');
});

it('a successful verification finishing after backgrounding or manual locking cannot unlock the app', async () => {
  const { session, port } = fixture();
  await session.getState().initialize();
  let finish!: (valid: boolean) => void;
  port.verify.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const verifying = session.getState().unlock('123456');
  session.getState().setVisible(false);
  session.getState().setVisible(true);
  finish(true);
  expect(await verifying).toBe('cancelled');
  expect(session.getState().status).toBe('locked');
});

it('failed verification retains the locked state and publishes persisted retry delay', async () => {
  const { session, port } = fixture();
  await session.getState().initialize();
  port.verify.mockResolvedValueOnce(false);
  port.status.mockResolvedValueOnce({
    enabled: true,
    blockedUntil: 105000,
    attempts: 3,
  });
  expect(await session.getState().unlock('000000')).toBe('invalid');
  expect(session.getState().status).toBe('locked');
  expect(session.getState().blockedUntil).toBe(105000);
});

it('manual lock is immediate and refreshing settings cannot unlock an enabled locked session', async () => {
  const { session } = fixture();
  await session.getState().initialize();
  await session.getState().unlock('123456');
  session.getState().lock();
  await session.getState().refresh();
  expect(session.getState().status).toBe('locked');
});

it('manual locking cancels an in-flight unlock and double-tapping does not start another verifier', async () => {
  const { session, port } = fixture();
  await session.getState().initialize();
  let finish!: (valid: boolean) => void;
  port.verify.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = session.getState().unlock('123456');
  expect(await session.getState().unlock('123456')).toBe('cancelled');
  expect(port.verify).toHaveBeenCalledOnce();
  session.getState().lock();
  finish(true);
  expect(await first).toBe('cancelled');
  expect(session.getState().status).toBe('locked');
});

it('a PIN enabled while concealed requires unlocking, and settings storage errors fail closed', async () => {
  const { session, port } = fixture(false);
  await session.getState().initialize();
  session.getState().setVisible(false);
  port.status.mockResolvedValueOnce({
    enabled: true,
    blockedUntil: 0,
    attempts: 0,
  });
  await session.getState().refresh();
  expect(session.getState().status).toBe('locked');
  port.status.mockRejectedValueOnce(new Error('STORAGE_UNAVAILABLE'));
  await expect(session.getState().refresh()).rejects.toThrow(
    'STORAGE_UNAVAILABLE',
  );
  expect(session.getState().status).toBe('error');
});

it('unlocks with biometrics when enabled, respects lockout, and prevents race-condition unlocks', async () => {
  let now = 100000;
  let bioEnabled = true;
  const port = {
    status: vi.fn(async () => ({ enabled: true, blockedUntil: 0, attempts: 0 })),
    verify: vi.fn(async () => true),
    resetAttempts: vi.fn<() => Promise<void>>(async () => undefined),
  };
  let resolveAuth!: (value: 'success' | 'cancelled' | 'lockout' | 'failed' | 'unavailable') => void;
  const biometrics = {
    isEnabled: vi.fn(async () => bioEnabled),
    setEnabled: vi.fn(async (next: boolean) => {
      bioEnabled = next;
    }),
    authenticate: vi.fn(
      () =>
        new Promise<'success' | 'cancelled' | 'lockout' | 'failed' | 'unavailable'>((resolve) => {
          resolveAuth = resolve;
        }),
    ),
  };
  const session = createLockSession(port, () => now, true, biometrics);
  await session.getState().initialize();
  expect(session.getState().biometricEnabled).toBe(true);
  expect(session.getState().status).toBe('locked');

  // Race condition: backgrounding mid-biometric prompt must cancel unlock
  const inFlight = session.getState().unlockWithBiometrics();
  session.getState().setVisible(false);
  session.getState().setVisible(true);
  resolveAuth('success');
  expect(await inFlight).toBe('cancelled');
  expect(session.getState().status).toBe('locked');

  // Normal biometric unlock succeeds
  biometrics.authenticate.mockResolvedValueOnce('success');
  expect(await session.getState().unlockWithBiometrics()).toBe('unlocked');
  expect(session.getState().status).toBe('unlocked');

  // Disabling biometric toggle persists false and blocks biometric unlock
  await session.getState().setBiometricEnabled(false);
  expect(session.getState().biometricEnabled).toBe(false);
  session.getState().lock();
  expect(await session.getState().unlockWithBiometrics()).toBe('cancelled');

  // Re-enabling works, and lockout window blocks biometric unlock
  await session.getState().setBiometricEnabled(true);
  port.status.mockResolvedValueOnce({
    enabled: true,
    blockedUntil: 120000,
    attempts: 3,
  });
  await session.getState().refresh();
  expect(await session.getState().unlockWithBiometrics()).toBe('lockout');
  now = 120000;
  biometrics.authenticate.mockResolvedValueOnce('success');
  expect(await session.getState().unlockWithBiometrics()).toBe('unlocked');
  expect(port.resetAttempts).toHaveBeenCalledTimes(2);
  expect(session.getState().blockedUntil).toBe(0);

  // Storage failure during resetAttempts does not block a verified biometric unlock
  session.getState().lock();
  port.resetAttempts.mockRejectedValueOnce(new Error('STORAGE_BUSY'));
  biometrics.authenticate.mockResolvedValueOnce('success');
  expect(await session.getState().unlockWithBiometrics()).toBe('unlocked');
  expect(session.getState().status).toBe('unlocked');

  // Race condition: backgrounding while resetAttempts is pending must cancel unlock
  session.getState().lock();
  let resolveReset!: () => void;
  port.resetAttempts.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        resolveReset = resolve;
      }),
  );
  biometrics.authenticate.mockResolvedValueOnce('success');
  const pendingReset = session.getState().unlockWithBiometrics();
  await Promise.resolve();
  session.getState().setVisible(false);
  resolveReset();
  expect(await pendingReset).toBe('cancelled');
  expect(session.getState().status).toBe('locked');
});

it('keeps lock visibility active during iOS inactive and Android blur while biometric prompt is open, but conceals on background', () => {
  expect(
    computeLockVisibility({
      appState: 'inactive',
      focused: true,
      biometricActive: true,
    }),
  ).toBe(true);
  expect(
    computeLockVisibility({
      appState: 'active',
      focused: false,
      biometricActive: true,
    }),
  ).toBe(true);
  expect(
    computeLockVisibility({
      appState: 'background',
      focused: false,
      biometricActive: true,
    }),
  ).toBe(false);
  expect(
    computeLockVisibility({
      appState: 'inactive',
      focused: true,
      biometricActive: false,
    }),
  ).toBe(false);
  expect(
    computeLockVisibility({
      appState: 'active',
      focused: false,
      biometricActive: false,
    }),
  ).toBe(false);
});
