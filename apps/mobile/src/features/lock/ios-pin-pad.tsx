import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import PlatformIcon from '@/components/platform-icon';
import { useDesignTheme } from '@/components/ui';
import { vi } from '@/messages/vi';
import { usePreferences } from '@/state/preferences';
import {
  biometricMethodLabel,
  triggerKeyHaptic,
  type BiometricKind,
} from './biometrics';
import { PIN_LENGTH } from './service';

export interface KeypadDigit {
  digit: string;
  letters: string;
}

export const IOS_KEYPAD_ROWS: readonly (readonly KeypadDigit[])[] = [
  [
    { digit: '1', letters: '' },
    { digit: '2', letters: 'ABC' },
    { digit: '3', letters: 'DEF' },
  ],
  [
    { digit: '4', letters: 'GHI' },
    { digit: '5', letters: 'JKL' },
    { digit: '6', letters: 'MNO' },
  ],
  [
    { digit: '7', letters: 'PQRS' },
    { digit: '8', letters: 'TUV' },
    { digit: '9', letters: 'WXYZ' },
  ],
];

/** Determines whether circular keypad buttons should render with iOS 26+ Liquid Glass. */
export function shouldUsePinPadLiquidGlass(
  platformOs: string = Platform.OS,
  liquidGlassAvailable: boolean = isLiquidGlassAvailable(),
): boolean {
  return platformOs === 'ios' && liquidGlassAvailable;
}

export interface IosPinPadProps {
  title: string;
  subtitle?: string;
  value: string;
  onChange(next: string): void;
  onComplete?(pin: string): void;
  error?: string;
  errorTrigger?: number;
  busy?: boolean;
  disabled?: boolean;
  biometricKind?: BiometricKind;
  showBiometric?: boolean;
  onBiometricPress?(): void;
  secondaryActionLabel?: string;
  onSecondaryAction?(): void;
  compact?: boolean;
}

/**
 * Native iOS-style 6-digit passcode entry pad with animated dots, circular keypad,
 * Liquid Glass surface on iOS 26+, haptic feedback, and biometric trigger slot.
 */
