import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
  CommunicationType,
  MeetingMode,
} from '../../../core/models/communication.model';
import { BusinessEntityType } from '../../../core/models/business-entity.model';
import { Role } from '../../../core/models/user.model';
import {
  communicationStatusLabel,
  communicationTypeIcon,
  communicationTypeLabel,
} from '../../../core/utils/communication-presentation.util';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../../core/utils/brand-colors.util';
import { CommunicationsService } from '../../../core/services/communications.service';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { MeetingMinutesPanel } from '../meeting-minutes-panel/meeting-minutes-panel';
import { MeetingMessagesPanel } from '../meeting-messages-panel/meeting-messages-panel';

const MEETING_MODE_ICON: Record<MeetingMode, string> = {
  ONLINE: 'pi-video',
  OFFLINE: 'pi-map-marker',
};

const MEETING_MODE_LABEL: Record<MeetingMode, string> = {
  ONLINE: 'Online',
  OFFLINE: 'Offline',
};

const ENTITY_TYPE_LABEL: Record<BusinessEntityType, string> = {
  PARTNER: 'Partner',
  CLIENT: 'Client',
  END_USER: 'End User',
};

@Component({
  selector: 'app-communication-detail-modal',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    Modal,
    ModalFooter,
    MeetingMinutesPanel,
    MeetingMessagesPanel,
  ],
  templateUrl: './communication-detail-modal.html',
  styleUrl: './communication-detail-modal.scss',
})
export class CommunicationDetailModal {
  private readonly communicationsService = inject(CommunicationsService);

  @Input({ required: true }) communication!: Communication;
  /** Admin edit/delete buttons (Communications page). */
  @Input() showAdminActions = false;
  /** Status dropdown when the viewer may update it. */
  @Input() canUpdateStatus = false;
  @Input() statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];
  /** When set, footer shows a link into the calendar for this event. */
  @Input() showCalendarLink = false;

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly edit = new EventEmitter<Communication>();
  @Output() readonly deleteRequested = new EventEmitter<Communication>();
  @Output() readonly statusChange = new EventEmitter<CommunicationStatus>();

  downloadError: string | null = null;

  eventTitle(): string {
    return this.communication.businessEntity?.name || this.communication.organization || this.typeLabel(this.communication.type);
  }

  detailSubtitle(): string | null {
    const parts = [this.communication.contactPerson, this.communication.position].filter(Boolean);
    return parts.length > 0 ? parts.join(' — ') : null;
  }

  calendarQueryParams(): { date: string; highlight: string } {
    return { date: this.communication.scheduledAt, highlight: this.communication.id };
  }

  typeIcon(type: CommunicationType): string {
    return communicationTypeIcon(type);
  }

  typeLabel(type: CommunicationType): string {
    return communicationTypeLabel(type);
  }

  statusLabel(status: CommunicationStatus): string {
    return communicationStatusLabel(status);
  }

  entityTypeLabel(type: BusinessEntityType): string {
    return ENTITY_TYPE_LABEL[type] ?? type;
  }

  meetingModeIcon(mode: MeetingMode): string {
    return MEETING_MODE_ICON[mode] ?? 'pi-map-marker';
  }

  meetingModeLabel(mode: MeetingMode): string {
    return MEETING_MODE_LABEL[mode] ?? mode;
  }

  roleLabel(role: Role): string {
    return role === 'ADMIN' ? 'elm admin' : 'elm member';
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  memberAvatar(userId: string): BrandSwatch {
    return MEMBER_AVATAR_COLORS[this.hashCode(userId) % MEMBER_AVATAR_COLORS.length];
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  downloadAttachment(attachment: CommunicationAttachment): void {
    this.downloadError = null;
    this.communicationsService.downloadAttachment(this.communication.id, attachment.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.downloadError = `Couldn't download ${attachment.fileName} — try again.`;
      },
    });
  }

  onStatusChange(status: CommunicationStatus): void {
    this.statusChange.emit(status);
  }

  close(): void {
    this.closed.emit();
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }
}
