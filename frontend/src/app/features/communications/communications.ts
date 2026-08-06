import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { CommunicationsService } from '../../core/services/communications.service';
import { UsersService } from '../../core/services/users.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
  CommunicationType,
  MeetingMode,
} from '../../core/models/communication.model';
import { BusinessEntity, BusinessEntityAttendee, BusinessEntityType } from '../../core/models/business-entity.model';
import { Group } from '../../core/models/group.model';
import { Role, User } from '../../core/models/user.model';
import {
  communicationStatusLabel,
  communicationTypeIcon,
  communicationTypeLabel,
} from '../../core/utils/communication-presentation.util';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../core/utils/brand-colors.util';
import { CommunicationCreateModal } from './communication-create-modal/communication-create-modal';
import { MeetingMinutesPanel } from './meeting-minutes-panel/meeting-minutes-panel';
import { MeetingMessagesPanel } from './meeting-messages-panel/meeting-messages-panel';
import { Modal, ModalFooter } from '../../shared/components/modal/modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

interface CalendarDay {
  date: Date;
  inCurrentMonth: boolean;
  isToday: boolean;
  communications: Communication[];
}

type ViewMode = 'calendar' | 'list';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  imports: [
    FormsModule,
    DatePipe,
    RouterLink,
    CommunicationCreateModal,
    MeetingMinutesPanel,
    MeetingMessagesPanel,
    Modal,
    ModalFooter,
    ConfirmDialog,
  ],
  templateUrl: './communications.html',
  styleUrl: './communications.scss',
})
export class Communications implements OnInit {
  private readonly communicationsService = inject(CommunicationsService);
  private readonly usersService = inject(UsersService);
  private readonly businessEntitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  private readonly route = inject(ActivatedRoute);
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
  readonly types: CommunicationType[] = ['MEETING', 'CALL', 'MESSAGE'];
  readonly weekDayLabels = WEEKDAY_LABELS;

  readonly viewMode = signal<ViewMode>('calendar');
  readonly searchTerm = signal('');
  readonly statusFilter = signal<CommunicationStatus | ''>('');
  readonly typeFilter = signal<CommunicationType | ''>('');
  readonly entityFilter = signal('');

  private readonly now = new Date();
  readonly viewDate = signal(new Date(this.now.getFullYear(), this.now.getMonth(), 1));

  readonly monthLabel = computed(() =>
    this.viewDate().toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  );

  readonly filteredCommunications = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    const type = this.typeFilter();
    const entityId = this.entityFilter();

    return this.communications()
      .filter((c) => {
        if (status && c.status !== status) return false;
        if (type && c.type !== type) return false;
        if (entityId && (c.businessEntityId ?? c.businessEntity?.id) !== entityId) return false;
        if (!term) return true;
        const haystack = [
          c.businessEntity?.name,
          c.organization,
          c.contactPerson,
          c.notes,
          c.location,
          c.meetingLink,
          ...c.participants.map((p) => p.name),
          ...(c.entityAttendees ?? []).map((a) => a.name),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(term);
      })
      .slice()
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });

  readonly filterEntityName = computed(() => {
    const id = this.entityFilter();
    if (!id) return null;
    return this.businessEntities().find((e) => e.id === id)?.name ?? null;
  });

  private readonly communicationsByDay = computed(() => {
    const map = new Map<string, Communication[]>();
    for (const c of this.filteredCommunications()) {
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
    const entityFromQuery = this.route.snapshot.queryParamMap.get('entity');
    if (entityFromQuery) {
      this.entityFilter.set(entityFromQuery);
      this.viewMode.set('list');
    }
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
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
        this.syncSelected(communications);
      },
      error: () => {
        this.errorMessage.set("Couldn't load the calendar. Try again.");
        this.loading.set(false);
      },
    });
  }

  private syncSelected(communications: Communication[]): void {
    const selected = this.selectedCommunication();
    if (selected) {
      this.selectedCommunication.set(communications.find((c) => c.id === selected.id) ?? null);
    }
  }

  private upsertCommunication(communication: Communication): void {
    this.communications.update((list) => {
      const index = list.findIndex((c) => c.id === communication.id);
      if (index === -1) return [...list, communication];
      const next = list.slice();
      next[index] = communication;
      return next;
    });
    this.syncSelected(this.communications());
  }

  private removeCommunication(id: string): void {
    this.communications.update((list) => list.filter((c) => c.id !== id));
    if (this.selectedCommunication()?.id === id) {
      this.selectedCommunication.set(null);
    }
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
  }

  clearEntityFilter(): void {
    this.entityFilter.set('');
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

  onCreated(communication: Communication): void {
    this.showCreateModal.set(false);
    this.upsertCommunication(communication);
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
          : entity,
      ),
    );
  }

  openEdit(communication: Communication): void {
    this.selectedCommunication.set(null);
    this.editingCommunication.set(communication);
  }

  closeEdit(): void {
    this.editingCommunication.set(null);
  }

  onUpdated(communication: Communication): void {
    this.editingCommunication.set(null);
    this.upsertCommunication(communication);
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

  formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  downloadAttachment(communication: Communication, attachment: CommunicationAttachment): void {
    this.communicationsService.downloadAttachment(communication.id, attachment.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.errorMessage.set(`Couldn't download ${attachment.fileName} — try again.`),
    });
  }

  eventTitle(communication: Communication): string {
    return communication.businessEntity?.name || communication.organization || this.typeLabel(communication.type);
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
      next: (updated) => this.upsertCommunication(updated),
      error: () => this.errorMessage.set("Couldn't update the status — try again."),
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
        this.removeCommunication(communication.id);
      },
      error: () => {
        this.communicationPendingDelete.set(null);
        this.errorMessage.set("Couldn't delete this communication — try again.");
      },
    });
  }
}
