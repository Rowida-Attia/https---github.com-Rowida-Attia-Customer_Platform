export type Role = 'ADMIN' | 'MEMBER' | 'CEO' | 'CEO_OFFICE' | 'CUSTOMER_EXPERIENCE_GROUP';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt?: string;
}
