import { Component, Input, OnChanges, SimpleChanges, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { TasksService } from '../../../core/services/tasks.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { AuthService } from '../../../core/services/auth.service';
import { PermissionsService } from '../../../core/services/permissions.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskStatus, TaskType } from '../../../core/models/task.model';
import { Communication } from '../../../core/models/communication.model';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { TaskFormModal } from '../../tasks/task-form-modal/task-form-modal';
import { TaskCompleteModal } from '../../tasks/task-complete-modal/task-complete-modal';
import { TaskDetailModal } from '../../tasks/task-detail-modal/task-detail-modal';
import { CommunicationDetailModal } from '../../communications/communication-detail-modal/communication-detail-modal';
import { CommunicationCreateModal } from '../../communications/communication-create-modal/communication-create-modal';
import { CeoInboxTask } from '../../../core/services/ceo-office.service';

const STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: 'presentation.taskStatus.OPEN',
  IN_PROGRESS: 'presentation.taskStatus.IN_PROGRESS',
  DONE: 'presentation.taskStatus.DONE',
  CANCELLED: 'presentation.taskStatus.CANCELLED',
};

interface TaskMeetingGroup {
  key: string;
  communicationId: string | null;
  meetingLabel: string;
  scheduledAt: string | null;
  status: string | null;
  tasks: Task[];
}

@Component({
  selector: 'app-entity-tasks-panel',
  imports: [
    DatePipe,
    FormsModule,
    TaskFormModal,
    TaskCompleteModal,
    TaskDetailModal,
    CommunicationDetailModal,
    CommunicationCreateModal,
    TranslateModule,
  ],
  templateUrl: './entity-tasks-panel.html',
  styleUrl: './entity-tasks-panel.scss',
})
export class EntityTasksPanel implements OnChanges {
  @Input({ required: true }) entityId!: string;
  @Input() entityName = '';

