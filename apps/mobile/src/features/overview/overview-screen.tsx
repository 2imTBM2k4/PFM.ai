import MaterialCommunityIcons from '@/components/platform-icon';
import { useFocusEffect, useRouter } from 'expo-router';
import { budgetBannerItems, monthKey } from '@pfm/domain';
import { formatMoney as formatVnd } from '@/utils/display-money';
import type { TransactionInput } from '@pfm/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  ActivityIndicator,
  Button,
  Divider,
  Text,
} from 'react-native-paper';
import { EmptyStateCard, IconBadge, Screen, styles } from '@/components/screen';
import { AnimatedProgressBar, GlassCard, Pill } from '@/components/ui';
import {
  createSoftShadow,
  DesignRadius,
  DesignSpacing,
  useDesignTheme,
  useFinancePalette,
  walletKindVisual,
} from '@/constants/theme';
import { useResponsiveLayout } from '@/constants/responsive-layout';
import { withDatabase } from '@/data/connection';
import {
  budgetBannerDismissKey,
  dismissBudgetBannerItems,
  filterVisibleBudgetBannerItems,
} from '@/data/budgets';
import { readDashboard, type Dashboard } from '@/data/dashboard';
import { prioritizePinnedWallets } from '@/data/wallets';
import { DEBT_KIND_LABELS } from '@/features/debts/labels';

import { vi } from '@/messages/vi';
import { displayCategoryName, displayWalletName } from '@/messages/seed-labels';
import { useApp } from '@/state/app';
import { usePreferences } from '@/state/preferences';
import { useCurrentDate } from '@/hooks/use-current-date';
import { BudgetBanner } from './budget-banner';
import type { OverviewSectionId } from './overview-layout';
import { formatRecentTransactionTime } from './transaction-time';

/**
 * Home (Overview) screen matching the reference Pastel Sunset + Glassmorphism design.
 * Calculates total balance, month-over-month %, Income/Expenses/Savings cards,
 * AI Assistant Orb card, and Recent Transactions from real local SQLite data.
 */
