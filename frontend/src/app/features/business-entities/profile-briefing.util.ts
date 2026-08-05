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
 */
export interface TierPresentation {
  label: string;
  track: string;
  cssClass: 'tier-1' | 'tier-2' | 'tier-3' | 'tier-none';
}

export function tierPresentationFor(classification: string | null): TierPresentation {
  if (classification === 'Tier 1') return { label: 'Tier 1', track: 'Strategic — CEO track', cssClass: 'tier-1' };
  if (classification === 'Tier 2') return { label: 'Tier 2', track: 'Advanced', cssClass: 'tier-2' };
  if (classification === 'Tier 3') return { label: 'Tier 3', track: 'Emerging', cssClass: 'tier-3' };
  return { label: 'Unclassified', track: 'No tier set', cssClass: 'tier-none' };
}

export interface HealthCopy {
  label: string;
  cssClass: 'health-growing' | 'health-stable' | 'health-at-risk';
}

export function healthCopy(health: RelationshipHealth): HealthCopy {
  switch (health) {
    case 'GROWING':
      return { label: 'Growing', cssClass: 'health-growing' };
    case 'AT_RISK':
      return { label: 'At risk', cssClass: 'health-at-risk' };
    default:
      return { label: 'Stable', cssClass: 'health-stable' };
  }
}

/** Compact SAR formatting: 21,400,000 -> "21.4M SAR". Never a bare number (audit §1.2). */
export function formatSar(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  const formatted = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
  return `${formatted} SAR`;
}

export function initialsFor(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatDeltaDays(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}
