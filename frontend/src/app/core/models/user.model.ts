export type Role = 'ADMIN' | 'MEMBER' | 'CEO';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt?: string;
}
