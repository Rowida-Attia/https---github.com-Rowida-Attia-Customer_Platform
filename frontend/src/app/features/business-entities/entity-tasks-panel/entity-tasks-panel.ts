import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { TasksService } from '../../../core/services/tasks.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskStatus } from '../../../core/models/task.model';
import { TaskFormModal } from '../../tasks/task-form-modal/task-form-modal';

const STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: 'presentation.taskStatus.OPEN',
  IN_PROGRESS: 'presentation.taskStatus.IN_PROGRESS',
  DONE: 'presentation.taskStatus.DONE',
  CANCELLED: 'presentation.taskStatus.CANCELLED',
};

@Component({
  selector: 'app-entity-tasks-panel',
  imports: [DatePipe, FormsModule, TaskFormModal, TranslateModule],
  templateUrl: './entity-tasks-panel.html',
  styleUrl: './entity-tasks-panel.scss',
})
export class EntityTasksPanel implements OnChanges {
  @Input({ required: true }) entityId!: string;

  private readonly tasksService = inject(TasksService);
  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showFormModal = signal(false);

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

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

  canUpdateStatus(task: Task): boolean {
    return this.auth.isAdmin() || task.assigneeId === this.auth.currentUser()?.id;
  }

  updateStatus(task: Task, status: TaskStatus): void {
    this.tasksService.updateStatus(task.id, status).subscribe({
      next: (updated) => this.tasks.update((list) => list.map((t) => (t.id === updated.id ? updated : t))),
      error: () => this.errorMessage.set('errors.entities.taskStatusFailed'),
    });
  }

  openCreate(): void {
    this.showFormModal.set(true);
  }

  closeForm(): void {
    this.showFormModal.set(false);
  }

  onSaved(task: Task): void {
    this.showFormModal.set(false);
    this.tasks.update((list) => [task, ...list]);
  }
}
