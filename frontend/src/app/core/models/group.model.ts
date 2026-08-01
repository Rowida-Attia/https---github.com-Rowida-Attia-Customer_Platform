import { User } from './user.model';

export interface Group {
  id: string;
  name: string;
  description?: string | null;
  members: Pick<User, 'id' | 'name' | 'email' | 'role'>[];
  businessEntities: { id: string; name: string; type: string }[];
  createdAt?: string;
  updatedAt?: string;
}
