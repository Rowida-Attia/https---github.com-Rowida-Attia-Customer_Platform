import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { TasksService } from '../../../core/services/tasks.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskStatus } from '../../../core/models/task.model';

@Component({
  selector: 'app-my-tasks-widget',
  imports: [DatePipe, RouterLink, TranslateModule],
  templateUrl: './my-tasks-widget.html',
  styleUrl: './my-tasks-widget.scss',
})
export class MyTasksWidget implements OnInit {
  private readonly tasksService = inject(TasksService);
  private readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const userId = this.auth.currentUser()?.id;
    if (!userId) {
      this.loading.set(false);
      return;
    }
    this.tasksService.list({ assigneeId: userId }).subscribe({
      next: (tasks) => {
        this.tasks.set(
          tasks
            .filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS')
            .sort((a, b) => {
              const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
              const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
              return aDue - bDue;
            })
            .slice(0, 6),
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
}
