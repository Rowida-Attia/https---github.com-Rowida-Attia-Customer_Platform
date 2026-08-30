import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { CommunicationsService } from '../../core/services/communications.service';
import { UsersService } from '../../core/services/users.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import { PermissionsService } from '../../core/services/permissions.service';
import { LocaleService } from '../../core/services/locale.service';
import {
  Communication,
  CommunicationStatus,
  CommunicationType,
} from '../../core/models/communication.model';
import { BusinessEntity, BusinessEntityAttendee } from '../../core/models/business-entity.model';
import { Group } from '../../core/models/group.model';
import { User } from '../../core/models/user.model';
import {
  communicationStatusLabel,
  communicationTypeIcon,
  communicationTypeLabel,
} from '../../core/utils/communication-presentation.util';
import { CommunicationCreateModal } from '../../shared/components/communication-create-modal/communication-create-modal';
import { CommunicationDetailModal } from '../../shared/components/communication-detail-modal/communication-detail-modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import {
  MultiSelect,
  MultiSelectOption,
} from '../../shared/components/multi-select/multi-select';

interface CalendarDay {
  date: Date;
  isToday: boolean;
  communications: Communication[];
  visibleCommunications: Communication[];
  hiddenCount: number;
}

const MAX_VISIBLE_EVENTS = 3;

type ViewMode = 'calendar' | 'list';

const WEEKDAY_LABEL_KEYS = [
  'presentation.weekdayShort.sun',
  'presentation.weekdayShort.mon',
  'presentation.weekdayShort.tue',
  'presentation.weekdayShort.wed',
  'presentation.weekdayShort.thu',
  'presentation.weekdayShort.fri',
  'presentation.weekdayShort.sat',
];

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
    TranslateModule,
    CommunicationCreateModal,
    CommunicationDetailModal,
    ConfirmDialog,
    MultiSelect,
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
  readonly permissions = inject(PermissionsService);
  readonly locale = inject(LocaleService);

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

  readonly meetingsForCopy = computed(() =>
    this.communications().filter((c) => c.type === 'MEETING'),
  );
  readonly statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];
  readonly types: CommunicationType[] = ['MEETING', 'CALL', 'MESSAGE'];
  readonly weekDayLabels = WEEKDAY_LABEL_KEYS;

  readonly viewMode = signal<ViewMode>('calendar');
  readonly searchTerm = signal('');
  readonly statusFilter = signal<string[]>([]);
  readonly typeFilter = signal<string[]>([]);
  readonly entityFilter = signal<string[]>([]);
  readonly typeFilterOptions: MultiSelectOption[] = this.types.map((type) => ({
    value: type,
    label: communicationTypeLabel(type),
    icon: communicationTypeIcon(type),
  }));
  readonly statusFilterOptions: MultiSelectOption[] = this.statuses.map((status) => ({
    value: status,
    label: communicationStatusLabel(status),
    icon:
      status === 'COMPLETED' ? 'pi-check-circle' : status === 'CANCELLED' ? 'pi-times-circle' : 'pi-clock',
  }));
  readonly entityFilterOptions = computed<MultiSelectOption[]>(() =>
    this.businessEntities().map((entity) => ({
      value: entity.id,
      label: entity.name,
      translate: false,
    })),
  );

  private readonly now = new Date();
  readonly viewDate = signal(new Date(this.now.getFullYear(), this.now.getMonth(), 1));

  readonly monthLabel = computed(() =>
    this.viewDate().toLocaleDateString(this.locale.dateLocale(), { month: 'long', year: 'numeric' }),
  );

  readonly isCurrentMonth = computed(() => {
    const view = this.viewDate();
    const today = new Date();
    return view.getFullYear() === today.getFullYear() && view.getMonth() === today.getMonth();
  });

  readonly expandedDayKeys = signal<ReadonlySet<string>>(new Set());

  readonly filteredCommunications = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const statuses = this.statusFilter();
    const types = this.typeFilter();
    const entityIds = this.entityFilter();

    return this.communications()
      .filter((c) => {
        if (statuses.length > 0 && !statuses.includes(c.status)) return false;
        if (types.length > 0 && !types.includes(c.type)) return false;
        if (entityIds.length > 0) {
          const entityId = c.businessEntityId ?? c.businessEntity?.id;
          if (!entityId || !entityIds.includes(entityId)) return false;
        }
        if (!term) return true;
        const haystack = [
          c.subject,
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
    const ids = this.entityFilter();
    if (ids.length !== 1) return null;
    return this.businessEntities().find((e) => e.id === ids[0])?.name ?? null;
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

  /** Grid column (1-7, Sun-Sat) the 1st of the viewed month falls on, so the
   * calendar grid can place it directly without leading placeholder cells. */
  readonly firstDayColumn = computed<number>(() => {
    const view = this.viewDate();
    return new Date(view.getFullYear(), view.getMonth(), 1).getDay() + 1;
  });

  readonly calendarDays = computed<CalendarDay[]>(() => {
    const view = this.viewDate();
    const year = view.getFullYear();
    const month = view.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const byDay = this.communicationsByDay();
    const todayKey = dateKey(new Date());
    const expanded = this.expandedDayKeys();

    const days: CalendarDay[] = [];
    for (let dayOfMonth = 1; dayOfMonth <= daysInMonth; dayOfMonth++) {
      const date = new Date(year, month, dayOfMonth);
      const key = dateKey(date);
      const communications = byDay.get(key) ?? [];
      const showAll = expanded.has(key) || communications.length <= MAX_VISIBLE_EVENTS;
      days.push({
        date,
        isToday: key === todayKey,
        communications,
        visibleCommunications: showAll ? communications : communications.slice(0, MAX_VISIBLE_EVENTS),
        hiddenCount: showAll ? 0 : communications.length - MAX_VISIBLE_EVENTS,
      });
    }
    return days;
  });

  ngOnInit(): void {
    const entityFromQuery = this.route.snapshot.queryParamMap.get('entity');
    if (entityFromQuery) {
      this.entityFilter.set([entityFromQuery]);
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
        this.errorMessage.set('errors.communications.calendarLoadFailed');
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
    this.entityFilter.set([]);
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
    const today = new Date();
    this.viewDate.set(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  expandDay(day: CalendarDay): void {
    this.expandedDayKeys.update((keys) => new Set([...keys, dateKey(day.date)]));
  }

  selectCommunication(communication: Communication): void {
    this.selectedCommunication.set(communication);
  }

  closeDetail(): void {
    this.selectedCommunication.set(null);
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

  /** Subject when set; otherwise entity/org name, or a type label key. */
  eventTitle(communication: Communication): string {
    return (
      communication.subject?.trim() ||
      communication.businessEntity?.name ||
      communication.organization ||
      this.typeLabel(communication.type)
    );
  }

  customerName(communication: Communication): string {
    return communication.businessEntity?.name || communication.organization || '';
  }

  canUpdateStatus(communication: Communication): boolean {
    if (this.auth.isAdmin()) return true;
    const currentUserId = this.auth.currentUser()?.id;
    return communication.participants.some((p) => p.id === currentUserId);
  }

  updateStatus(communication: Communication, status: CommunicationStatus): void {
    this.communicationsService.updateStatus(communication.id, status).subscribe({
      next: (updated) => this.upsertCommunication(updated),
      error: () => this.errorMessage.set('errors.communications.statusUpdateFailed'),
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
        this.errorMessage.set('errors.communications.deleteFailed');
      },
    });
  }
}
