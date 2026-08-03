import { CommunicationType } from '../models/communication.model';

const TYPE_ICONS: Record<CommunicationType, string> = {
  MEETING: 'pi-users',
  CALL: 'pi-phone',
  MESSAGE: 'pi-comment',
};

const TYPE_LABELS: Record<CommunicationType, string> = {
  MEETING: 'Meeting',
  CALL: 'Call',
  MESSAGE: 'Message',
};

export function communicationTypeIcon(type: CommunicationType): string {
  return TYPE_ICONS[type] ?? 'pi-calendar';
}

export function communicationTypeLabel(type: CommunicationType): string {
  return TYPE_LABELS[type] ?? type;
}
