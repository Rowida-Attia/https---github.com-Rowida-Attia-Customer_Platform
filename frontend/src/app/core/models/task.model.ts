import { User } from './user.model';

export type TaskType = 'DATA_UPDATE' | 'MEETING_ACTION';
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export interface Task {
  id: string;
  type: TaskType;
  title: string;
  description?: string | null;
  status: TaskStatus;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  assigneeId: string;
  assignee: Pick<User, 'id' | 'name' | 'email'>;
  createdById: string;
  createdBy: Pick<User, 'id' | 'name'>;
  businessEntityId?: string | null;
  businessEntity?: { id: string; name: string; type: string } | null;
  communicationId?: string | null;
  communication?: { id: string; type: string; scheduledAt: string; organization?: string | null } | null;
}

export interface TaskPayload {
  type: TaskType;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  assigneeId: string;
  businessEntityId?: string | null;
  communicationId?: string | null;
}
