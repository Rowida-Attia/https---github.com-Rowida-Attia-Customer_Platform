export type MeetingMessageTrigger = 'BEFORE' | 'AFTER' | 'MILESTONE';
export type MilestoneKind = 'ACHIEVEMENT' | 'OPPORTUNITY' | 'OTHER';

export interface MeetingMessage {
  id: string;
  trigger: MeetingMessageTrigger;
  milestoneKind?: MilestoneKind | null;
  body: string;
  createdAt: string;
  visibleAt: string;
  communicationId: string;
  templateId?: string | null;
  createdById?: string | null;
  createdBy?: { id: string; name: string } | null;
}

export interface MeetingMinute {
  id: string;
  summary: string;
  decisions?: string | null;
  createdAt: string;
  updatedAt: string;
  communicationId: string;
  createdById: string;
  createdBy: { id: string; name: string };
}

export interface MessageTemplate {
  id: string;
  trigger: 'BEFORE' | 'AFTER';
  name: string;
  bodyTemplate: string;
  offsetHours: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
