import { BusinessEntityAttendee, BusinessEntityType } from './business-entity.model';
import { User } from './user.model';

export type CommunicationType = 'MEETING' | 'CALL' | 'MESSAGE';
export type CommunicationStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

export interface CommunicationBusinessEntity {
  id: string;
  name: string;
  type: BusinessEntityType;
  email?: string | null;
  phone?: string | null;
}

export interface Communication {
  id: string;
  type: CommunicationType;
  scheduledAt: string;
  status: CommunicationStatus;
  notes?: string | null;
  businessEntityId?: string | null;
  businessEntity?: CommunicationBusinessEntity | null;
  organization?: string | null;
  contactPerson?: string | null;
  position?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  businessPartnerType?: BusinessEntityType | null;
  participants: Pick<User, 'id' | 'name' | 'email' | 'role'>[];
  /** Who joins from the business entity's side, picked from that entity's attendees. */
  entityAttendees?: BusinessEntityAttendee[];
  createdAt?: string;
  updatedAt?: string;
}
