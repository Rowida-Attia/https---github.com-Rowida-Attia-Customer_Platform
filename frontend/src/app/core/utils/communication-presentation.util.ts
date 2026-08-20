import { CommunicationStatus, CommunicationType, MeetingMode } from '../models/communication.model';
import { MessageDepartment } from '../models/task.model';

const TYPE_ICONS: Record<CommunicationType, string> = {
  MEETING: 'pi-users',
  CALL: 'pi-phone',
  MESSAGE: 'pi-comment',
};

const TYPE_LABEL_KEYS: Record<CommunicationType, string> = {
  MEETING: 'presentation.communicationType.MEETING',
  CALL: 'presentation.communicationType.CALL',
  MESSAGE: 'presentation.communicationType.MESSAGE',
};

const STATUS_LABEL_KEYS: Record<CommunicationStatus, string> = {
  SCHEDULED: 'presentation.communicationStatus.SCHEDULED',
  COMPLETED: 'presentation.communicationStatus.COMPLETED',
  CANCELLED: 'presentation.communicationStatus.CANCELLED',
};

const MEETING_MODE_ICONS: Record<MeetingMode, string> = {
  ONLINE: 'pi-video',
  OFFLINE: 'pi-map-marker',
};

const MEETING_MODE_LABEL_KEYS: Record<MeetingMode, string> = {
  ONLINE: 'presentation.meetingMode.ONLINE',
  OFFLINE: 'presentation.meetingMode.OFFLINE',
};

const MESSAGE_DEPARTMENT_LABEL_KEYS: Record<MessageDepartment, string> = {
  GOVERNMENT_PRODUCTS: 'presentation.messageDepartment.GOVERNMENT_PRODUCTS',
  INTEGRATED_SOLUTION: 'presentation.messageDepartment.INTEGRATED_SOLUTION',
  MARKETING: 'presentation.messageDepartment.MARKETING',
  CEO_OFFICE: 'presentation.messageDepartment.CEO_OFFICE',
};

const MESSAGE_DEPARTMENT_ICONS: Record<MessageDepartment, string> = {
  GOVERNMENT_PRODUCTS: 'pi-building',
  INTEGRATED_SOLUTION: 'pi-sitemap',
  MARKETING: 'pi-megaphone',
  CEO_OFFICE: 'pi-briefcase',
};

export function communicationTypeIcon(type: CommunicationType): string {
  return TYPE_ICONS[type] ?? 'pi-calendar';
}

/** ngx-translate key under `presentation.communicationType.*`. */
export function communicationTypeLabel(type: CommunicationType): string {
  return TYPE_LABEL_KEYS[type] ?? type;
}

/** ngx-translate key under `presentation.communicationStatus.*`. */
export function communicationStatusLabel(status: CommunicationStatus): string {
  return STATUS_LABEL_KEYS[status] ?? status;
}

export function meetingModeIcon(mode: MeetingMode): string {
  return MEETING_MODE_ICONS[mode] ?? 'pi-map-marker';
}

/** ngx-translate key under `presentation.meetingMode.*`. */
export function meetingModeLabel(mode: MeetingMode): string {
  return MEETING_MODE_LABEL_KEYS[mode] ?? mode;
}

/** ngx-translate key under `presentation.messageDepartment.*`. */
export function messageDepartmentLabel(department: MessageDepartment): string {
  return MESSAGE_DEPARTMENT_LABEL_KEYS[department] ?? department;
}

export function messageDepartmentIcon(department: MessageDepartment): string {
  return MESSAGE_DEPARTMENT_ICONS[department] ?? 'pi-users';
}
