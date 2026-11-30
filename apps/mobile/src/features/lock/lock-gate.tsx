import {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DeleteDataControl } from '@/components/delete-data-control';
import { Screen, styles } from '@/components/screen';
import { GlassCard, GradientBackground } from '@/components/ui';
import { vi } from '@/messages/vi';
import { useApp } from '@/state/app';
import {
  biometricMethodLabel,
  getBiometricCapability,
  isBiometricPromptActive,
  triggerErrorHaptic,
  triggerSuccessHaptic,
  type BiometricCapability,
} from './biometrics';
import { IosPinPad } from './ios-pin-pad';
import { lockSession, useLockSession } from './mobile';
import { computeLockVisibility } from './session';
import { pinErrorMessage, RetryDelay, useRetryCountdown } from './pin-controls';

export function LockGate({ children }: PropsWithChildren) {
  const status = useLockSession((state) => state.status);
  const storageError = useLockSession((state) => state.storageError);
  const visible = useLockSession((state) => state.visible);
  const deleting = useApp((state) => state.deleting);
  const deleteFailed = useApp((state) => state.deleteFailed);
  const deleteData = useApp((state) => state.deleteData);
  const { colors } = useTheme();
  useEffect(() => {
    let current = AppState.currentState;
    let focused = true;
    const update = () => {
      const biometricActive =
        lockSession.getState().biometricPromptActive ||
        isBiometricPromptActive();
      lockSession.getState().setVisible(
        computeLockVisibility({
          appState: current,
          focused,
          biometricActive,
        }),
      );
    };
    const change = AppState.addEventListener('change', (next) => {
      current = next;
      update();
    });
    const blur =
      Platform.OS === 'android'
        ? AppState.addEventListener('blur', () => {
            focused = false;
            update();
          })
        : undefined;
    const focus =
      Platform.OS === 'android'
        ? AppState.addEventListener('focus', () => {
            focused = true;
            update();
          })
        : undefined;
    update();
    void lockSession.getState().initialize();
    return () => {
      change.remove();
      blur?.remove();
      focus?.remove();
    };
  }, []);

  let content = children;
  if (deleting)
    content = (
      <Screen title={vi.appName} hasTabBar={false}>
        <ActivityIndicator />
        <Text>{vi.deletingData}</Text>
      </Screen>
    );
  else if (deleteFailed)
    content = (
      <Screen title={vi.appName} hasTabBar={false}>
        <Text accessibilityRole="alert">{vi.deleteError}</Text>
        <Button hitSlop={4} onPress={deleteData}>
          {vi.retry}
        </Button>
      </Screen>
    );
  else if (status === 'checking')
    content = (
      <Screen title={vi.appName} hasTabBar={false}>
        <ActivityIndicator />
        <Text>{vi.pinChecking}</Text>
      </Screen>
    );
  else if (status === 'error')
    content = (
      <Screen title={vi.lockTitle} hasTabBar={false}>
        <Text accessibilityRole="alert">{vi[storageError]}</Text>
        <Button
          hitSlop={4}
          contentStyle={styles.button}
          onPress={() => lockSession.getState().initialize()}
        >
          {vi.retry}
        </Button>
        {storageError === 'pinStorageError' && (
          <Text>{vi.pinForgotDescription}</Text>
        )}
        <DeleteDataControl />
      </Screen>
    );
  else if (status === 'locked') content = <UnlockScreen />;

  // shortcut: AppState concealment is best effort; add native snapshot protection before release.
  return (
    <View style={styles.fill}>
      <View
        style={[styles.fill, { opacity: visible ? 1 : 0 }]}
        pointerEvents={visible ? 'auto' : 'none'}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      >
        {content}
      </View>
      {!visible && (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.background },
          ]}
        >
          <Screen title={vi.appName} hasTabBar={false}>
            <Text>{vi.contentHidden}</Text>
          </Screen>
        </View>
      )}
    </View>
  );
}

