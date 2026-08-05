import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TasksService } from '../../core/services/tasks.service';
import { AuthService } from '../../core/services/auth.service';
import { Task, TaskStatus, TaskType } from '../../core/models/task.model';
import { TaskFormModal } from './task-form-modal/task-form-modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

type StatusFilter = 'ALL' | TaskStatus;
type TypeFilter = 'ALL' | TaskType;

const STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};

const TYPE_LABELS: Record<TaskType, string> = {
  DATA_UPDATE: 'Data Update',
  MEETING_ACTION: 'Meeting Action',
};

@Component({
  selector: 'app-tasks',
  imports: [FormsModule, DatePipe, TaskFormModal, ConfirmDialog],
  templateUrl: './tasks.html',
  styleUrl: './tasks.scss',
})
export class Tasks implements OnInit {
  private readonly tasksService = inject(TasksService);
  readonly auth = inject(AuthService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly showFormModal = signal(false);
  readonly editingTask = signal<Task | null>(null);
  readonly taskPendingDelete = signal<Task | null>(null);
  readonly deleting = signal(false);

  readonly mineOnly = signal(false);
  readonly statusFilter = signal<StatusFilter>('ALL');
  readonly typeFilter = signal<TypeFilter>('ALL');

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
  readonly statusOptions: StatusFilter[] = ['ALL', ...this.statuses];
  readonly typeOptions: TypeFilter[] = ['ALL', 'DATA_UPDATE', 'MEETING_ACTION'];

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
        this.errorMessage.set("Couldn't load tasks. Check your connection and try again.");
        this.loading.set(false);
      },
    });
  }

  private statusRank(status: TaskStatus): number {
    return { OPEN: 0, IN_PROGRESS: 1, DONE: 2, CANCELLED: 3 }[status];
  }

  statusLabel(status: TaskStatus): string {
    return STATUS_LABELS[status];
  }

  typeLabel(type: TaskType): string {
    return TYPE_LABELS[type];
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
    return this.auth.isAdmin() || task.assigneeId === this.auth.currentUser()?.id;
  }

  isOverdue(task: Task): boolean {
    if (!task.dueDate || task.status === 'DONE' || task.status === 'CANCELLED') return false;
    return new Date(task.dueDate).getTime() < Date.now();
  }

  updateStatus(task: Task, status: TaskStatus): void {
    this.tasksService.updateStatus(task.id, status).subscribe({
      next: (updated) => this.tasks.update((list) => list.map((t) => (t.id === updated.id ? updated : t))),
      error: () => this.errorMessage.set("Couldn't update that task's status."),
    });
  }

  openCreate(): void {
    this.editingTask.set(null);
    this.showFormModal.set(true);
  }

  openEdit(task: Task): void {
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
    const exists = this.tasks().some((t) => t.id === task.id);
    this.tasks.update((list) => (exists ? list.map((t) => (t.id === task.id ? task : t)) : [task, ...list]));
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
        this.errorMessage.set("Couldn't delete that task. It may have already been removed.");
      },
    });
  }
}