  private readonly tasksService = inject(TasksService);
  private readonly communicationsService = inject(CommunicationsService);
  private readonly usersService = inject(UsersService);
  private readonly businessEntitiesService = inject(BusinessEntitiesService);
  private readonly groupsService = inject(GroupsService);
  readonly auth = inject(AuthService);
  readonly permissions = inject(PermissionsService);
  readonly locale = inject(LocaleService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showFormModal = signal(false);
  readonly taskPendingComplete = signal<Task | null>(null);
  readonly viewingTask = signal<Task | null>(null);
  readonly viewingMeeting = signal<Communication | null>(null);
  readonly wrapUpTaskId = signal<string | null>(null);
  readonly showCopyMeetingModal = signal(false);
  readonly copyFromCommunication = signal<Communication | null>(null);
  readonly copyModalUsers = signal<User[]>([]);
  readonly copyModalEntities = signal<BusinessEntity[]>([]);
  readonly copyModalGroups = signal<Group[]>([]);

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

  readonly groups = computed<TaskMeetingGroup[]>(() => {
    const entityLabel = this.entityName || '';
    const byMeeting = new Map<string, TaskMeetingGroup>();
    const other: Task[] = [];

    for (const task of this.tasks()) {
      const c = task.communication;
      if (!c?.id) {
        other.push(task);
        continue;
      }
      let group = byMeeting.get(c.id);
      if (!group) {
        group = {
          key: c.id,
          communicationId: c.id,
          meetingLabel:
            c.businessEntity?.name ||
            c.organization ||
            entityLabel ||
            'entities.tasksPanel.meetingFallback',
          scheduledAt: c.scheduledAt,
          status: c.status ?? null,
          tasks: [],
        };
        byMeeting.set(c.id, group);
      }
      group.tasks.push(task);
    }

    const meetingGroups = [...byMeeting.values()].sort((a, b) => {
      const aTime = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const bTime = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return bTime - aTime;
    });

    if (other.length > 0) {
      meetingGroups.push({
        key: '__other__',
        communicationId: null,
        meetingLabel: 'entities.tasksPanel.otherTasks',
        scheduledAt: null,
        status: null,
        tasks: other,
      });
    }

    return meetingGroups;
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['entityId']) {
      this.load();
    }
  }

  private load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.tasksService.list({ businessEntityId: this.entityId }).subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.entities.tasksLoadFailed');
        this.loading.set(false);
      },
    });
  }

  statusLabel(status: TaskStatus): string {
    return STATUS_LABELS[status];
  }

  typeLabel(type: TaskType): string {
    return `presentation.taskType.${type}`;
  }

  meetingLabelForTask(task: Task): string {
    const c = task.communication;
    if (!c) return '';
    return c.businessEntity?.name || c.organization || this.entityName || '';
  }

  canUpdateStatus(task: Task): boolean {
    return (
      this.auth.isAdmin() ||
      this.auth.isCeoOffice() ||
      task.assigneeId === this.auth.currentUser()?.id
    );
  }

  updateStatus(task: Task, status: TaskStatus): void {
    if (status === 'DONE' && task.type === 'MEETING_ACTION') {
      this.taskPendingComplete.set(task);
      return;
    }
    this.tasksService.updateStatus(task.id, status).subscribe({
      next: (updated) => {
        this.tasks.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
        if (this.viewingTask()?.id === updated.id) this.viewingTask.set(updated);
      },
      error: () => this.errorMessage.set('errors.entities.taskStatusFailed'),
    });
  }

  openView(task: Task): void {
    this.viewingTask.set(task);
  }

  closeView(): void {
    this.viewingTask.set(null);
  }

  openMeeting(communicationId: string, event: Event): void {
    event.stopPropagation();
    this.viewingTask.set(null);
    this.wrapUpTaskId.set(null);
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => this.viewingMeeting.set(communication),
      error: () => this.errorMessage.set('errors.entities.meetingLoadFailed'),
    });
  }

  closeMeeting(): void {
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
  }

  onMeetingRequested(communicationId: string): void {
    const task = this.viewingTask();
    const followUpId = task?.type === 'UPDATE_MEETING_DETAILS' ? task.id : null;
    this.viewingTask.set(null);
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => {
        this.wrapUpTaskId.set(followUpId);
        this.viewingMeeting.set(communication);
      },
      error: () => this.errorMessage.set('errors.entities.meetingLoadFailed'),
    });
  }

  onCopyMeetingRequested(communication: Communication): void {
    this.viewingTask.set(null);
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
    this.copyFromCommunication.set(communication);
    forkJoin({
      users: this.usersService.list(),
      businessEntities: this.businessEntitiesService.list(),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ users, businessEntities, groups }) => {
        this.copyModalUsers.set(users);
        this.copyModalEntities.set(businessEntities);
        this.copyModalGroups.set(groups);
        this.showCopyMeetingModal.set(true);
      },
      error: () => this.errorMessage.set('errors.entities.meetingLoadFailed'),
    });
  }

  closeCopyMeeting(): void {
    this.showCopyMeetingModal.set(false);
    this.copyFromCommunication.set(null);
  }

  onCopyMeetingCreated(): void {
    this.closeCopyMeeting();
    this.load();
  }

  closeComplete(): void {
    this.taskPendingComplete.set(null);
  }

  onCompleted(task: Task): void {
    this.taskPendingComplete.set(null);
    this.tasks.update((list) => list.map((t) => (t.id === task.id ? task : t)));
    if (this.viewingTask()?.id === task.id) this.viewingTask.set(task);
  }

  openCreate(): void {
    this.showFormModal.set(true);
  }

  closeForm(): void {
    this.showFormModal.set(false);
  }

  onSaved(task: Task): void {
    this.showFormModal.set(false);
    this.onActionCreated(task);
  }

  onActionCreated(task: Task): void {
    const exists = this.tasks().some((t) => t.id === task.id);
    this.tasks.update((list) => (exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]));
  }

  onTaskUpdated(task: Task): void {
    this.tasks.update((list) => list.map((t) => (t.id === task.id ? task : t)));
    if (this.viewingTask()?.id === task.id) this.viewingTask.set(task);
  }

  onMeetingFollowUpCreated(task: CeoInboxTask): void {
    this.showFormModal.set(false);
    const exists = this.tasks().some((t) => t.id === task.id);
    this.tasks.update((list) => (exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]));
    const communicationId = task.communicationId ?? task.communication?.id;
    if (!communicationId) return;
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => {
        this.wrapUpTaskId.set(task.id);
        this.viewingMeeting.set(communication);
      },
      error: () => this.errorMessage.set('errors.entities.meetingLoadFailed'),
    });
  }

  onWrapUpSaved(): void {
    this.closeMeeting();
    this.load();
  }

  isOtherGroup(group: TaskMeetingGroup): boolean {
    return group.communicationId === null;
  }

  isMeetingLabelKey(label: string): boolean {
    return label.startsWith('entities.tasksPanel.');
  }
}