function UnlockScreen() {
  const busy = useLockSession((state) => state.busy);
  const visible = useLockSession((state) => state.visible);
  const biometricEnabled = useLockSession((state) => state.biometricEnabled);
  const blockedUntil = useLockSession((state) => state.blockedUntil);
  const remainingLockout = useRetryCountdown(blockedUntil);
  const isDelayed = remainingLockout > 0;
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [errorTrigger, setErrorTrigger] = useState(0);
  const [forgotten, setForgotten] = useState(false);
  const [capability, setCapability] = useState<BiometricCapability>({
    available: false,
    enrolled: false,
    kind: 'none',
  });
  const autoPromptedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void getBiometricCapability().then((result) => {
      if (active) setCapability(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const triggerBiometricUnlock = useCallback(async () => {
    setError('');
    const result = await lockSession.getState().unlockWithBiometrics();
    if (result === 'unlocked') {
      triggerSuccessHaptic();
      return;
    }
    if (result === 'lockout') {
      triggerErrorHaptic();
      setError(vi.biometricLockout);
      return;
    }
    if (result === 'failed') {
      triggerErrorHaptic();
      const method = biometricMethodLabel(capability.kind);
      setError(vi.biometricFailed.replace('{method}', method));
    }
  }, [capability.kind]);

  useEffect(() => {
    if (!visible) {
      autoPromptedRef.current = false;
      return;
    }
    if (
      !autoPromptedRef.current &&
      biometricEnabled &&
      capability.available &&
      Date.now() >= blockedUntil
    ) {
      autoPromptedRef.current = true;
      void triggerBiometricUnlock();
    }
  }, [
    visible,
    biometricEnabled,
    capability.available,
    blockedUntil,
    triggerBiometricUnlock,
  ]);

  const handlePinComplete = async (enteredPin: string) => {
    setError('');
    try {
      const result = await lockSession.getState().unlock(enteredPin);
      if (result === 'unlocked') {
        triggerSuccessHaptic();
        return;
      }
      if (result === 'invalid') {
        triggerErrorHaptic();
        setError(vi.pinWrong);
        setErrorTrigger((count) => count + 1);
        setPin('');
      }
    } catch (err) {
      triggerErrorHaptic();
      setError(pinErrorMessage(err));
      setErrorTrigger((count) => count + 1);
      setPin('');
    }
  };

  const canUseBiometrics =
    biometricEnabled && capability.available && !isDelayed;

  return (
    <View style={styles.fill}>
      <GradientBackground />
      <SafeAreaView style={unlockStyles.safeArea}>
        <ScrollView
          contentContainerStyle={unlockStyles.scrollContent}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <IosPinPad
            title={vi.lockTitle}
            subtitle={vi.pinEnterPrompt}
            value={isDelayed ? '' : pin}
            onChange={(next) => {
              if (error) setError('');
              setPin(next);
            }}
            onComplete={handlePinComplete}
            error={isDelayed ? vi.pinDelayed : error}
            errorTrigger={errorTrigger}
            busy={busy}
            disabled={isDelayed}
            biometricKind={capability.kind}
            showBiometric={canUseBiometrics}
            onBiometricPress={() => void triggerBiometricUnlock()}
            secondaryActionLabel={vi.pinForgot}
            onSecondaryAction={() => setForgotten(true)}
          />
          <View style={unlockStyles.footer}>
            <RetryDelay />
          </View>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={forgotten && visible}
        transparent
        animationType="fade"
        presentationStyle="overFullScreen"
        onRequestClose={() => setForgotten(false)}
      >
        <KeyboardAvoidingView
          style={unlockStyles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={unlockStyles.modalScroll}
            contentContainerStyle={unlockStyles.modalScrollContent}
            keyboardShouldPersistTaps="handled"
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setForgotten(false)}
              accessibilityRole="button"
              accessibilityLabel={vi.close}
            />
            <GlassCard
              variant="elevated"
              radius="xl"
              padding={20}
              style={unlockStyles.forgotCard}
            >
              <Text
                accessibilityRole="header"
                variant="titleMedium"
                style={{ fontWeight: '700' }}
              >
                {vi.pinForgot}
              </Text>
              <Text variant="bodyMedium">{vi.pinForgotDescription}</Text>
              <DeleteDataControl />
              <Button
                hitSlop={4}
                mode="outlined"
                contentStyle={styles.button}
                onPress={() => setForgotten(false)}
              >
                {vi.close}
              </Button>
            </GlassCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const unlockStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
    gap: 16,
  },
  footer: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 12,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  forgotCard: {
    width: '100%',
    maxWidth: 360,
    gap: 12,
  },
});
