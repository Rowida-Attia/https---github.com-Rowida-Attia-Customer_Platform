import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { CeoInboxTask, TasksService } from '../../core/services/tasks.service';
import { CommunicationsService } from '../../core/services/communications.service';
import { UsersService } from '../../core/services/users.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import { PermissionsService } from '../../core/services/permissions.service';
import { LocaleService } from '../../core/services/locale.service';
import { Task, TaskActionType, TaskStatus, TaskType } from '../../core/models/task.model';
import { Communication } from '../../core/models/communication.model';
import { User } from '../../core/models/user.model';
import { BusinessEntity } from '../../core/models/business-entity.model';
import { Group } from '../../core/models/group.model';
import { TaskFormModal } from './task-form-modal/task-form-modal';
import { TaskCompleteModal } from './task-complete-modal/task-complete-modal';
import { TaskDetailModal } from './task-detail-modal/task-detail-modal';
import { CommunicationDetailModal } from '../communications/communication-detail-modal/communication-detail-modal';
import { CommunicationCreateModal } from '../communications/communication-create-modal/communication-create-modal';
import { AdHocCommunicationModal } from './ad-hoc-communication-modal/ad-hoc-communication-modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

type StatusFilter = 'ALL' | TaskStatus;
type TypeFilter = 'ALL' | TaskType;

@Component({
  selector: 'app-tasks',
  imports: [
    FormsModule,
    DatePipe,
    RouterLink,
    TranslateModule,
    TaskFormModal,
    TaskCompleteModal,
    TaskDetailModal,
    CommunicationDetailModal,
    CommunicationCreateModal,
    AdHocCommunicationModal,
    ConfirmDialog,
  ],
  templateUrl: './tasks.html',
  styleUrl: './tasks.scss',
})
export class Tasks implements OnInit {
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
  readonly editingTask = signal<Task | null>(null);
  readonly viewingTask = signal<Task | null>(null);
  readonly viewingMeeting = signal<Communication | null>(null);
  readonly wrapUpTaskId = signal<string | null>(null);
  readonly showCopyMeetingModal = signal(false);
  readonly showAdHocCommunicationModal = signal(false);
  readonly copyFromCommunication = signal<Communication | null>(null);
  readonly copyModalUsers = signal<User[]>([]);
  readonly copyModalEntities = signal<BusinessEntity[]>([]);
  readonly copyModalGroups = signal<Group[]>([]);
  readonly taskPendingComplete = signal<Task | null>(null);
  readonly taskPendingDelete = signal<Task | null>(null);
  readonly deleting = signal(false);

  readonly mineOnly = signal(false);
  readonly statusFilter = signal<StatusFilter>('ALL');
  readonly typeFilter = signal<TypeFilter>('ALL');

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
  readonly statusOptions: StatusFilter[] = ['ALL', ...this.statuses];
  readonly typeOptions: TypeFilter[] = ['ALL', 'DATA_UPDATE', 'MEETING_ACTION', 'UPDATE_MEETING_DETAILS'];

  readonly filteredTasks = computed(() => {
    const userId = this.auth.currentUser()?.id;
    let result = this.tasks();
    if (this.mineOnly()) {
      result = result.filter((t) => t.assigneeId === userId);
    }
    if (this.statusFilter() !== 'ALL') {
      result = result.filter((t) => t.status === this.statusFilter());
    }
    if (this.typeFilter() !== 'ALL') {
      result = result.filter((t) => t.type === this.typeFilter());
    }
    return [...result].sort((a, b) => {
      if (a.status !== b.status) return this.statusRank(a.status) - this.statusRank(b.status);
      const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
      const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
      return aDue - bDue;
    });
  });

