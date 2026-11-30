import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Divider, IconButton, Switch, Text } from 'react-native-paper';
import type MaterialCommunityIcons from '@/components/platform-icon';
import { IconBadge, Screen, styles } from '@/components/screen';
import { GlassCard } from '@/components/ui';
import {
  DesignSpacing,
  useDesignTheme,
  useFinancePalette,
} from '@/constants/theme';
import {
  isDefaultOverviewLayout,
  type OverviewSectionId,
} from '@/features/overview/overview-layout';
import { useFocusedBackHandler } from '@/hooks/use-focused-back-handler';
import { vi } from '@/messages/vi';
import { usePreferences } from '@/state/preferences';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface SectionMeta {
  title: string;
  hint: string;
  icon: IconName;
}

function getSectionMeta(id: OverviewSectionId): SectionMeta {
  switch (id) {
    case 'wallets':
      return {
        title: vi.overviewSectionWallets,
        hint: vi.overviewSectionWalletsHint,
        icon: 'wallet-outline',
      };
    case 'goals':
      return {
        title: vi.overviewSectionGoals,
        hint: vi.overviewSectionGoalsHint,
        icon: 'flag-checkered',
      };
    case 'analysis':
      return {
        title: vi.overviewSectionAnalysis,
        hint: vi.overviewSectionAnalysisHint,
        icon: 'chart-donut',
      };
    case 'debts':
      return {
        title: vi.overviewSectionDebts,
        hint: vi.overviewSectionDebtsHint,
        icon: 'handshake-outline',
      };
    case 'budgets':
      return {
        title: vi.overviewSectionBudgets,
        hint: vi.overviewSectionBudgetsHint,
        icon: 'chart-pie',
      };
    case 'recent':
      return {
        title: vi.overviewSectionRecent,
        hint: vi.overviewSectionRecentHint,
        icon: 'receipt-text-outline',
      };
  }
}

/**
 * Lets users toggle which sections appear on the Overview screen
 * and reorder their display priority.
 */
export function OverviewSettingsView({ onClose }: { onClose(): void }) {
  const theme = useDesignTheme();
  const palette = useFinancePalette();
  const overviewLayout = usePreferences((state) => state.overviewLayout);
  const setOverviewSectionVisible = usePreferences(
    (state) => state.setOverviewSectionVisible,
  );
  const moveOverviewSection = usePreferences(
    (state) => state.moveOverviewSection,
  );
  const resetOverviewLayout = usePreferences(
    (state) => state.resetOverviewLayout,
  );

  useFocusedBackHandler(() => {
    onClose();
    return true;
  });

  const isDefault = isDefaultOverviewLayout(overviewLayout);

  const badgeTone = (id: OverviewSectionId) => {
    switch (id) {
      case 'wallets':
        return { bg: theme.brand.primarySoft, fg: theme.brand.primaryText };
      case 'goals':
        return { bg: palette.tealSoft, fg: palette.tealInk };
      case 'analysis':
        return { bg: palette.purpleSoft, fg: palette.purpleInk };
      case 'debts':
        return { bg: palette.warningSoft, fg: palette.warningInk };
      case 'budgets':
        return { bg: palette.dangerSoft, fg: palette.dangerInk };
      case 'recent':
        return { bg: theme.card.surfaceSubtle, fg: theme.text.primary };
    }
  };

  return (
    <Screen title={vi.settingsOverviewTitle} onBack={onClose}>
      <GlassCard
        variant="elevated"
        radius="xl"
        padding={DesignSpacing.lg}
        style={{ gap: 12 }}
      >
        <View style={styles.inlineRow}>
          <IconBadge
            icon="view-dashboard-outline"
            bg={theme.brand.primarySoft}
            fg={theme.brand.primaryText}
            size={40}
            iconSize={20}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              variant="titleMedium"
              style={{ fontWeight: '800', color: theme.text.primary }}
            >
              {vi.settingsOverviewTitle}
            </Text>
            <Text
              variant="bodySmall"
              style={{ color: theme.text.secondary, lineHeight: 18 }}
            >
              {vi.settingsOverviewHint}
            </Text>
          </View>
        </View>
      </GlassCard>

      <GlassCard variant="elevated" radius="xl" padding={0}>
        {overviewLayout.map((item, index) => {
          const meta = getSectionMeta(item.id);
          const tone = badgeTone(item.id);
          const isFirst = index === 0;
          const isLast = index === overviewLayout.length - 1;

          return (
            <View key={item.id}>
              {index > 0 && (
                <Divider
                  style={{
                    marginStart: 64,
                    backgroundColor: theme.card.border,
                  }}
                />
              )}
              <View style={localStyles.row}>
                <IconBadge
                  icon={meta.icon}
                  bg={tone.bg}
                  fg={tone.fg}
                  size={36}
                  iconSize={19}
                />
                <View style={localStyles.textWrap}>
                  <Text
                    variant="titleSmall"
                    style={{
                      fontWeight: '700',
                      color: item.visible
                        ? theme.text.primary
                        : theme.text.muted,
                    }}
                  >
                    {meta.title}
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={{ color: theme.text.secondary, lineHeight: 17 }}
                  >
                    {meta.hint}
                  </Text>
                </View>

                <View style={localStyles.reorderGroup}>
                  <IconButton
                    icon="arrow-up"
                    size={18}
                    disabled={isFirst}
                    onPress={() => void moveOverviewSection(item.id, 'up')}
                    accessibilityLabel={vi.settingsOverviewMoveUp.replace(
                      '{section}',
                      meta.title,
                    )}
                    style={localStyles.orderButton}
                  />
                  <IconButton
                    icon="arrow-down"
                    size={18}
                    disabled={isLast}
                    onPress={() => void moveOverviewSection(item.id, 'down')}
                    accessibilityLabel={vi.settingsOverviewMoveDown.replace(
                      '{section}',
                      meta.title,
                    )}
                    style={localStyles.orderButton}
                  />
                </View>

                <Switch
                  value={item.visible}
                  color={theme.brand.primary}
                  accessibilityLabel={meta.title}
                  onValueChange={(next) =>
                    void setOverviewSectionVisible(item.id, next)
                  }
                />
              </View>
            </View>
          );
        })}
      </GlassCard>

      <Button
        mode="outlined"
        disabled={isDefault}
        contentStyle={styles.button}
        onPress={() => void resetOverviewLayout()}
      >
        {vi.settingsOverviewReset}
      </Button>
    </Screen>
  );
}

const localStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignSpacing.md,
    paddingVertical: DesignSpacing.sm,
    gap: 10,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  reorderGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderButton: {
    margin: 0,
    width: 32,
    height: 32,
  },
});
