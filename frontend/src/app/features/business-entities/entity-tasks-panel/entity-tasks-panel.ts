import { Component, Input, OnChanges, SimpleChanges, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { TasksService } from '../../../core/services/tasks.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { PermissionsService } from '../../../core/services/permissions.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskStatus } from '../../../core/models/task.model';
import { taskKind, taskKindLabel } from '../../../core/utils/task-presentation.util';
import { Communication } from '../../../core/models/communication.model';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { TaskCompleteModal } from '../../../shared/components/task-complete-modal/task-complete-modal';
import { TaskDetailModal } from '../../../shared/components/task-detail-modal/task-detail-modal';
import { CommunicationDetailModal } from '../../../shared/components/communication-detail-modal/communication-detail-modal';
import { CommunicationCreateModal } from '../../../shared/components/communication-create-modal/communication-create-modal';

const STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: 'presentation.taskStatus.OPEN',
  IN_PROGRESS: 'presentation.taskStatus.IN_PROGRESS',
  DONE: 'presentation.taskStatus.DONE',
  CANCELLED: 'presentation.taskStatus.CANCELLED',
};

const STATUS_SORT_RANK: Record<TaskStatus, number> = {
  OPEN: 0,
  IN_PROGRESS: 1,
  DONE: 2,
  CANCELLED: 3,
};

@Component({
  selector: 'app-entity-tasks-panel',
  imports: [
    DatePipe,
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
  readonly permissions = inject(PermissionsService);
  readonly locale = inject(LocaleService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly taskPendingComplete = signal<Task | null>(null);
  readonly viewingTask = signal<Task | null>(null);
  readonly viewingMeeting = signal<Communication | null>(null);
  readonly wrapUpTaskId = signal<string | null>(null);
  readonly showCopyMeetingModal = signal(false);
  readonly copyFromCommunication = signal<Communication | null>(null);
  readonly copyModalUsers = signal<User[]>([]);
  readonly copyModalEntities = signal<BusinessEntity[]>([]);
  readonly copyModalGroups = signal<Group[]>([]);

  readonly sortedTasks = computed<Task[]>(() =>
    [...this.tasks()].sort((a, b) => {
      const rank = STATUS_SORT_RANK[a.status] - STATUS_SORT_RANK[b.status];
      if (rank !== 0) return rank;
      const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
      const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY;
      if (aDue !== bDue) return aDue - bDue;
      return a.title.localeCompare(b.title);
    }),
  );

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

  kindLabel(task: Task): string {
    return taskKindLabel(taskKind(task));
  }

  kindClass(task: Task): string {
    return taskKind(task).toLowerCase().replace(/_/g, '-');
  }

  statusClass(status: TaskStatus): string {
    return status.toLowerCase().replace(/_/g, '-');
  }

  isOverdue(task: Task): boolean {
    if (!task.dueDate || task.status === 'DONE' || task.status === 'CANCELLED') return false;
    return new Date(task.dueDate).getTime() < Date.now();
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

  onTaskUpdated(task: Task): void {
    this.tasks.update((list) => list.map((t) => (t.id === task.id ? task : t)));
    if (this.viewingTask()?.id === task.id) this.viewingTask.set(task);
  }

  onWrapUpSaved(): void {
    this.closeMeeting();
    this.load();
  }
}
