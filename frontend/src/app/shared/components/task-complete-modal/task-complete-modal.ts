import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { Task } from '../../../core/models/task.model';
import { TasksService } from '../../../core/services/tasks.service';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

@Component({
  selector: 'app-task-complete-modal',
  imports: [FormsModule, TranslateModule, Modal, ModalFooter],
  templateUrl: './task-complete-modal.html',
  styleUrl: './task-complete-modal.scss',
})
export class TaskCompleteModal {
  @Input({ required: true }) task!: Task;
  @Output() closed = new EventEmitter<void>();
  @Output() completed = new EventEmitter<Task>();

  private readonly tasksService = inject(TasksService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly selectedFiles = signal<File[]>([]);

  resolutionDescription = '';

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;
    this.selectedFiles.update((list) => [...list, ...files]);
  }

  removeFile(index: number): void {
    this.selectedFiles.update((list) => list.filter((_, i) => i !== index));
  }

  submit(): void {
    const resolution = this.resolutionDescription.trim();
    if (!resolution) {
      this.errorMessage.set('tasks.complete.resolutionRequired');
      return;
    }
    const existingCount = this.task.attachments?.length ?? 0;
    if (existingCount === 0 && this.selectedFiles().length === 0) {
      this.errorMessage.set('tasks.complete.proofRequired');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);

    const finish = () => {
      this.tasksService.updateStatus(this.task.id, 'DONE', resolution).subscribe({
        next: (task) => {
          this.saving.set(false);
          this.completed.emit(task);
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(
            typeof err.error?.message === 'string' ? err.error.message : 'errors.tasks.statusFailed',
          );
          this.saving.set(false);
        },
      });
    };

    const files = this.selectedFiles();
    if (files.length > 0) {
      this.tasksService.uploadAttachments(this.task.id, files).subscribe({
        next: () => finish(),
        error: () => {
          this.errorMessage.set('tasks.complete.uploadFailed');
          this.saving.set(false);
        },
      });
    } else {
      finish();
    }
  }

  close(): void {
    this.closed.emit();
  }
}
