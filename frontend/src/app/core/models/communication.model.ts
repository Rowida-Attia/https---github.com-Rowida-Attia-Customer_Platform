import { User } from './user.model';

export type CommunicationType = 'MEETING' | 'CALL' | 'MESSAGE';
export type CommunicationStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export interface Communication {
  id: string;
  type: CommunicationType;
  scheduledAt: string;
  status: CommunicationStatus;
  notes?: string | null;
  organization?: string | null;
  contactPerson?: string | null;
  position?: string | null;
  participants: Pick<User, 'id' | 'name' | 'email' | 'role'>[];
  createdAt?: string;
  updatedAt?: string;
}
