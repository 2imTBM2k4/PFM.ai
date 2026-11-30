import { Modal, Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { triggerKeyHaptic } from '@/features/lock/biometrics';
import { vi } from '@/messages/vi';
import type { MoneyKeypadKey } from './money-keypad-helpers';

export interface MoneyKeypadSheetProps {
  visible: boolean;
  label?: string;
  displayValue: string;
  currency: 'VND' | 'USD';
  allowNegative: boolean;
  errorText?: string | null;
  onKeyPress(key: MoneyKeypadKey): void;
  onClose(): void;
}

const DIGIT_ROWS: readonly (readonly MoneyKeypadKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

/**
 * Custom numeric keypad sheet shown exclusively for MoneyInput on mobile platforms.
 * Renders inside a transparent Modal so it appears cleanly above formSheet screens and dialogs.
 */
export function MoneyKeypadSheet({
  visible,
  label,
  displayValue,
  currency,
  allowNegative,
  errorText,
  onKeyPress,
  onClose,
}: MoneyKeypadSheetProps) {
  const theme = useTheme();
  const isDark = theme.dark;

  if (!visible) return null;

  const sheetBg = isDark ? theme.colors.surface : '#F2F4F8';
  const keyBg = isDark ? theme.colors.surfaceVariant : '#FFFFFF';
  const keyPressedBg = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(20, 32, 51, 0.08)';
  const accentKeyBg = isDark
    ? theme.colors.primaryContainer
    : 'rgba(32, 138, 239, 0.12)';
  const borderColor = theme.colors.outlineVariant;

  const handlePress = (key: MoneyKeypadKey) => {
    triggerKeyHaptic();
    onKeyPress(key);
  };

  const currencySymbol = currency === 'USD' ? 'USD' : '₫';
  const bottomLeftKey: MoneyKeypadKey = currency === 'USD' ? '.' : '000';
  const bottomLeftLabel = currency === 'USD' ? '.' : '000';
  const bottomLeftA11y =
    currency === 'USD' ? vi.moneyKeypadDecimal : vi.moneyKeypadTripleZero;

  const renderKey = (
    key: MoneyKeypadKey,
    text: string,
    a11yLabel: string,
    accent = false,
  ) => (
    <Pressable
      key={key}
      onPress={() => handlePress(key)}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      testID={`money-key-${key}`}
      style={({ pressed }) => [
        keypadStyles.keyButton,
        {
          backgroundColor: pressed
            ? keyPressedBg
            : accent
              ? accentKeyBg
              : keyBg,
          borderColor,
        },
      ]}
    >
      <Text
        style={[
          keypadStyles.keyText,
          accent && keypadStyles.accentKeyText,
          {
            color: accent ? theme.colors.primary : theme.colors.onSurface,
          },
        ]}
      >
        {text}
      </Text>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      <View style={keypadStyles.overlay}>
        <Pressable
          style={keypadStyles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={vi.moneyKeypadClose}
        />
        <View
          style={[
            keypadStyles.sheet,
            {
              backgroundColor: sheetBg,
              borderTopColor: borderColor,
              paddingBottom: Platform.OS === 'ios' ? 28 : 14,
            },
          ]}
        >
          <View
            style={[
              keypadStyles.header,
              { borderBottomColor: borderColor },
            ]}
          >
            <View style={keypadStyles.previewWrap}>
              {!!label && (
                <Text
                  variant="labelSmall"
                  numberOfLines={1}
                  style={{ color: theme.colors.onSurfaceVariant }}
                >
                  {label}
                </Text>
              )}
              <View style={keypadStyles.amountRow}>
                <Text
                  variant="headlineSmall"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    keypadStyles.amountText,
                    {
                      color: errorText
                        ? theme.colors.error
                        : displayValue
                          ? theme.colors.onSurface
                          : theme.colors.outline,
                    },
                  ]}
                >
                  {displayValue || '0'}
                </Text>
                <Text
                  variant="titleMedium"
                  style={[
                    keypadStyles.currencyText,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {currencySymbol}
                </Text>
              </View>
              {!!errorText && (
                <Text
                  accessibilityRole="alert"
                  variant="labelSmall"
                  numberOfLines={2}
                  style={{ color: theme.colors.error }}
                >
                  {errorText}
                </Text>
              )}
            </View>

            <View style={keypadStyles.headerActions}>
              {allowNegative && (
                <Pressable
                  onPress={() => handlePress('toggle-sign')}
                  accessibilityRole="button"
                  accessibilityLabel={vi.moneyKeypadToggleSign}
                  testID="money-key-toggle-sign"
                  style={[
                    keypadStyles.chipButton,
                    { backgroundColor: keyBg, borderColor },
                  ]}
                >
                  <Text
                    variant="labelLarge"
                    style={{ color: theme.colors.onSurface, fontWeight: '600' }}
                  >
                    ±
                  </Text>
                </Pressable>
              )}
              {currency === 'USD' && (
                <Pressable
                  onPress={() => handlePress('000')}
                  accessibilityRole="button"
                  accessibilityLabel={vi.moneyKeypadTripleZero}
                  testID="money-key-usd-000"
                  style={[
                    keypadStyles.chipButton,
                    { backgroundColor: accentKeyBg, borderColor },
                  ]}
                >
                  <Text
                    variant="labelLarge"
                    style={{
                      color: theme.colors.primary,
                      fontWeight: '700',
                    }}
                  >
                    000
                  </Text>
                </Pressable>
              )}
              {!!displayValue && (
                <Pressable
                  onPress={() => handlePress('clear')}
                  accessibilityRole="button"
                  accessibilityLabel={vi.moneyKeypadClear}
                  testID="money-key-clear"
                  style={[
                    keypadStyles.chipButton,
                    { backgroundColor: keyBg, borderColor },
                  ]}
                >
                  <Text
                    variant="labelMedium"
                    style={{ color: theme.colors.onSurfaceVariant, fontWeight: '600' }}
                  >
                    C
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={vi.moneyKeypadDone}
                testID="money-keypad-done"
                style={[
                  keypadStyles.doneButton,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text
                  variant="labelLarge"
                  style={{ color: theme.colors.onPrimary, fontWeight: '700' }}
                >
                  {vi.moneyKeypadDone}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={keypadStyles.grid}>
            {DIGIT_ROWS.map((row, rowIndex) => (
              <View key={rowIndex} style={keypadStyles.row}>
                {row.map((digit) => renderKey(digit, digit, digit))}
              </View>
            ))}

            <View style={keypadStyles.row}>
              {renderKey(
                bottomLeftKey,
                bottomLeftLabel,
                bottomLeftA11y,
                bottomLeftKey === '000',
              )}
              {renderKey('0', '0', '0')}
              <Pressable
                onPress={() => handlePress('backspace')}
                onLongPress={() => handlePress('clear')}
                accessibilityRole="button"
                accessibilityLabel={vi.moneyKeypadDelete}
                testID="money-key-backspace"
                style={({ pressed }) => [
                  keypadStyles.keyButton,
                  {
                    backgroundColor: pressed ? keyPressedBg : keyBg,
                    borderColor,
                  },
                ]}
              >
                <Text style={[keypadStyles.keyText, { color: theme.colors.onSurface }]}>
                  {'\u232B'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const hairline = 1;

const keypadStyles: Record<string, ViewStyle | TextStyle> = {
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.22)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: hairline,
    paddingTop: 12,
    paddingHorizontal: 12,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingBottom: 10,
    borderBottomWidth: hairline,
    gap: 10,
  },
  previewWrap: {
    flex: 1,
    gap: 2,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  amountText: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  currencyText: {
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipButton: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  keyButton: {
    flex: 1,
    height: 54,
    borderRadius: 12,
    borderWidth: hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 22,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  accentKeyText: {
    fontSize: 20,
    fontWeight: '700',
  },
};
