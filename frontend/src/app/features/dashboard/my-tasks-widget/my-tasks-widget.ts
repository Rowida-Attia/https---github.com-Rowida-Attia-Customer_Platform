import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { TasksService } from '../../../core/services/tasks.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskStatus } from '../../../core/models/task.model';
import { Communication } from '../../../core/models/communication.model';
import { TaskDetailModal } from '../../tasks/task-detail-modal/task-detail-modal';
import { TaskCompleteModal } from '../../tasks/task-complete-modal/task-complete-modal';
import { CommunicationDetailModal } from '../../communications/communication-detail-modal/communication-detail-modal';

@Component({
  selector: 'app-my-tasks-widget',
  imports: [
    DatePipe,
    RouterLink,
    TranslateModule,
    TaskDetailModal,
    TaskCompleteModal,
    CommunicationDetailModal,
  ],
  templateUrl: './my-tasks-widget.html',
  styleUrl: './my-tasks-widget.scss',
})
export class MyTasksWidget implements OnInit {
  private readonly tasksService = inject(TasksService);
  private readonly communicationsService = inject(CommunicationsService);
  private readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly viewingTask = signal<Task | null>(null);
  readonly viewingMeeting = signal<Communication | null>(null);
  readonly wrapUpTaskId = signal<string | null>(null);
  readonly taskPendingComplete = signal<Task | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.tasksService.list({ assigneeId: userId }).subscribe({
      next: (tasks) => {
        this.tasks.set(
          tasks
            .filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS')
            .sort((a, b) => {
              const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
              const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
              return aDue - bDue;
            }),
        );
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.dashboard.myTasksLoadFailed');
        this.loading.set(false);
      },
    });
  }

  isOverdue(task: Task): boolean {
    if (!task.dueDate) return false;
    return new Date(task.dueDate).getTime() < Date.now();
  }

  statusLabel(status: TaskStatus): string {
    return `presentation.taskStatus.${status}`;
  }

  openView(task: Task): void {
    this.viewingTask.set(task);
  }

  closeView(): void {
    this.viewingTask.set(null);
  }

  updateStatus(task: Task, status: TaskStatus): void {
    if (status === 'DONE' && task.type === 'MEETING_ACTION') {
      this.taskPendingComplete.set(task);
      return;
    }
    this.tasksService.updateStatus(task.id, status).subscribe({
      next: (updated) => this.applyTaskUpdate(updated),
      error: () => this.errorMessage.set('errors.tasks.statusFailed'),
    });
  }

  closeComplete(): void {
    this.taskPendingComplete.set(null);
  }

  onCompleted(task: Task): void {
    this.taskPendingComplete.set(null);
    this.applyTaskUpdate(task);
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

  closeMeeting(): void {
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
  }

  onWrapUpSaved(): void {
    this.closeMeeting();
    this.load();
  }

  onActionCreated(task: Task): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId || task.assigneeId !== userId) return;
    if (task.status !== 'OPEN' && task.status !== 'IN_PROGRESS') return;
    const exists = this.tasks().some((t) => t.id === task.id);
    this.tasks.update((list) => (exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]));
  }

  onTaskUpdated(task: Task): void {
    this.applyTaskUpdate(task);
  }

  private applyTaskUpdate(updated: Task): void {
    const stillOpen = updated.status === 'OPEN' || updated.status === 'IN_PROGRESS';
    this.tasks.update((list) => {
      if (!stillOpen) return list.filter((t) => t.id !== updated.id);
      return list.map((t) => (t.id === updated.id ? updated : t));
    });
    if (this.viewingTask()?.id === updated.id) {
      this.viewingTask.set(updated);
    }
  }
}