export function IosPinPad({
  title,
  subtitle,
  value,
  onChange,
  onComplete,
  error,
  errorTrigger = 0,
  busy = false,
  disabled = false,
  biometricKind = 'none',
  showBiometric = false,
  onBiometricPress,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
}: IosPinPadProps) {
  const colors = useDesignTheme();
  const mode = usePreferences((state) => state.themeMode);
  const { width } = useWindowDimensions();
  const shakeX = useSharedValue(0);
  const useGlass = shouldUsePinPadLiquidGlass();

  const keySize = compact
    ? Math.min(68, Math.max(58, Math.floor((width - 112) / 3)))
    : Math.min(78, Math.max(64, Math.floor((width - 104) / 3)));
  const keyGap = compact ? 16 : 20;
  const rowGap = compact ? 12 : 16;

  useEffect(() => {
    if (errorTrigger <= 0) return;
    shakeX.value = withSequence(
      withTiming(-12, { duration: 45 }),
      withTiming(12, { duration: 45 }),
      withTiming(-9, { duration: 45 }),
      withTiming(9, { duration: 45 }),
      withTiming(-4, { duration: 45 }),
      withTiming(0, { duration: 45 }),
    );
  }, [errorTrigger, shakeX]);

  const dotsAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const interactionDisabled = disabled || busy;

  const handleDigitPress = (digit: string) => {
    if (interactionDisabled || value.length >= PIN_LENGTH) return;
    triggerKeyHaptic();
    const next = value + digit;
    onChange(next);
    if (next.length === PIN_LENGTH) {
      onComplete?.(next);
    }
  };

  const handleBackspace = () => {
    if (interactionDisabled || value.length === 0) return;
    triggerKeyHaptic();
    onChange(value.slice(0, -1));
  };

  const biometricLabel = biometricMethodLabel(biometricKind);
  const biometricIconName =
    biometricKind === 'face' ? 'face-recognition' : 'fingerprint';

  const fallbackFill =
    mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.72)';
  const fallbackPressedFill =
    mode === 'dark' ? 'rgba(255, 255, 255, 0.28)' : 'rgba(20, 32, 51, 0.14)';
  const fallbackBorder =
    mode === 'dark' ? 'rgba(255, 255, 255, 0.18)' : 'rgba(20, 32, 51, 0.1)';
  const inkColor = interactionDisabled
    ? colors.text.muted
    : colors.text.primary;
  const subInkColor = colors.text.secondary;

  const renderDigitKey = (item: KeypadDigit) => {
    const label = item.letters
      ? `${item.digit}, ${item.letters}`
      : item.digit;

    const innerContent = (
      <View style={pinStyles.keyLabelWrap}>
        <Text
          style={[
            pinStyles.digitText,
            { color: inkColor, fontSize: compact ? 26 : 30 },
          ]}
        >
          {item.digit}
        </Text>
        {!!item.letters && (
          <Text style={[pinStyles.lettersText, { color: subInkColor }]}>
            {item.letters}
          </Text>
        )}
      </View>
    );

    return (
      <Pressable
        key={item.digit}
        disabled={interactionDisabled}
        onPress={() => handleDigitPress(item.digit)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: interactionDisabled }}
        testID={`pin-key-${item.digit}`}
        style={({ pressed }) => [
          pinStyles.keyButton,
          {
            width: keySize,
            height: keySize,
            borderRadius: keySize / 2,
          },
          !useGlass && {
            backgroundColor: pressed ? fallbackPressedFill : fallbackFill,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: fallbackBorder,
          },
        ]}
      >
        {useGlass ? (
          <GlassView
            glassEffectStyle="regular"
            isInteractive
            style={[
              pinStyles.glassFill,
              {
                width: keySize,
                height: keySize,
                borderRadius: keySize / 2,
              },
            ]}
          >
            {innerContent}
          </GlassView>
        ) : (
          innerContent
        )}
      </Pressable>
    );
  };

  const dotsAccessibilityLabel = vi.pinDotsProgress
    .replace('{count}', String(value.length))
    .replace('{total}', String(PIN_LENGTH));

  return (
    <View style={[pinStyles.container, compact && pinStyles.containerCompact]}>
      <View style={pinStyles.header}>
        {!compact && (
          <View
            style={[
              pinStyles.lockBadge,
              { backgroundColor: colors.brand.primarySoft },
            ]}
          >
            <PlatformIcon
              name="lock-outline"
              size={22}
              color={colors.brand.primaryStrong}
            />
          </View>
        )}
        <Text
          accessibilityRole="header"
          variant={compact ? 'titleMedium' : 'headlineSmall'}
          style={[pinStyles.title, { color: colors.text.primary }]}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text
            variant="bodyMedium"
            style={[pinStyles.subtitle, { color: colors.text.secondary }]}
          >
            {subtitle}
          </Text>
        )}
      </View>

      <Animated.View
        accessible
        accessibilityRole="text"
        accessibilityLabel={dotsAccessibilityLabel}
        style={[pinStyles.dotsRow, dotsAnimatedStyle]}
        testID="pin-dots"
      >
        {Array.from({ length: PIN_LENGTH }).map((_, index) => {
          const filled = index < value.length;
          return (
            <View
              key={index}
              style={[
                pinStyles.dot,
                {
                  borderColor: error
                    ? colors.finance.expense
                    : colors.text.primary,
                  backgroundColor: filled
                    ? error
                      ? colors.finance.expense
                      : colors.text.primary
                    : 'transparent',
                },
              ]}
            />
          );
        })}
      </Animated.View>

      <View style={pinStyles.feedbackSlot}>
        {busy ? (
          <ActivityIndicator size="small" color={colors.brand.primaryStrong} />
        ) : error ? (
          <Text
            accessibilityRole="alert"
            variant="bodySmall"
            style={[pinStyles.errorText, { color: colors.finance.expense }]}
          >
            {error}
          </Text>
        ) : null}
      </View>

      <View style={[pinStyles.keypad, { gap: rowGap }]}>
        {IOS_KEYPAD_ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={[pinStyles.keypadRow, { gap: keyGap }]}>
            {row.map(renderDigitKey)}
          </View>
        ))}

        <View style={[pinStyles.keypadRow, { gap: keyGap }]}>
          <View
            style={[
              pinStyles.sideSlot,
              { width: keySize, height: keySize },
            ]}
          >
            {showBiometric && biometricKind !== 'none' && onBiometricPress ? (
              <Pressable
                disabled={interactionDisabled}
                onPress={() => {
                  triggerKeyHaptic();
                  onBiometricPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={vi.biometricUnlockAction.replace(
                  '{method}',
                  biometricLabel,
                )}
                accessibilityState={{ disabled: interactionDisabled }}
                testID="pin-biometric-button"
                style={({ pressed }) => [
                  pinStyles.actionCircle,
                  {
                    width: keySize,
                    height: keySize,
                    borderRadius: keySize / 2,
                    backgroundColor: pressed
                      ? fallbackPressedFill
                      : 'transparent',
                  },
                ]}
              >
                <PlatformIcon
                  name={biometricIconName}
                  size={30}
                  color={
                    interactionDisabled
                      ? colors.text.muted
                      : colors.brand.primaryStrong
                  }
                />
              </Pressable>
            ) : null}
          </View>

          {renderDigitKey({ digit: '0', letters: '' })}

          <View
            style={[
              pinStyles.sideSlot,
              { width: keySize, height: keySize },
            ]}
          >
            {value.length > 0 ? (
              <Pressable
                disabled={interactionDisabled}
                onPress={handleBackspace}
                accessibilityRole="button"
                accessibilityLabel={vi.pinDeleteDigit}
                accessibilityState={{ disabled: interactionDisabled }}
                testID="pin-backspace-button"
                style={({ pressed }) => [
                  pinStyles.actionCircle,
                  {
                    width: keySize,
                    height: keySize,
                    borderRadius: keySize / 2,
                    backgroundColor: pressed
                      ? fallbackPressedFill
                      : 'transparent',
                  },
                ]}
              >
                <PlatformIcon
                  name="backspace-outline"
                  size={26}
                  color={inkColor}
                />
              </Pressable>
            ) : secondaryActionLabel && onSecondaryAction ? (
              <Pressable
                disabled={busy}
                onPress={onSecondaryAction}
                accessibilityRole="button"
                accessibilityLabel={secondaryActionLabel}
                accessibilityState={{ disabled: busy }}
                testID="pin-secondary-action"
                style={pinStyles.secondaryButton}
              >
                <Text
                  variant="labelLarge"
                  numberOfLines={2}
                  style={[
                    pinStyles.secondaryText,
                    { color: colors.text.secondary },
                  ]}
                >
                  {secondaryActionLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const pinStyles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    gap: 16,
  },
  containerCompact: {
    gap: 12,
  },
  header: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  lockBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontWeight: '600',
    textAlign: 'center',
  },
  subtitle: {
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    marginTop: 4,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
  },
  feedbackSlot: {
    minHeight: 24,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  errorText: {
    textAlign: 'center',
    fontWeight: '500',
  },
  keypad: {
    alignItems: 'center',
    marginTop: 4,
  },
  keypadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyButton: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glassFill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabelWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: {
    fontWeight: '400',
    lineHeight: 34,
    includeFontPadding: false,
  },
  lettersText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.4,
    marginTop: -2,
  },
  sideSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButton: {
    paddingHorizontal: 6,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    textAlign: 'center',
    fontWeight: '500',
  },
});
