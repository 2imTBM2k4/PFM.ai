import { useTransientState } from '@/hooks/use-transient-state';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Divider,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import PlatformIcon from '@/components/platform-icon';
import { styles } from '@/components/screen';
import { useDesignTheme } from '@/components/ui';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { vi } from '@/messages/vi';
import { logAppEvent } from '@/services/logger';
import {
  authenticateWithBiometrics,
  biometricMethodLabel,
  getBiometricCapability,
  triggerErrorHaptic,
  triggerSuccessHaptic,
  type BiometricCapability,
} from './biometrics';
import { IosPinPad } from './ios-pin-pad';
import {
  checkPinStorage,
  isPinDeferred,
  lockSession,
  pinLock,
  useLockSession,
} from './mobile';
import { PIN_LENGTH } from './service';

export function pinErrorMessage(error: unknown) {
  switch (error instanceof Error ? error.message : '') {
    case 'PIN_INVALID':
      return vi.pinInvalid;
    case 'PIN_DELAYED':
      return vi.pinDelayed;
    default:
      return vi.pinStorageError;
  }
}

export function PinField({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}) {
  return (
    <TextInput
      mode="outlined"
      label={label}
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      secureTextEntry
      keyboardType="number-pad"
      maxLength={PIN_LENGTH}
      autoComplete="off"
      textContentType="none"
      autoCorrect={false}
      disabled={disabled}
    />
  );
}

/** Returns remaining lockout delay in whole seconds (0 when unlocked to retry). */
export function computeRemainingLockoutSeconds(
  blockedUntil: number,
  now: number,
): number {
  return Math.max(0, Math.ceil((blockedUntil - now) / 1000));
}

/** Formats remaining lockout seconds with explicit seconds/minutes units. */
export function formatLockoutDuration(remainingSeconds: number): string {
  const total = Math.max(0, Math.ceil(remainingSeconds));
  if (total < 60) {
    return vi.pinWaitSeconds.replace('{seconds}', String(total));
  }
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (seconds === 0) {
    return vi.pinWaitMinutes.replace('{minutes}', String(minutes));
  }
  return vi.pinWaitMinutesSeconds
    .replace('{minutes}', String(minutes))
    .replace('{seconds}', String(seconds));
}

/** Tracks the active PIN lockout countdown in seconds and stops ticking at zero. */
export function useRetryCountdown(blockedUntil: number): number {
  const [state, setState] = useState(() => ({
    blockedUntil,
    remaining:
      blockedUntil > 0
        ? computeRemainingLockoutSeconds(blockedUntil, Date.now())
        : 0,
  }));
  useEffect(() => {
    const sync = () => {
      const next =
        blockedUntil > 0
          ? computeRemainingLockoutSeconds(blockedUntil, Date.now())
          : 0;
      setState((prev) =>
        prev.blockedUntil === blockedUntil && prev.remaining === next
          ? prev
          : { blockedUntil, remaining: next },
      );
      return next;
    };
    const immediate = setTimeout(sync, 0);
    if (blockedUntil <= Date.now()) {
      return () => clearTimeout(immediate);
    }
    const interval = setInterval(() => {
      if (sync() <= 0) {
        clearInterval(interval);
      }
    }, 250);
    return () => {
      clearTimeout(immediate);
      clearInterval(interval);
    };
  }, [blockedUntil]);
  if (blockedUntil <= 0 || state.blockedUntil !== blockedUntil) return 0;
  return state.remaining;
}

export function RetryDelay() {
  const blockedUntil = useLockSession((state) => state.blockedUntil);
  const remaining = useRetryCountdown(blockedUntil);
  const colors = useDesignTheme();
  return remaining > 0 ? (
    <View style={{ alignItems: 'center' }}>
      <Text
        accessibilityLiveRegion="polite"
        variant="labelLarge"
        style={[
          styles.number,
          { color: colors.finance.expense, fontWeight: '700' },
        ]}
      >
        {formatLockoutDuration(remaining)}
      </Text>
    </View>
  ) : null;
}

export function PinSettings() {
  if (isPinDeferred)
    return (
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" variant="titleMedium">
          {vi.pinDeferredTitle}
        </Text>
        <Text>{vi.pinDeferredDescription}</Text>
      </View>
    );
  return <ActivePinSettings />;
}

