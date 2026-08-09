import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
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
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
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

type AttendeeAudience = 'elm' | 'customer';

interface MeetingAttendee {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  position?: string | null;
  audience: AttendeeAudience;
  roleLabel?: string;
}

@Component({
  selector: 'app-communication-detail-modal',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    Modal,
    ModalFooter,
  ],
  templateUrl: './communication-detail-modal.html',
  styleUrl: './communication-detail-modal.scss',
})
export class CommunicationDetailModal implements OnChanges {
  private readonly communicationsService = inject(CommunicationsService);
  private readonly meetingMessagesService = inject(MeetingMessagesService);

  @Input({ required: true }) communication!: Communication;
  /** Admin edit/delete buttons (Communications page). */
  @Input() showAdminActions = false;
  /** Status dropdown when the viewer may update it. */
  @Input() canUpdateStatus = false;
  @Input() statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];
  /** When set, footer shows a link into the calendar for this event. */
  @Input() showCalendarLink = false;
  /**
   * Simplified layout used by the Dashboard's "Upcoming communications" popup
   * for meetings: drops the business entity and status sections (status stays
   * as the badge already shown at the top) and merges elm + customer
   * attendees into a single list at the end.
   */
  @Input() simplifiedMeeting = false;

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly edit = new EventEmitter<Communication>();
  @Output() readonly deleteRequested = new EventEmitter<Communication>();
  @Output() readonly statusChange = new EventEmitter<CommunicationStatus>();

  downloadError: string | null = null;
  readonly agendaLoading = signal(false);
  /** Text saved as Meeting Agenda / minutes summary when the meeting was scheduled. */
  readonly agendaText = signal<string | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['communication']) {
      this.loadAgenda();
    }
  }

  private loadAgenda(): void {
    if (this.communication.type !== 'MEETING') {
      this.agendaText.set(null);
      this.agendaLoading.set(false);
      return;
    }
    this.agendaLoading.set(true);
    this.meetingMessagesService.getMinute(this.communication.id).subscribe({
      next: (minute) => {
        const text = (minute?.summary ?? minute?.decisions ?? '').trim();
        this.agendaText.set(text || null);
        this.agendaLoading.set(false);
      },
      error: () => {
        this.agendaText.set(null);
        this.agendaLoading.set(false);
      },
    });
  }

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

  endTimeLabel(scheduledAt: string, durationMinutes: number): string {
    const end = new Date(scheduledAt);
    end.setMinutes(end.getMinutes() + durationMinutes);
    return end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  /** Minutes between start and end, shown in the Schedule section. */
  durationLabel(durationMinutes: number | null | undefined): string {
    if (durationMinutes == null || durationMinutes <= 0) return 'Not set';
    if (durationMinutes === 1) return '1 minute';
    return `${durationMinutes} minutes`;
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

  audienceLabel(audience: AttendeeAudience): string {
    return audience === 'elm' ? 'elm' : 'Customer';
  }

  /** Everyone attending, tagged as `elm` (our side) or `customer` (the business entity's side). */
  combinedAttendees(c: Communication): MeetingAttendee[] {
    const elm: MeetingAttendee[] = c.participants.map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      audience: 'elm',
      roleLabel: this.roleLabel(p.role),
    }));
    const customer: MeetingAttendee[] = (c.entityAttendees ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone,
      position: a.position,
      audience: 'customer',
    }));
    return [...elm, ...customer];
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
        // Typed blob so the browser opens PDFs in its built-in viewer (new tab).
        const mime = attachment.mimeType || blob.type || 'application/octet-stream';
        const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });
        const url = URL.createObjectURL(typed);
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (!opened) {
          // Popup blocked — fall back to a same-tab navigation via temporary link.
          const link = document.createElement('a');
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.click();
        }
        // Keep the blob URL alive long enough for the new tab to load the file.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => {
        this.downloadError = `Couldn't open ${attachment.fileName} — try again.`;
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
