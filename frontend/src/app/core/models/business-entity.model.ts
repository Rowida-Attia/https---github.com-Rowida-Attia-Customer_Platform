export type BusinessEntityType = 'PARTNER' | 'CLIENT' | 'END_USER';

export interface BusinessEntityAttendee {
  id: string;
  businessEntityId: string;
  name: string;
  position?: string | null;
  email?: string | null;
  phone?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type BusinessEntityAttendeePayload = Omit<
  BusinessEntityAttendee,
  'id' | 'businessEntityId' | 'createdAt' | 'updatedAt'
>;

export interface BusinessEntity {
  id: string;
  name: string;
  type: BusinessEntityType;
  data?: string | null;
  email?: string | null;
  phone?: string | null;
  groups: { id: string; name: string }[];
  attendees?: BusinessEntityAttendee[];
  createdAt?: string;
  updatedAt?: string;

  // Customer-related fields
  totalRevenue?: number | null;
  successfulOpportunityRate?: number | null;
  partnershipDurationMonths?: number | null;
  strategicAlignment?: number | null;
  customerBudgetSize?: number | null;
  points?: number | null;
  classification?: string | null;
}

export interface BusinessEntityEditPayload {
  name: string;
  type: BusinessEntityType;
  email?: string | null;
  phone?: string | null;
  totalRevenue?: number | null;
  successfulOpportunityRate?: number | null;
  partnershipDurationMonths?: number | null;
  strategicAlignment?: number | null;
  customerBudgetSize?: number | null;
  points?: number | null;
}

/** Classification is derived from Points and is not directly editable. */
export function calculateClassification(points: number | null | undefined): string | null {
  if (points === null || points === undefined) return null;
  if (points >= 75) return 'Tier 1';
  if (points >= 50) return 'Tier 2';
  return 'Tier 3';
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE';

export interface BusinessEntityAudit {
  id: string;
  businessEntityId: string;
  action: AuditAction;
  changesJson: string;
  timestamp: string;
  changedBy: { id: string; name: string; email: string };
}
