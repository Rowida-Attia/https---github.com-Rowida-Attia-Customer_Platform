import { User } from './user.model';

export type TaskType = 'DATA_UPDATE' | 'MEETING_ACTION' | 'UPDATE_MEETING_DETAILS';
export type TaskActionType = 'CALL' | 'MESSAGE' | 'EMAIL' | 'FOLLOW_UP' | 'MEETING' | 'OTHER';
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type TaskMeetingTiming = 'BEFORE' | 'AFTER';
/** Department that sends a before/after meeting message, picked when scheduling a meeting. */
export type MessageDepartment = 'GOVERNMENT_PRODUCTS' | 'INTEGRATED_SOLUTION' | 'MARKETING' | 'CEO_OFFICE';

export const TASK_ACTION_TYPES: TaskActionType[] = [
  'CALL',
  'MESSAGE',
  'EMAIL',
  'FOLLOW_UP',
  'MEETING',
  'OTHER',
];

export const MESSAGE_DEPARTMENTS: MessageDepartment[] = [
  'GOVERNMENT_PRODUCTS',
  'INTEGRATED_SOLUTION',
  'MARKETING',
  'CEO_OFFICE',
];

export interface TaskAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface Task {
  id: string;
  type: TaskType;
  actionType?: TaskActionType | null;
  meetingTiming?: TaskMeetingTiming | null;
  department?: MessageDepartment | null;
  title: string;
  description?: string | null;
  status: TaskStatus;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  resolutionDescription?: string | null;
  assigneeId: string;
  assignee: Pick<User, 'id' | 'name' | 'email'>;
  createdById: string;
  createdBy: Pick<User, 'id' | 'name'>;
  businessEntityId?: string | null;
  businessEntity?: { id: string; name: string; type: string } | null;
  communicationId?: string | null;
  /** True when created from Tasks → Ad hoc communication (no calendar event). */
  isAdHoc?: boolean;
  communication?: {
    id: string;
    type: string;
    scheduledAt: string;
    organization?: string | null;
    status?: string;
    durationMinutes?: number | null;
    isAdHoc?: boolean;
    businessEntityId?: string | null;
    businessEntity?: { id: string; name: string; type: string } | null;
  } | null;
  attachments?: TaskAttachment[];
}

export interface MeetingActionDraft {
  clientId: string;
  title: string;
  actionType: TaskActionType;
  description?: string | null;
  dueDate?: string | null;
  assigneeId: string;
  assignee: Pick<User, 'id' | 'name' | 'email'>;
}

export interface TaskPayload {
  type: TaskType;
  actionType?: TaskActionType | null;
  meetingTiming?: TaskMeetingTiming | null;
  department?: MessageDepartment | null;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  assigneeId?: string;
  businessEntityId?: string | null;
  communicationId?: string | null;
  isAdHoc?: boolean;
}
