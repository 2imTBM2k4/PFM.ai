export const OVERVIEW_SECTION_IDS = [
  'wallets',
  'goals',
  'analysis',
  'debts',
  'budgets',
  'recent',
] as const;

export type OverviewSectionId = (typeof OVERVIEW_SECTION_IDS)[number];

export interface OverviewSectionItem {
  id: OverviewSectionId;
  visible: boolean;
}

export const DEFAULT_OVERVIEW_LAYOUT: readonly OverviewSectionItem[] =
  OVERVIEW_SECTION_IDS.map((id) => ({ id, visible: true }));

const VALID_IDS = new Set<string>(OVERVIEW_SECTION_IDS);

/**
 * Normalizes any persisted overview layout so all known sections exist exactly once
 * in a valid order, appending newly introduced sections at the end as visible.
 */
export function normalizeOverviewLayout(raw: unknown): OverviewSectionItem[] {
  const result: OverviewSectionItem[] = [];
  const seen = new Set<OverviewSectionId>();

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as { id?: unknown; visible?: unknown };
      if (
        typeof candidate.id === 'string' &&
        VALID_IDS.has(candidate.id) &&
        !seen.has(candidate.id as OverviewSectionId)
      ) {
        const id = candidate.id as OverviewSectionId;
        seen.add(id);
        result.push({
          id,
          visible: typeof candidate.visible === 'boolean' ? candidate.visible : true,
        });
      }
    }
  }

  for (const id of OVERVIEW_SECTION_IDS) {
    if (!seen.has(id)) {
      result.push({ id, visible: true });
    }
  }

  return result;
}

/** Parses a JSON-encoded overview layout from settings storage with safe fallback. */
export function parseOverviewLayout(raw: string | null): OverviewSectionItem[] {
  if (!raw) return DEFAULT_OVERVIEW_LAYOUT.map((item) => ({ ...item }));
  try {
    return normalizeOverviewLayout(JSON.parse(raw));
  } catch {
    return DEFAULT_OVERVIEW_LAYOUT.map((item) => ({ ...item }));
  }
}

/** Serializes an overview layout array for SQLite settings persistence. */
export function serializeOverviewLayout(
  layout: readonly OverviewSectionItem[],
): string {
  return JSON.stringify(normalizeOverviewLayout(layout));
}

/** Returns a new layout with the target section visibility updated. */
export function toggleOverviewSection(
  layout: readonly OverviewSectionItem[],
  id: OverviewSectionId,
  visible: boolean,
): OverviewSectionItem[] {
  return normalizeOverviewLayout(layout).map((item) =>
    item.id === id ? { ...item, visible } : item,
  );
}

/** Returns a new layout with the target section shifted one slot up or down. */
export function moveOverviewSection(
  layout: readonly OverviewSectionItem[],
  id: OverviewSectionId,
  direction: 'up' | 'down',
): OverviewSectionItem[] {
  const next = normalizeOverviewLayout(layout);
  const index = next.findIndex((item) => item.id === id);
  if (index < 0) return next;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= next.length) return next;
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Checks whether a layout matches the default order and visibility. */
export function isDefaultOverviewLayout(
  layout: readonly OverviewSectionItem[],
): boolean {
  const normalized = normalizeOverviewLayout(layout);
  return DEFAULT_OVERVIEW_LAYOUT.every(
    (item, index) =>
      normalized[index]?.id === item.id &&
      normalized[index]?.visible === item.visible,
  );
}