export function OverviewScreen({
  onWallets,
  onGoals: _onGoals,
}: {
  onWallets(): void;
  onGoals?(): void;
}) {
  const date = useCurrentDate();
  const [data, setData] = useState<Dashboard | null>(null);
  const [dismissedBannerKeys, setDismissedBannerKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const request = useRef(0);
  const hasLoadedOnce = useRef(false);
  const recurringVersion = useApp((state) => state.recurringVersion);
  const palette = useFinancePalette();
  const designTheme = useDesignTheme();
  const { isDuoClosedPortrait, isCompactPhone, isWebDesktop } = useResponsiveLayout();
  const router = useRouter();
  const overviewLayout = usePreferences((state) => state.overviewLayout);

  const load = useCallback(
    async (showSpinner = false) => {
      const id = ++request.current;
      if (showSpinner || !hasLoadedOnce.current) {
        setLoading(true);
      }
      setError(false);
      try {
        const currentMonth = monthKey(date);
        const next = await withDatabase((db) =>
          readDashboard(db, currentMonth),
        );
        if (id !== request.current) return;
        hasLoadedOnce.current = true;
        setData(next);
        setDismissedBannerKeys(next.dismissedBudgetBannerKeys);
        useApp.setState({
          wallets: next.wallets.filter((wallet) => !wallet.is_archived),
        });
      } catch {
        if (id === request.current) setError(true);
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [date],
  );

  useFocusEffect(
    useCallback(() => {
      const frame = requestAnimationFrame(() => {
        void load(false);
      });
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load(false);
      });
      return () => {
        cancelAnimationFrame(frame);
        request.current++;
        listener.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- Automatic transactions change the visible statistics.
    }, [load, recurringVersion]),
  );

  const hideBalance = usePreferences((state) => state.hideBalance);
  const toggleHideBalance = usePreferences((state) => state.toggleHideBalance);

  const activeWallets = data
    ? prioritizePinnedWallets(
        data.wallets.filter((wallet) => !wallet.is_archived),
        data.pinnedWalletIds,
      )
    : [];
  const goals = data?.goals;
  const topGoal = useMemo(() => {
    if (!goals?.length) return null;
    const candidates = goals.filter((g) => g.status !== 'archived');
    if (!candidates.length) return null;
    return [...candidates].sort((a, b) => b.progress - a.progress)[0];
  }, [goals]);
  const visibleBannerItems = data
    ? filterVisibleBudgetBannerItems(
        budgetBannerItems(data.budgets),
        data.current.month,
        dismissedBannerKeys,
      )
    : [];

  const headerActions = (
    <View
      style={[
        localStyles.headerButtons,
        isDuoClosedPortrait && localStyles.verticalHeaderButtons,
        isDuoClosedPortrait && createSoftShadow(designTheme.mode, 'sm'),
        isDuoClosedPortrait && {
          backgroundColor: designTheme.card.surface,
          borderColor: designTheme.card.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={vi.notificationsTitle}
        onPress={() =>
          router.push({ pathname: '/detail', params: { screen: 'alerts' } })
        }
        hitSlop={4}
        style={({ pressed }) => [
          localStyles.circleHeaderBtn,
          isCompactPhone && localStyles.circleHeaderBtnCompact,
          !isDuoClosedPortrait && createSoftShadow(designTheme.mode, 'sm'),
          {
            backgroundColor: isDuoClosedPortrait
              ? pressed
                ? designTheme.brand.primarySoft
                : 'transparent'
              : designTheme.card.surfaceElevated,
            borderColor: isDuoClosedPortrait
              ? 'transparent'
              : designTheme.card.border,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <MaterialCommunityIcons
          name="bell-outline"
          size={20}
          color={designTheme.text.primary}
        />
      </Pressable>
    </View>
  );

  return (
    <Screen
      title={vi.overviewTitle}
      headerRight={isDuoClosedPortrait ? undefined : headerActions}
      rightRail={isDuoClosedPortrait ? headerActions : undefined}
    >
      {loading && !data && (
        <View style={localStyles.centerBox}>
          <ActivityIndicator size="large" accessibilityLabel={vi.loading} />
        </View>
      )}

      {error && (
        <GlassCard enterIndex={0}
          radius="lg"
          style={{
            backgroundColor: palette.dangerSoft,
            borderColor: palette.danger,
          }}
        >
          <Text accessibilityRole="alert" style={{ color: palette.dangerInk }}>
            {vi.overviewLoadError}
          </Text>
          <Button
            hitSlop={4}
            mode="contained-tonal"
            disabled={loading}
            onPress={() => void load(true)}
          >
            {vi.refresh}
          </Button>
        </GlassCard>
      )}

      {data && (
        <>
          <BudgetBanner
            items={visibleBannerItems}
            onPress={() =>
              router.navigate({
                pathname: '/budgets',
                params: { tab: 'budgets' },
              })
            }
            onDismiss={() => {
              const currentMonth = data.current.month;
              const newKeys = visibleBannerItems.map((item) =>
                budgetBannerDismissKey(
                  item.budgetId,
                  item.periodKey ?? currentMonth,
                  item.level,
                ),
              );
              setDismissedBannerKeys((prev) => [
                ...new Set([...prev, ...newKeys]),
              ]);
              void withDatabase((db) =>
                dismissBudgetBannerItems(db, currentMonth, visibleBannerItems),
              ).catch(() => undefined);
            }}
          />

          {(() => {
            const visibleSections = overviewLayout.filter((item) => item.visible);
            if (visibleSections.length === 0) {
              return (
                <GlassCard variant="elevated" radius="xl" padding={20} style={{ gap: 12 }}>
                  <Text variant="bodyMedium" style={{ color: designTheme.text.secondary }}>
                    {vi.settingsOverviewAllHidden}
                  </Text>
                  <Button
                    mode="contained-tonal"
                    onPress={() =>
                      router.push({
                        pathname: '/detail',
                        params: { screen: 'overview-settings' },
                      })
                    }
                  >
                    {vi.settingsOverviewCustomizeAction}
                  </Button>
                </GlassCard>
              );
            }

            const borrowedTotal = data.debts
              .filter((row) => row.direction === 'borrowed')
              .reduce((sum, row) => sum + row.outstanding, 0);
            const lentTotal = data.debts
              .filter((row) => row.direction === 'lent')
              .reduce((sum, row) => sum + row.outstanding, 0);

            const renderSection = (sectionId: OverviewSectionId) => {
              switch (sectionId) {
                case 'wallets':
                  return (
                    <GlassCard enterIndex={1}
            variant="elevated"
            radius={isCompactPhone ? 'lg' : 'xl'}
            padding={isCompactPhone ? 14 : 22}
          >
            <View style={localStyles.heroTopRow}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={localStyles.balanceTitleRow}>
                  <Text
                    variant="labelLarge"
                    style={{
                      color: designTheme.text.secondary,
                      fontWeight: '600',
                    }}
                  >
                    {vi.overviewLiveBalance}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      hideBalance
                        ? vi.overviewShowBalance
                        : vi.overviewHideBalance
                    }
                    onPress={() => void toggleHideBalance()}
                    style={localStyles.eyeIconButton}
                    hitSlop={8}
                  >
                    <MaterialCommunityIcons
                      name={hideBalance ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={designTheme.text.secondary}
                    />
                  </Pressable>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                  style={[
                    styles.number,
                    localStyles.heroBalanceText,
                    isCompactPhone && localStyles.heroBalanceTextCompact,
                    { color: designTheme.text.primary },
                  ]}
                >
                  {hideBalance ? '••••••••' : formatVnd(data.balance)}
                </Text>
              </View>

              {/* Income & Expense in top-right corner of hero card */}
              <View style={localStyles.heroIncomeExpenseBlock}>
                <View
                  style={[
                    localStyles.heroStatPill,
                    isCompactPhone && localStyles.heroStatPillCompact,
                    {
                      backgroundColor: designTheme.finance.incomeSoft,
                      borderColor:
                        designTheme.mode === 'light'
                          ? 'rgba(46, 125, 50, 0.35)'
                          : designTheme.finance.income,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="arrow-bottom-left"
                    size={14}
                    color={designTheme.finance.incomeText}
                  />
                  <Text
                    style={[
                      styles.number,
                      localStyles.heroStatNumber,
                      { color: designTheme.finance.incomeText },
                    ]}
                  >
                    {hideBalance
                      ? '••••••'
                      : `+${formatVnd(data.current.income)}`}
                  </Text>
                </View>

                <View
                  style={[
                    localStyles.heroStatPill,
                    isCompactPhone && localStyles.heroStatPillCompact,
                    {
                      backgroundColor: designTheme.finance.expenseSoft,
                      borderColor:
                        designTheme.mode === 'light'
                          ? 'rgba(211, 47, 47, 0.35)'
                          : designTheme.finance.expense,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="arrow-top-right"
                    size={14}
                    color={designTheme.finance.expenseText}
                  />
                  <Text
                    style={[
                      styles.number,
                      localStyles.heroStatNumber,
                      { color: designTheme.finance.expenseText },
                    ]}
                  >
                    {hideBalance
                      ? '••••••'
                      : `-${formatVnd(data.current.expense)}`}
                  </Text>
                </View>
              </View>
            </View>

            {/* Wallet shortcut + active wallets strip */}
            <View style={[styles.inlineRow, { marginTop: 10 }]}>
              <Pill
                icon="wallet-outline"
                label={vi.manageWallets}
                tone="primary"
                size="sm"
                onPress={onWallets}
              />
            </View>

            {activeWallets.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={localStyles.walletsStrip}
              >
                {activeWallets.map((wallet) => {
                  const visual = walletKindVisual(wallet.kind, palette);
                  return (
                    <Pressable
                      key={wallet.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${displayWalletName(wallet.name)}, ${hideBalance ? vi.overviewBalanceHidden : formatVnd(wallet.balance)}`}
                      onPress={onWallets}
                      style={({ pressed }) => [
                        localStyles.walletMiniCard,
                        createSoftShadow(designTheme.mode, 'sm'),
                        {
                          backgroundColor: designTheme.card.surfaceSubtle,
                          borderColor:
                            designTheme.mode === 'light'
                              ? 'rgba(0, 0, 0, 0.16)'
                              : designTheme.card.border,
                          borderWidth: designTheme.mode === 'light' ? 1.5 : 1,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <IconBadge
                        icon={visual.icon}
                        bg={visual.bg}
                        fg={visual.fg}
                        size={30}
                        iconSize={16}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          variant="labelMedium"

                          style={{
                            color: designTheme.text.secondary,
                            fontWeight: '600',
                          }}
                        >
                          {displayWalletName(wallet.name)}
                        </Text>
                        <Text
                          variant="bodyMedium"

                          style={[
                            styles.number,
                            {
                              color:
                                wallet.balance < 0
                                  ? designTheme.finance.expense
                                  : designTheme.text.primary,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {hideBalance ? '••••••' : formatVnd(wallet.balance)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </GlassCard>
                  );

                case 'goals':
                  return topGoal ? (
                    <>
                      {/* Top Savings Goal Card */}
          {topGoal && (
            <GlassCard enterIndex={2}
              variant="elevated"
              radius="xl"
              padding={18}
              onPress={() =>
                router.navigate({
                  pathname: '/budgets',
                  params: { tab: 'goals' },
                })
              }
              accessibilityLabel={vi.overviewTopGoal}
            >
              <View style={styles.row}>
                <View style={[styles.inlineRow, { flex: 1 }]}>
                  <IconBadge
                    icon="bullseye-arrow"
                    bg={designTheme.finance.savingsSoft}
                    fg={designTheme.finance.savingsText}
                    size={40}
                    iconSize={20}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      variant="labelSmall"
                      style={{
                        color: designTheme.text.secondary,
                        fontWeight: '600',
                      }}
                    >
                      {vi.overviewTopGoal}
                    </Text>
                    <Text
                      variant="titleMedium"

                      style={{
                        fontWeight: '800',
                        color: designTheme.text.primary,
                      }}
                    >
                      {topGoal.name}
                    </Text>
                  </View>
                </View>
                <Pill
                  label={
                    topGoal.status === 'achieved'
                      ? vi.overviewTopGoalAchieved
                      : `${Math.min(100, Math.round((topGoal.progress / topGoal.target_amount) * 100))}%`
                  }
                  tone={topGoal.status === 'achieved' ? 'income' : 'primary'}
                  size="sm"
                />
              </View>

              <View style={{ marginTop: 12, gap: 6 }}>
                <View style={styles.row}>
                  <Text
                    variant="bodySmall"
                    style={{ color: designTheme.text.secondary }}
                  >
                    {vi.overviewTopGoalProgress}:{' '}
                    <Text
                      style={[
                        styles.number,
                        {
                          fontWeight: '700',
                          color: designTheme.text.primary,
                        },
                      ]}
                    >
                      {hideBalance ? '••••••' : formatVnd(topGoal.progress)}
                    </Text>
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={[styles.number, { color: designTheme.text.muted }]}
                  >
                    / {formatVnd(topGoal.target_amount)}
                  </Text>
                </View>
                <AnimatedProgressBar
                  progress={Math.min(
                    1,
                    topGoal.progress / topGoal.target_amount,
                  )}
                  color={
                    topGoal.status === 'achieved'
                      ? designTheme.finance.income
                      : designTheme.brand.primary
                  }
                  style={localStyles.categoryProgressBar}
                />
              </View>
            </GlassCard>
          )}
                    </>
                  ) : (
                    <GlassCard
                      variant="elevated"
                      radius="xl"
                      padding={18}
                      onPress={() =>
                        router.navigate({
                          pathname: '/budgets',
                          params: { tab: 'goals' },
                        })
                      }
                      accessibilityLabel={vi.overviewSectionGoals}
                    >
                      <View style={styles.row}>
                        <View style={styles.inlineRow}>
                          <IconBadge
                            icon="flag-checkered"
                            bg={palette.tealSoft}
                            fg={palette.tealInk}
                            size={34}
                            iconSize={18}
                          />
                          <View style={{ gap: 2 }}>
                            <Text
                              variant="titleMedium"
                              style={{ fontWeight: '800', color: designTheme.text.primary }}
                            >
                              {vi.overviewSectionGoals}
                            </Text>
                            <Text variant="bodySmall" style={{ color: designTheme.text.secondary }}>
                              {vi.overviewGoalsEmpty}
                            </Text>
                          </View>
                        </View>
                        <MaterialCommunityIcons
                          name="chevron-right"
                          size={20}
                          color={designTheme.text.muted}
                        />
                      </View>
                    </GlassCard>
                  );

                case 'analysis':
                  return (
                    <>
                      {/* Phân tích chi tiêu: positioned right below Thu trừ chi */}
          <GlassCard enterIndex={3}
            variant="elevated"
            radius="xl"
            padding={18}
            onPress={() =>
              router.navigate({
                pathname: '/budgets',
                params: { tab: 'stats' },
              })
            }
            accessibilityLabel={vi.overviewAnalysis}
          >
            <View style={styles.row}>
              <View style={[styles.inlineRow, { flex: 1 }]}>
                <IconBadge
                  icon="chart-donut"
                  bg={designTheme.brand.primarySoft}
                  fg={designTheme.brand.primaryText}
                  size={42}
                  iconSize={22}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    variant="titleMedium"
                    style={{
                      fontWeight: '800',
                      color: designTheme.text.primary,
                    }}
                  >
                    {vi.overviewAnalysis}
                  </Text>
                  <Text
                    variant="bodySmall"
                    style={{ color: designTheme.text.secondary }}
                  >
                    {vi.overviewAnalysisHint}
                  </Text>
                </View>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={24}
                color={designTheme.text.muted}
              />
            </View>

            {data.topCategories.length > 0 && (
              <View style={{ marginTop: 14, gap: 8 }}>
                <Divider style={{ backgroundColor: palette.borderSubtle }} />
                <View style={{ gap: 8, marginTop: 4 }}>
                  {data.topCategories.slice(0, 3).map((cat) => {
                    const totalExpense = data.current.expense || 1;
                    const pct = Math.round((cat.amount / totalExpense) * 100);
                    return (
                      <View key={cat.id ?? cat.name} style={{ gap: 4 }}>
                        <View style={styles.row}>
                          <Text
                            variant="labelMedium"

                            style={{
                              color: designTheme.text.primary,
                              fontWeight: '600',
                              flex: 1,
                            }}
                          >
                            {cat.name
                              ? displayCategoryName(cat.name)
                              : vi.transactionUncategorized}
                          </Text>
                          <Text
                            variant="labelMedium"
                            style={[
                              styles.number,
                              {
                                color: designTheme.text.secondary,
                                fontWeight: '700',
                              },
                            ]}
                          >
                            {formatVnd(cat.amount)} ({pct}%)
                          </Text>
                        </View>
                        <AnimatedProgressBar
                          progress={Math.min(1, cat.amount / totalExpense)}
                          color={designTheme.brand.primary}
                          style={localStyles.categoryProgressBar}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </GlassCard>
                    </>
                  );

                case 'debts':
                  return (
                    <GlassCard
                      variant="elevated"
                      radius="xl"
                      padding={18}
                      onPress={() =>
                        router.push({
                          pathname: '/detail',
                          params: { screen: 'debts' },
                        })
                      }
                      accessibilityLabel={vi.overviewSectionDebts}
                    >
                      <View style={{ gap: 14 }}>
                        <View style={styles.row}>
                          <View style={styles.inlineRow}>
                            <IconBadge
                              icon="handshake-outline"
                              bg={palette.warningSoft}
                              fg={palette.warningInk}
                              size={36}
                              iconSize={19}
                            />
                            <View style={{ gap: 2 }}>
                              <Text
                                variant="titleMedium"
                                accessibilityRole="header"
                                style={{ fontWeight: '800', color: designTheme.text.primary }}
                              >
                                {vi.overviewSectionDebts}
                              </Text>
                              {data.debts.length > 0 && (
                                <Text variant="bodySmall" style={{ color: designTheme.text.secondary }}>
                                  {vi.overviewDebtsCount.replace('{count}', String(data.debts.length))}
                                </Text>
                              )}
                            </View>
                          </View>
                          <Pill
                            label={vi.overviewOpenDebts}
                            tone="primary"
                            onPress={() =>
                              router.push({
                                pathname: '/detail',
                                params: { screen: 'debts' },
                              })
                            }
                          />
                        </View>

                        {data.debts.length === 0 ? (
                          <Text variant="bodySmall" style={{ color: designTheme.text.secondary }}>
                            {vi.overviewDebtsEmpty}
                          </Text>
                        ) : (
                          <View style={{ flexDirection: 'row', gap: 10 }}>
                            <View
                              style={{
                                flex: 1,
                                borderRadius: DesignRadius.lg,
                                padding: 12,
                                backgroundColor: designTheme.finance.expenseSoft,
                                gap: 4,
                              }}
                            >
                              <Text
                                variant="labelMedium"
                                style={{ color: designTheme.finance.expenseText, fontWeight: '700' }}
                              >
                                {vi.overviewDebtsBorrowed}
                              </Text>
                              <Text
                                variant="titleMedium"
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                style={[
                                  styles.number,
                                  { color: designTheme.finance.expense, fontWeight: '800' },
                                ]}
                              >
                                {hideBalance ? vi.overviewBalanceHidden : formatVnd(borrowedTotal)}
                              </Text>
                            </View>

                            <View
                              style={{
                                flex: 1,
                                borderRadius: DesignRadius.lg,
                                padding: 12,
                                backgroundColor: designTheme.finance.incomeSoft,
                                gap: 4,
                              }}
                            >
                              <Text
                                variant="labelMedium"
                                style={{ color: designTheme.finance.incomeText, fontWeight: '700' }}
                              >
                                {vi.overviewDebtsLent}
                              </Text>
                              <Text
                                variant="titleMedium"
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                style={[
                                  styles.number,
                                  { color: designTheme.finance.income, fontWeight: '800' },
                                ]}
                              >
                                {hideBalance ? vi.overviewBalanceHidden : formatVnd(lentTotal)}
                              </Text>
                            </View>
                          </View>
                        )}
                      </View>
                    </GlassCard>
                  );

                case 'budgets':
                  return (
                    <GlassCard
                      variant="elevated"
                      radius="xl"
                      padding={18}
                      onPress={() =>
                        router.push({
                          pathname: '/detail',
                          params: { screen: 'budgets' },
                        })
                      }
                      accessibilityLabel={vi.overviewSectionBudgets}
                    >
                      <View style={{ gap: 12 }}>
                        <View style={styles.row}>
                          <View style={styles.inlineRow}>
                            <IconBadge
                              icon="chart-pie"
                              bg={palette.dangerSoft}
                              fg={palette.dangerInk}
                              size={36}
                              iconSize={19}
                            />
                            <Text
                              variant="titleMedium"
                              accessibilityRole="header"
                              style={{ fontWeight: '800', color: designTheme.text.primary }}
                            >
                              {vi.overviewSectionBudgets}
                            </Text>
                          </View>
                          <Pill
                            label={vi.overviewOpenBudgets}
                            tone="primary"
                            onPress={() =>
                              router.push({
                                pathname: '/detail',
                                params: { screen: 'budgets' },
                              })
                            }
                          />
                        </View>

                        {data.budgets.length === 0 ? (
                          <Text variant="bodySmall" style={{ color: designTheme.text.secondary }}>
                            {vi.overviewBudgetsEmpty}
                          </Text>
                        ) : (
                          <View style={{ gap: 10 }}>
                            {data.budgets.slice(0, 3).map((budget) => {
                              const progress =
                                budget.amount > 0
                                  ? Math.min(1, budget.spent / budget.amount)
                                  : 0;
                              const overLimit = budget.spent > budget.amount;
                              const label = budget.category_name
                                ? displayCategoryName(budget.category_name)
                                : vi.overviewSectionBudgets;
                              return (
                                <View key={budget.id} style={{ gap: 4 }}>
                                  <View style={styles.row}>
                                    <Text
                                      variant="bodyMedium"
                                      numberOfLines={1}
                                      style={{
                                        flex: 1,
                                        fontWeight: '700',
                                        color: designTheme.text.primary,
                                      }}
                                    >
                                      {label}
                                    </Text>
                                    <Text
                                      variant="bodySmall"
                                      style={[
                                        styles.number,
                                        {
                                          color: overLimit
                                            ? designTheme.finance.expense
                                            : designTheme.text.secondary,
                                          fontWeight: overLimit ? '700' : '500',
                                        },
                                      ]}
                                    >
                                      {hideBalance
                                        ? vi.overviewBalanceHidden
                                        : `${formatVnd(budget.spent)} / ${formatVnd(budget.amount)}`}
                                    </Text>
                                  </View>
                                  <AnimatedProgressBar
                                    progress={progress}
                                    color={
                                      overLimit
                                        ? designTheme.finance.expense
                                        : designTheme.brand.primary
                                    }
                                    style={localStyles.categoryProgressBar}
                                  />
                                </View>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    </GlassCard>
                  );

                case 'recent':
                  return (
                    <>
                      {/* Recent Transactions Card (See All) */}
          <GlassCard enterIndex={4} radius="xl" padding={20}>
            <View style={styles.row}>
              <Text
                variant="titleMedium"
                accessibilityRole="header"
                style={{
                  fontWeight: '800',
                  color: designTheme.text.primary,
                  flex: 1,
                }}
              >
                {vi.overviewRecent}
              </Text>
              <Pill
                label={vi.overviewOpenTransactions}
                tone="primary"
                size="sm"
                icon="chevron-right"
                onPress={() => router.navigate('/transactions')}
              />
            </View>

            <View style={{ marginTop: 14 }}>
              {!data.recent.length ? (
                <EmptyStateCard
                  icon="receipt-text-outline"
                  message={vi.overviewNoTransactions}
                />
              ) : (
                <View style={{ gap: 12 }}>
                  {data.recent.map((row, idx) => {
                    const isIncome = row.kind === 'income';
                    const isExpense = row.kind === 'expense';
                    const isTransfer = row.kind === 'transfer';
                    const badgeBg = isIncome
                      ? designTheme.finance.incomeSoft
                      : isExpense
                        ? designTheme.finance.expenseSoft
                        : designTheme.brand.primarySoft;
                    const badgeFg = isIncome
                      ? designTheme.finance.incomeText
                      : isExpense
                        ? designTheme.finance.expenseText
                        : designTheme.brand.primary;
                    const badgeIcon = isIncome
                      ? 'arrow-bottom-left'
                      : isExpense
                        ? 'arrow-top-right'
                        : isTransfer
                          ? 'swap-horizontal'
                          : 'handshake-outline';
                    const walletName = data.wallets.find(
                      (wallet) => wallet.id === row.wallet_id,
                    )?.name;

                    return (
                      <View key={row.id} style={{ gap: 12 }}>
                        <View style={styles.row}>
                          <View style={[styles.inlineRow, { flex: 1 }]}>
                            <IconBadge
                              icon={badgeIcon}
                              bg={badgeBg}
                              fg={badgeFg}
                              size={44}
                              iconSize={20}
                            />
                            <View style={{ flex: 1, gap: 3 }}>
                              <Text
                                variant="bodyLarge"

                                style={{
                                  fontWeight: '700',
                                  color: designTheme.text.primary,
                                }}
                              >
                                {row.note || transactionLabel(row.kind)}
                              </Text>
                              <Text
                                variant="bodySmall"
                                style={{ color: designTheme.text.muted }}
                              >
                                {formatRecentTransactionTime(
                                  row.occurred_on,
                                  row.occurred_at,
                                  date,
                                )}
                                {walletName ? ` · ${walletName}` : ''}
                              </Text>
                            </View>
                          </View>

                          <View
                            style={{
                              alignItems: 'flex-end',
                              gap: 4,
                              flexShrink: 1,
                              maxWidth: '46%',
                            }}
                          >
                            <Text
                              variant="bodyLarge"

                              minimumFontScale={0.75}
                              style={[
                                styles.number,
                                {
                                  fontWeight: '800',
                                  color: isIncome
                                    ? designTheme.finance.income
                                    : isExpense
                                      ? designTheme.finance.expense
                                      : designTheme.brand.primaryText,
                                },
                              ]}
                            >
                              {isIncome ? '+' : isExpense ? '−' : ''}
                              {formatVnd(row.amount)}
                            </Text>
                            <Pill
                              label={transactionLabel(row.kind)}
                              tone={
                                isIncome
                                  ? 'income'
                                  : isExpense
                                    ? 'expense'
                                    : 'primary'
                              }
                              size="sm"
                              style={{
                                alignSelf: 'flex-end',
                                maxWidth: '100%',
                              }}
                            />
                          </View>
                        </View>
                        {idx < data.recent.length - 1 && (
                          <Divider
                            style={{ backgroundColor: palette.borderSubtle }}
                          />
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </GlassCard>
                    </>
                  );
              }
            };

            if (!isWebDesktop) {
              return (
                <View style={localStyles.mobileStack}>
                  {visibleSections.map((section) => (
                    <View key={section.id}>{renderSection(section.id)}</View>
                  ))}
                </View>
              );
            }

            const heroFirst = visibleSections[0]?.id === 'wallets';
            const gridSections = heroFirst ? visibleSections.slice(1) : visibleSections;
            const leftSections = gridSections.filter((_, idx) => idx % 2 === 0);
            const rightSections = gridSections.filter((_, idx) => idx % 2 === 1);

            return (
              <>
                {heroFirst && renderSection('wallets')}
                {gridSections.length > 0 && (
                  <View style={localStyles.desktopGrid}>
                    <View style={localStyles.desktopLeftCol}>
                      {leftSections.map((section) => (
                        <View key={section.id}>{renderSection(section.id)}</View>
                      ))}
                    </View>
                    <View style={localStyles.desktopRightCol}>
                      {rightSections.map((section) => (
                        <View key={section.id}>{renderSection(section.id)}</View>
                      ))}
                    </View>
                  </View>
                )}
              </>
            );
          })()}
        </>
      )}
    </Screen>
  );
}

/**
 * Resolves the localized label for a transaction kind.
 */
function transactionLabel(kind: TransactionInput['kind']) {
  return kind === 'expense'
    ? vi.transactionExpense
    : kind === 'income'
      ? vi.transactionIncome
      : kind === 'transfer'
        ? vi.transactionTransfer
        : (DEBT_KIND_LABELS[kind] ?? vi.overviewDebtTransaction);
}

const localStyles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: DesignSpacing.sm,
    paddingTop: 4,
  },
  greetingGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignSpacing.sm,
    flex: 1,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  verticalHeaderButtons: {
    flexDirection: 'column',
    gap: 2,
    width: 56,
    padding: 5,
    borderWidth: 1,
    borderRadius: DesignRadius.pill,
  },
  circleHeaderBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleHeaderBtnCompact: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  centerBox: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTopRow: {
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: 12,
  },
  balanceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyeIconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
    borderRadius: DesignRadius.pill,
  },
  heroIncomeExpenseBlock: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heroStatPill: {
    flex: 1,
    minWidth: 120,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: DesignRadius.pill,
    borderWidth: 1,
  },
  heroStatPillCompact: {
    minWidth: 104,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },
  heroStatNumber: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '800',
  },
  heroBalanceText: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  heroBalanceTextCompact: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  walletsStrip: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 16,
    paddingRight: 4,
  },
  walletMiniCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: DesignRadius.md,
    borderWidth: 1,
    width: 172,
    flexShrink: 0,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  summaryCardItem: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 132,
  },
  summaryCardWide: {
    flexGrow: 0,
    flexBasis: '100%',
  },
  summaryIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  categoryProgressBar: {
    height: 6,
    borderRadius: 3,
  },
  desktopGrid: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 18,
  },
  desktopLeftCol: {
    flex: 1.15,
    minWidth: 0,
    gap: 16,
  },
  desktopRightCol: {
    flex: 1,
    minWidth: 0,
    gap: 16,
  },
  mobileStack: {
    gap: 14,
  },
});
