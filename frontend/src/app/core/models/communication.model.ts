import { BusinessEntityAttendee, BusinessEntityType } from './business-entity.model';
import { MessageDepartment, TaskActionType, TaskMeetingTiming, TaskStatus } from './task.model';
import { User } from './user.model';

export type CommunicationType = 'MEETING' | 'CALL' | 'MESSAGE';
export type CommunicationStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
/** Where a meeting happens. Calls and messages have no mode. */
export type MeetingMode = 'ONLINE' | 'OFFLINE';

export interface CommunicationBusinessEntity {
  id: string;
  name: string;
  type: BusinessEntityType;
  email?: string | null;
  phone?: string | null;
}

export interface CommunicationAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

/** Department-tagged message task created with a meeting, call, or message. */
export interface CommunicationWriterTask {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  actionType?: TaskActionType | null;
  department?: MessageDepartment | null;
  meetingTiming?: TaskMeetingTiming | null;
}

export interface Communication {
  id: string;
  type: CommunicationType;
  scheduledAt: string;
  status: CommunicationStatus;
  subject?: string | null;
  notes?: string | null;
  businessEntityId?: string | null;
  businessEntity?: CommunicationBusinessEntity | null;
  organization?: string | null;
  contactPerson?: string | null;
  position?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  businessPartnerType?: BusinessEntityType | null;
  /** Meetings only: online meetings carry a `meetingLink`, offline ones a `location`. */
  meetingMode?: MeetingMode | null;
  meetingLink?: string | null;
  location?: string | null;
  /** Planned length in minutes; used with scheduledAt (start) to derive end time. */
  durationMinutes?: number | null;
  /** True when logged from Tasks → Ad hoc communication. */
  isAdHoc?: boolean;
  coordinatorId?: string | null;
  coordinator?: Pick<User, 'id' | 'name' | 'email' | 'role'> | null;
  participants: Pick<User, 'id' | 'name' | 'email' | 'role'>[];
  /** Who joins from the business entity's side, picked from that entity's attendees. */
  entityAttendees?: BusinessEntityAttendee[];
  attachments?: CommunicationAttachment[];
  /** Before/after meeting (or call/message) department writers. */
  tasks?: CommunicationWriterTask[];
  createdAt?: string;
  updatedAt?: string;
}
