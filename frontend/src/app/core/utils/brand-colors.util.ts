/** ELME brand presentation colors for inline styles (solid hex approximations of soft mixes). */

import type { BusinessEntityType } from '../models/business-entity.model';

export interface BrandSwatch {
  bg: string;
  color: string;
}

/** Soft fills derived from ELME mains / alerts (≈10–20% on white). */
export const ELME = {
  navy: '#041043',
  orange: '#F8914F',
  orangeDark: '#F45233',
  purple: '#642A91',
  green: '#459606',
  cyan: '#00B8FF',
  danger: '#A32011',
  warning: '#F1C21B',
  muted: '#3C4B75',
  softBlue: '#B9C8FC',
  softNavy: '#E6E7ED',
  softOrange: '#FDE8D6',
  softPurple: '#E4D5ED',
  softGreen: '#D9EBD0',
  softCyan: '#E6F8FF',
  softDanger: '#F5E8E6',
  softWarning: '#FBF0C7',
  softMuted: '#ECEEF2',
} as const;

/** Rotating avatar pairs — navy, sky blue, purple, cyan, green. */
export const MEMBER_AVATAR_COLORS: BrandSwatch[] = [
  { bg: ELME.softNavy, color: ELME.navy },
  { bg: ELME.softCyan, color: ELME.cyan },
  { bg: ELME.softPurple, color: ELME.purple },
  { bg: ELME.softBlue, color: ELME.navy },
  { bg: ELME.softGreen, color: ELME.green },
];

/** Business entity type chips — matches the Total Partners / Clients / End Users cards. */
export const ENTITY_TYPE_SWATCH: Record<BusinessEntityType, BrandSwatch> = {
  PARTNER: { bg: ELME.softOrange, color: ELME.orange },
  CLIENT: { bg: ELME.softPurple, color: ELME.purple },
  END_USER: { bg: ELME.softGreen, color: ELME.green },
};

export const ENTITY_TYPE_FALLBACK: BrandSwatch = {
  bg: ELME.softMuted,
  color: ELME.muted,
};

export function avatarStyleForId(id: string, hashCode: (value: string) => number): BrandSwatch {
  return MEMBER_AVATAR_COLORS[Math.abs(hashCode(id)) % MEMBER_AVATAR_COLORS.length];
}