function ActivePinSettings() {
  const enabled = useLockSession((state) => state.enabled);
  const biometricEnabled = useLockSession((state) => state.biometricEnabled);
  const [mode, setMode] = useState<'enable' | 'change' | 'disable' | null>(
    null,
  );
  const [saved, setSaved] = useTransientState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [biometricError, setBiometricError] = useState('');
  const [capability, setCapability] = useState<BiometricCapability>({
    available: false,
    enrolled: false,
    kind: 'none',
  });
  const colors = useDesignTheme();

  useEffect(() => {
    let active = true;
    void getBiometricCapability().then((result) => {
      if (active) setCapability(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const methodLabel = biometricMethodLabel(capability.kind);
  const biometricIcon =
    capability.kind === 'face' ? 'face-recognition' : 'fingerprint';

  const handleBiometricToggle = async (nextEnabled: boolean) => {
    if (biometricBusy) return;
    setBiometricError('');
    setBiometricBusy(true);
    try {
      if (nextEnabled) {
        const outcome = await authenticateWithBiometrics({
          promptMessage: vi.biometricEnablePrompt.replace(
            '{method}',
            methodLabel,
          ),
          cancelLabel: vi.cancel,
        });
        if (outcome !== 'success') {
          if (outcome === 'failed') {
            setBiometricError(
              vi.biometricFailed.replace('{method}', methodLabel),
            );
          } else if (outcome === 'lockout') {
            setBiometricError(vi.biometricLockout);
          }
          return;
        }
      }
      await lockSession.getState().setBiometricEnabled(nextEnabled);
      triggerSuccessHaptic();
    } catch {
      setBiometricError(vi.pinStorageError);
    } finally {
      setBiometricBusy(false);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <Text accessibilityRole="header" variant="titleMedium">
        {enabled ? vi.pinEnabled : vi.pinDisabled}
      </Text>
      <Text>{vi.pinDescription}</Text>
      {saved && <Text accessibilityLiveRegion="polite">{vi.pinSaved}</Text>}
      {mode ? (
        <PinForm
          mode={mode}
          onDone={() => {
            setMode(null);
            setSaved(true);
          }}
          onCancel={() => setMode(null)}
        />
      ) : enabled ? (
        <>
          <Divider />
          <View style={controlStyles.biometricRow}>
            <View style={controlStyles.biometricLabelWrap}>
              <PlatformIcon
                name={biometricIcon}
                size={22}
                color={colors.brand.primaryStrong}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleSmall">
                  {vi.biometricToggleTitle.replace('{method}', methodLabel)}
                </Text>
                <Text
                  variant="bodySmall"
                  style={{ color: colors.text.secondary }}
                >
                  {capability.available
                    ? vi.biometricToggleHint.replace('{method}', methodLabel)
                    : vi.biometricUnavailableHint}
                </Text>
              </View>
            </View>
            <Switch
              value={biometricEnabled}
              disabled={!capability.available || biometricBusy}
              onValueChange={(next) => void handleBiometricToggle(next)}
              accessibilityLabel={vi.biometricToggleTitle.replace(
                '{method}',
                methodLabel,
              )}
            />
          </View>
          {!!biometricError && (
            <Text
              accessibilityRole="alert"
              variant="bodySmall"
              style={{ color: colors.finance.expense }}
            >
              {biometricError}
            </Text>
          )}
          <Divider />
          <Button
            hitSlop={4}
            contentStyle={styles.button}
            onPress={() => {
              setSaved(false);
              setMode('change');
            }}
          >
            {vi.pinChange}
          </Button>
          <Button
            hitSlop={4}
            contentStyle={styles.button}
            onPress={() => {
              setSaved(false);
              setMode('disable');
            }}
          >
            {vi.pinDisable}
          </Button>
          <Button
            hitSlop={4}
            contentStyle={styles.button}
            onPress={() => lockSession.getState().lock()}
          >
            {vi.pinLockNow}
          </Button>
        </>
      ) : (
        <Button
          hitSlop={4}
          mode="contained"
          contentStyle={styles.button}
          onPress={() => {
            setSaved(false);
            setMode('enable');
          }}
        >
          {vi.pinEnable}
        </Button>
      )}
    </View>
  );
}

type PinStep = 'current' | 'new' | 'confirm';

function PinForm({
  mode,
  onDone,
  onCancel,
}: {
  mode: 'enable' | 'change' | 'disable';
  onDone(): void;
  onCancel(): void;
}) {
  const initialStep: PinStep = mode === 'enable' ? 'new' : 'current';
  const [step, setStep] = useState<PinStep>(initialStep);
  const [currentPin, setCurrentPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [errorTrigger, setErrorTrigger] = useState(0);
  const [busy, setBusy] = useState(false);
  const [storageResult, setStorageResult] = useState('');
  const blockedUntil = useLockSession((state) => state.blockedUntil);
  const remainingLockout = useRetryCountdown(blockedUntil);
  const isDelayed = step === 'current' && remainingLockout > 0;
  const working = useRef(false);
  const { colors } = useTheme();

  const hasPinInput =
    currentPin.length > 0 || nextPin.length > 0 || input.length > 0;
  const { requestLeave } = useUnsavedChangesGuard({
    id: 'pin-form',
    scope: 'tab',
    routeKey: 'settings',
    dirty: hasPinInput,
    saving: busy,
    hasError: !!error,
    onDiscard: onCancel,
  });

  async function diagnoseStorage() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    setStorageResult('');
    try {
      await checkPinStorage();
      setStorageResult(vi.pinStorageCheckPassed);
    } catch (err) {
      setError(pinErrorMessage(err));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function commitAction(enteredCurrent: string, enteredNext: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      let valid = true;
      if (mode === 'enable') await pinLock.enable(enteredNext);
      else if (mode === 'change')
        valid = await pinLock.change(enteredCurrent, enteredNext);
      else valid = await pinLock.disable(enteredCurrent);
      await lockSession.getState().refresh();
      if (!valid) {
        triggerErrorHaptic();
        setError(vi.pinWrong);
        setErrorTrigger((count) => count + 1);
        setCurrentPin('');
        setNextPin('');
        setInput('');
        setStep('current');
        return;
      }
      triggerSuccessHaptic();
      setCurrentPin('');
      setNextPin('');
      setInput('');
      onDone();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const errorCode = [
        'PIN_RECORD_INVALID',
        'PIN_VERIFIER_INVALID',
        'PIN_SALT_INVALID',
      ].includes(code)
        ? code
        : 'PIN_OPERATION_FAILED';
      logAppEvent('error', { route: 'lock', status: 'failed', errorCode });
      triggerErrorHaptic();
      setError(pinErrorMessage(err));
      setErrorTrigger((count) => count + 1);
      setInput('');
      try {
        await lockSession.getState().refresh();
      } catch {
        /* The session fails closed on storage errors. */
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const handleComplete = (pin: string) => {
    if (step === 'current') {
      if (mode === 'disable') {
        void commitAction(pin, '');
        return;
      }
      setCurrentPin(pin);
      setInput('');
      setStep('new');
      return;
    }
    if (step === 'new') {
      setNextPin(pin);
      setInput('');
      setStep('confirm');
      return;
    }
    if (pin !== nextPin) {
      triggerErrorHaptic();
      setError(vi.pinMismatch);
      setErrorTrigger((count) => count + 1);
      setInput('');
      return;
    }
    void commitAction(currentPin, nextPin);
  };

  const stepTitle =
    step === 'current'
      ? vi.pinEnterCurrentPrompt
      : step === 'new'
        ? vi.pinEnterNewPrompt
        : vi.pinConfirmNewPrompt;

  return (
    <View style={{ gap: 12 }}>
      <IosPinPad
        compact
        title={stepTitle}
        subtitle={step === 'new' ? vi.pinHint : undefined}
        value={input}
        onChange={(next) => {
          if (error) setError('');
          setInput(next);
        }}
        onComplete={handleComplete}
        error={isDelayed ? vi.pinDelayed : error}
        errorTrigger={errorTrigger}
        busy={busy}
        disabled={isDelayed}
        secondaryActionLabel={vi.cancel}
        onSecondaryAction={requestLeave}
      />
      <RetryDelay />
      {__DEV__ && (
        <Button
          hitSlop={4}
          disabled={busy}
          contentStyle={styles.button}
          onPress={diagnoseStorage}
        >
          {vi.pinCheckStorage}
        </Button>
      )}
      {!!storageResult && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.onSurfaceVariant }}
        >
          {storageResult}
        </Text>
      )}
    </View>
  );
}

const controlStyles = StyleSheet.create({
  biometricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  biometricLabelWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
