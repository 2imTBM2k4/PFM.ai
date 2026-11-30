import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OVERVIEW_LAYOUT,
  OVERVIEW_SECTION_IDS,
  isDefaultOverviewLayout,
  moveOverviewSection,
  normalizeOverviewLayout,
  parseOverviewLayout,
  serializeOverviewLayout,
  toggleOverviewSection,
} from './overview-layout';

describe('overview-layout customization helpers', () => {
  it('defaults to all 6 sections visible in standard order', () => {
    expect(DEFAULT_OVERVIEW_LAYOUT.map((item) => item.id)).toEqual([
      ...OVERVIEW_SECTION_IDS,
    ]);
    expect(DEFAULT_OVERVIEW_LAYOUT.every((item) => item.visible)).toBe(true);
    expect(isDefaultOverviewLayout(DEFAULT_OVERVIEW_LAYOUT)).toBe(true);
  });

  it('toggles individual sections without altering other sections or order', () => {
    const updated = toggleOverviewSection(
      DEFAULT_OVERVIEW_LAYOUT,
      'debts',
      false,
    );
    expect(updated.find((item) => item.id === 'debts')?.visible).toBe(false);
    expect(updated.filter((item) => item.visible)).toHaveLength(5);
    expect(isDefaultOverviewLayout(updated)).toBe(false);

    const restored = toggleOverviewSection(updated, 'debts', true);
    expect(isDefaultOverviewLayout(restored)).toBe(true);
  });

  it('moves sections up and down and ignores out-of-bounds moves', () => {
    const movedUp = moveOverviewSection(DEFAULT_OVERVIEW_LAYOUT, 'debts', 'up');
    expect(movedUp.map((item) => item.id)).toEqual([
      'wallets',
      'goals',
      'debts',
      'analysis',
      'budgets',
      'recent',
    ]);
    expect(isDefaultOverviewLayout(movedUp)).toBe(false);

    const movedDown = moveOverviewSection(movedUp, 'debts', 'down');
    expect(isDefaultOverviewLayout(movedDown)).toBe(true);

    // Out-of-bounds moves leave layout unchanged
    expect(
      moveOverviewSection(DEFAULT_OVERVIEW_LAYOUT, 'wallets', 'up'),
    ).toEqual(DEFAULT_OVERVIEW_LAYOUT);
    expect(
      moveOverviewSection(DEFAULT_OVERVIEW_LAYOUT, 'recent', 'down'),
    ).toEqual(DEFAULT_OVERVIEW_LAYOUT);
  });

  it('normalizes partial, duplicate, unknown, or corrupt persisted layouts safely', () => {
    expect(parseOverviewLayout(null)).toEqual(DEFAULT_OVERVIEW_LAYOUT);
    expect(parseOverviewLayout('{broken json')).toEqual(
      DEFAULT_OVERVIEW_LAYOUT,
    );

    const normalized = normalizeOverviewLayout([
      { id: 'recent', visible: false },
      { id: 'unknown_card', visible: true },
      { id: 'recent', visible: true },
      { id: 'debts', visible: true },
    ]);
    expect(normalized).toEqual([
      { id: 'recent', visible: false },
      { id: 'debts', visible: true },
      { id: 'wallets', visible: true },
      { id: 'goals', visible: true },
      { id: 'analysis', visible: true },
      { id: 'budgets', visible: true },
    ]);

    const serialized = serializeOverviewLayout(normalized);
    expect(parseOverviewLayout(serialized)).toEqual(normalized);
  });
});
