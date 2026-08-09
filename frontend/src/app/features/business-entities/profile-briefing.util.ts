import { RelationshipHealth } from '../../core/models/business-entity.model';

export type ProfileMode = 'executive' | 'operator';

const MODE_STORAGE_KEY = 'profileViewMode';

/** Per-user, local only (spec §8: "UserPrefs table phase 2"). */
export function loadStoredMode(): ProfileMode | null {
  const stored = localStorage.getItem(MODE_STORAGE_KEY);
  return stored === 'executive' || stored === 'operator' ? stored : null;
}

export function storeMode(mode: ProfileMode): void {
  localStorage.setItem(MODE_STORAGE_KEY, mode);
}

/**
 * Tier status treatment (design spec §3): a solid status pill, not a grey tag.
 * Falls back to a neutral "no tier" state when classification hasn't been set.
 * `label` / `track` are i18n keys — display with `| translate`.
 */
export interface TierPresentation {
  label: string;
  track: string;
  cssClass: 'tier-1' | 'tier-2' | 'tier-3' | 'tier-none';
}

export function tierPresentationFor(classification: string | null): TierPresentation {
  if (classification === 'Tier 1') {
    return { label: 'presentation.tier.tier1', track: 'presentation.tierTrack.tier1', cssClass: 'tier-1' };
  }
  if (classification === 'Tier 2') {
    return { label: 'presentation.tier.tier2', track: 'presentation.tierTrack.tier2', cssClass: 'tier-2' };
  }
  if (classification === 'Tier 3') {
    return { label: 'presentation.tier.tier3', track: 'presentation.tierTrack.tier3', cssClass: 'tier-3' };
  }
  return {
    label: 'presentation.tier.unclassified',
    track: 'presentation.tierTrack.none',
    cssClass: 'tier-none',
  };
}

export interface HealthCopy {
  /** presentation.health.* key — display with `| translate`. */
  label: string;
  cssClass: 'health-growing' | 'health-stable' | 'health-at-risk';
}

export function healthCopy(health: RelationshipHealth): HealthCopy {
  switch (health) {
    case 'GROWING':
      return { label: 'presentation.health.GROWING', cssClass: 'health-growing' };
    case 'AT_RISK':
      return { label: 'presentation.health.AT_RISK', cssClass: 'health-at-risk' };
    default:
      return { label: 'presentation.health.STABLE', cssClass: 'health-stable' };
  }
}

/** Compact number for presentation.relative.sar `{{value}}`. */
export function formatSarCompact(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
}

export interface I18nLabel {
  key: string;
  params?: Record<string, string | number>;
}

/** SAR amount as i18n key + params (or em dash). Display with `| translate`. */
export function formatSar(amount: number | null | undefined): I18nLabel {
  if (amount === null || amount === undefined) return { key: 'common.emDash' };
  return { key: 'presentation.relative.sar', params: { value: formatSarCompact(amount) } };
}

export function initialsFor(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Relative day label as i18n key + params. Display with `| translate`. */
export function formatDeltaDays(days: number | null): I18nLabel {
  if (days === null) return { key: 'common.emDash' };
  if (days === 0) return { key: 'presentation.relative.today' };
  if (days === 1) return { key: 'presentation.relative.oneDayAgo' };
  return { key: 'presentation.relative.daysAgo', params: { count: days } };
}