  readonly myOpenCount = computed(() => {
    const userId = this.auth.currentUser()?.id;
    return this.tasks().filter((t) => t.assigneeId === userId && t.status !== 'DONE' && t.status !== 'CANCELLED')
      .length;
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.tasksService.list().subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.tasks.loadFailed');
        this.loading.set(false);
      },
    });
  }

  private statusRank(status: TaskStatus): number {
    return { OPEN: 0, IN_PROGRESS: 1, DONE: 2, CANCELLED: 3 }[status];
  }

  statusKey(status: TaskStatus): string {
    return `presentation.taskStatus.${status}`;
  }

  typeKey(type: TaskType): string {
    return `presentation.taskType.${type}`;
  }

  actionTypeKey(type: TaskActionType): string {
    return `presentation.taskActionType.${type}`;
  }

  setMineOnly(value: boolean): void {
    this.mineOnly.set(value);
  }

  setStatusFilter(value: StatusFilter): void {
    this.statusFilter.set(value);
  }

  setTypeFilter(value: TypeFilter): void {
    this.typeFilter.set(value);
  }

  canUpdateStatus(task: Task): boolean {
    return (
      this.auth.isAdmin() ||
      this.auth.isCeoOffice() ||
      task.assigneeId === this.auth.currentUser()?.id
    );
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
        if (this.viewingTask()?.id === updated.id) {
          this.viewingTask.set(updated);
        }
      },
      error: () => this.errorMessage.set('errors.tasks.statusFailed'),
    });
  }

  closeComplete(): void {
    this.taskPendingComplete.set(null);
  }

  onCompleted(task: Task): void {
    this.taskPendingComplete.set(null);
    this.tasks.update((list) => list.map((t) => (t.id === task.id ? task : t)));
    if (this.viewingTask()?.id === task.id) {
      this.viewingTask.set(task);
    }
  }

  openView(task: Task): void {
    this.viewingTask.set(task);
  }

  closeView(): void {
    this.viewingTask.set(null);
  }

  meetingLabel(task: Task): string {
    const c = task.communication;
    if (!c) return '';
    return c.businessEntity?.name || c.organization || task.businessEntity?.name || '';
  }

  openMeeting(communicationId: string, event: Event): void {
    event.stopPropagation();
    this.viewingTask.set(null);
    this.wrapUpTaskId.set(null);
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => this.viewingMeeting.set(communication),
      error: () => this.errorMessage.set('errors.tasks.meetingLoadFailed'),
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
      error: () => this.errorMessage.set('errors.tasks.meetingLoadFailed'),
    });
  }

  onCopyMeetingRequested(communication: Communication): void {
    this.viewingTask.set(null);
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
    this.showAdHocCommunicationModal.set(false);
    this.copyFromCommunication.set(communication);
    this.loadCommunicationLookups(() => this.showCopyMeetingModal.set(true));
  }

  openAdHocCommunication(): void {
    this.viewingTask.set(null);
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
    this.showCopyMeetingModal.set(false);
    this.copyFromCommunication.set(null);
    this.showFormModal.set(false);
    this.showAdHocCommunicationModal.set(true);
  }

  closeAdHocCommunication(): void {
    this.showAdHocCommunicationModal.set(false);
  }

  onAdHocCommunicationCreated(): void {
    this.closeAdHocCommunication();
    this.refresh();
  }

  private loadCommunicationLookups(onReady: () => void): void {
    forkJoin({
      users: this.usersService.list(),
      businessEntities: this.businessEntitiesService.list(),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ users, businessEntities, groups }) => {
        this.copyModalUsers.set(users);
        this.copyModalEntities.set(businessEntities);
        this.copyModalGroups.set(groups);
        onReady();
      },
      error: () => this.errorMessage.set('errors.tasks.meetingLoadFailed'),
    });
  }

  closeCopyMeeting(): void {
    this.showCopyMeetingModal.set(false);
    this.copyFromCommunication.set(null);
  }

  onCopyMeetingCreated(): void {
    this.closeCopyMeeting();
    this.refresh();
  }

  openCreate(): void {
    this.editingTask.set(null);
    this.showFormModal.set(true);
  }

  openEdit(task: Task): void {
    this.viewingTask.set(null);
    this.editingTask.set(task);
    this.showFormModal.set(true);
  }

  closeForm(): void {
    this.showFormModal.set(false);
    this.editingTask.set(null);
  }

  onSaved(task: Task): void {
    this.showFormModal.set(false);
    this.editingTask.set(null);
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
    this.editingTask.set(null);
    const exists = this.tasks().some((t) => t.id === task.id);
    this.tasks.update((list) => (exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]));
    const communicationId = task.communicationId ?? task.communication?.id;
    if (!communicationId) return;
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => {
        this.wrapUpTaskId.set(task.id);
        this.viewingMeeting.set(communication);
      },
      error: () => this.errorMessage.set('errors.tasks.meetingLoadFailed'),
    });
  }

  onWrapUpSaved(): void {
    this.closeMeeting();
    this.refresh();
  }

  askDelete(task: Task): void {
    this.taskPendingDelete.set(task);
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.taskPendingDelete.set(null);
  }

  confirmDelete(): void {
    const task = this.taskPendingDelete();
    if (!task || this.deleting()) return;
    this.deleting.set(true);
    this.tasksService.delete(task.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.taskPendingDelete.set(null);
        this.tasks.update((list) => list.filter((t) => t.id !== task.id));
      },
      error: () => {
        this.deleting.set(false);
        this.taskPendingDelete.set(null);
        this.errorMessage.set('errors.tasks.deleteFailed');
      },
    });
  }
}
