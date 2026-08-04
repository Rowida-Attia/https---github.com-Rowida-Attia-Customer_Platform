import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { CommunicationsService } from '../../core/services/communications.service';
import { UsersService } from '../../core/services/users.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import {
  Communication,
  CommunicationStatus,
  CommunicationType,
  MeetingMode,
} from '../../core/models/communication.model';
import { BusinessEntity, BusinessEntityAttendee, BusinessEntityType } from '../../core/models/business-entity.model';
import { Group } from '../../core/models/group.model';
import { User } from '../../core/models/user.model';
import { CommunicationCreateModal } from './communication-create-modal/communication-create-modal';
import { Modal, ModalFooter } from '../../shared/components/modal/modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

interface CalendarDay {
  date: Date;
  inCurrentMonth: boolean;
  isToday: boolean;
  communications: Communication[];
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface AvatarStyle {
  bg: string;
  color: string;
}

/** Decorative avatar colors cycled per member, purely for visual variety. */
const MEMBER_AVATAR_COLORS: AvatarStyle[] = [
  { bg: '#dbeafe', color: '#1d4ed8' },
  { bg: '#fce7f3', color: '#be185d' },
  { bg: '#ede9fe', color: '#6d28d9' },
  { bg: '#fef3c7', color: '#b45309' },
  { bg: '#d1fae5', color: '#047857' },
];

const TYPE_ICON: Record<CommunicationType, string> = {
  MEETING: 'pi-users',
  CALL: 'pi-phone',
  MESSAGE: 'pi-comment',
};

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

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

@Component({
  selector: 'app-communications',
  imports: [FormsModule, DatePipe, CommunicationCreateModal, Modal, ModalFooter, ConfirmDialog],
  templateUrl: './communications.html',
  styleUrl: './communications.scss',
})
export class Communications implements OnInit {
  private readonly communicationsService = inject(CommunicationsService);
  private readonly usersService = inject(UsersService);
  private readonly businessEntitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  readonly auth = inject(AuthService);

  readonly communications = signal<Communication[]>([]);
  readonly users = signal<User[]>([]);
  readonly businessEntities = signal<BusinessEntity[]>([]);
  readonly groups = signal<Group[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly createDefaultDate = signal<string | null>(null);
  readonly editingCommunication = signal<Communication | null>(null);
  readonly selectedCommunication = signal<Communication | null>(null);
  readonly communicationPendingDelete = signal<Communication | null>(null);
  readonly statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];
  readonly weekDayLabels = WEEKDAY_LABELS;

  private readonly now = new Date();
  readonly viewDate = signal(new Date(this.now.getFullYear(), this.now.getMonth(), 1));

  readonly monthLabel = computed(() => this.viewDate().toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));

  private readonly communicationsByDay = computed(() => {
    const map = new Map<string, Communication[]>();
    for (const c of this.communications()) {
      const key = dateKey(new Date(c.scheduledAt));
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    }
    return map;
  });

  readonly calendarDays = computed<CalendarDay[]>(() => {
    const view = this.viewDate();
    const year = view.getFullYear();
    const month = view.getMonth();
    const startOffset = new Date(year, month, 1).getDay();
    const startDate = new Date(year, month, 1 - startOffset);
    const byDay = this.communicationsByDay();
    const todayKey = dateKey(new Date());

    const days: CalendarDay[] = [];
    for (let i = 0; i < 42; i++) {
      const date = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      days.push({
        date,
        inCurrentMonth: date.getMonth() === month,
        isToday: dateKey(date) === todayKey,
        communications: byDay.get(dateKey(date)) ?? [],
      });
    }
    return days;
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    forkJoin({
      communications: this.communicationsService.list(),
      users: this.usersService.list(),
      businessEntities: this.businessEntitiesService.list(),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ communications, users, businessEntities, groups }) => {
        this.communications.set(communications);
        this.users.set(users);
        this.businessEntities.set(businessEntities);
        this.groups.set(groups);
        this.loading.set(false);

        const selected = this.selectedCommunication();
        if (selected) {
          this.selectedCommunication.set(communications.find((c) => c.id === selected.id) ?? null);
        }
      },
      error: () => {
        this.errorMessage.set('Failed to load communications.');
        this.loading.set(false);
      },
    });
  }

  prevMonth(): void {
    const v = this.viewDate();
    this.viewDate.set(new Date(v.getFullYear(), v.getMonth() - 1, 1));
  }

  nextMonth(): void {
    const v = this.viewDate();
    this.viewDate.set(new Date(v.getFullYear(), v.getMonth() + 1, 1));
  }

  goToday(): void {
    this.viewDate.set(new Date(this.now.getFullYear(), this.now.getMonth(), 1));
  }

  selectCommunication(communication: Communication): void {
    this.selectedCommunication.set(communication);
  }

  closeDetail(): void {
    this.selectedCommunication.set(null);
  }

  /** Contact person and position, whichever of the two the record has. */
  detailSubtitle(communication: Communication): string | null {
    const parts = [communication.contactPerson, communication.position].filter(Boolean);
    return parts.length > 0 ? parts.join(' — ') : null;
  }

  openCreate(): void {
    this.createDefaultDate.set(null);
    this.showCreateModal.set(true);
  }

  openCreateForDay(date: Date): void {
    this.createDefaultDate.set(toDateInputValue(date));
    this.showCreateModal.set(true);
  }

  closeCreate(): void {
    this.showCreateModal.set(false);
  }

  onCreated(): void {
    this.showCreateModal.set(false);
    this.refresh();
  }

  /**
   * An attendee added from the schedule modal is already saved, so fold them
   * into the entity list to keep them visible if the modal is reopened.
   */
  onEntityAttendeeCreated(attendee: BusinessEntityAttendee): void {
    this.businessEntities.update((entities) =>
      entities.map((entity) =>
        entity.id === attendee.businessEntityId
          ? { ...entity, attendees: [...(entity.attendees ?? []), attendee] }
          : entity
      )
    );
  }

  openEdit(communication: Communication): void {
    this.selectedCommunication.set(null);
    this.editingCommunication.set(communication);
  }

  closeEdit(): void {
    this.editingCommunication.set(null);
  }

  onUpdated(): void {
    this.editingCommunication.set(null);
    this.refresh();
  }

  typeIcon(type: CommunicationType): string {
    return TYPE_ICON[type] ?? 'pi-calendar';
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

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  memberAvatar(userId: string): AvatarStyle {
    return MEMBER_AVATAR_COLORS[this.hashCode(userId) % MEMBER_AVATAR_COLORS.length];
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  canUpdateStatus(communication: Communication): boolean {
    if (this.auth.isAdmin()) return true;
    const currentUserId = this.auth.currentUser()?.id;
    return communication.participants.some((p) => p.id === currentUserId);
  }

  updateStatus(communication: Communication, status: CommunicationStatus): void {
    this.communicationsService.updateStatus(communication.id, status).subscribe({
      next: () => this.refresh(),
      error: () => this.errorMessage.set('Failed to update meeting status.'),
    });
  }

  askDeleteCommunication(communication: Communication): void {
    this.communicationPendingDelete.set(communication);
  }

  cancelDeleteCommunication(): void {
    this.communicationPendingDelete.set(null);
  }

  deleteCommunication(communication: Communication): void {
    this.communicationsService.delete(communication.id).subscribe({
      next: () => {
        this.communicationPendingDelete.set(null);
        this.selectedCommunication.set(null);
        this.refresh();
      },
      error: () => {
        this.communicationPendingDelete.set(null);
        this.errorMessage.set('Failed to delete communication.');
      },
    });
  }
}
