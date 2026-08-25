export type Role = 'ADMIN' | 'MEMBER' | 'CEO' | 'CEO_OFFICE' | 'CUSTOMER_EXPERIENCE_GROUP';

export const USER_ROLES: Role[] = ['ADMIN', 'MEMBER', 'CEO', 'CEO_OFFICE', 'CUSTOMER_EXPERIENCE_GROUP'];

export interface UserGroupSummary {
  id: string;
  name: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt?: string;
  groups?: UserGroupSummary[];
}
