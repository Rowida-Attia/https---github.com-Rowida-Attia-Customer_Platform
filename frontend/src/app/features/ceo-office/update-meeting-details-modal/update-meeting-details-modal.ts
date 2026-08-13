import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
} from '../../../core/models/communication.model';
import { Task, TaskStatus } from '../../../core/models/task.model';
import { CeoInboxTask } from '../../../core/services/ceo-office.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { TasksService } from '../../../core/services/tasks.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { MeetingMinutesPanel } from '../../communications/meeting-minutes-panel/meeting-minutes-panel';
import { TaskFormModal } from '../../tasks/task-form-modal/task-form-modal';
import { TaskDetailModal } from '../../tasks/task-detail-modal/task-detail-modal';
import { TaskCompleteModal } from '../../tasks/task-complete-modal/task-complete-modal';

@Component({
  selector: 'app-update-meeting-details-modal',
  imports: [
    DatePipe,
    FormsModule,
    TranslateModule,
    Modal,
    ModalFooter,
    MeetingMinutesPanel,
    TaskFormModal,
    TaskDetailModal,
    TaskCompleteModal,
  ],
  templateUrl: './update-meeting-details-modal.html',
  styleUrl: './update-meeting-details-modal.scss',
})
export class UpdateMeetingDetailsModal implements OnInit {
  @Input({ required: true }) task!: CeoInboxTask;
  @Output() closed = new EventEmitter<void>();
  @Output() updated = new EventEmitter<void>();

  private readonly communicationsService = inject(CommunicationsService);
  private readonly tasksService = inject(TasksService);
  readonly locale = inject(LocaleService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly attachments = signal<CommunicationAttachment[]>([]);
  readonly actionTasks = signal<Task[]>([]);
  readonly showActionForm = signal(false);
  readonly viewingAction = signal<Task | null>(null);
  readonly taskPendingComplete = signal<Task | null>(null);
  readonly uploading = signal(false);

  readonly statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];

  statusDraft: CommunicationStatus = 'SCHEDULED';
  scheduledAtDraft = '';
  durationDraft: number | null = null;

  ngOnInit(): void {
    const c = this.task.communication;
    this.statusDraft = (c?.status as CommunicationStatus) || 'SCHEDULED';
    this.scheduledAtDraft = c?.scheduledAt ? this.toLocalInput(c.scheduledAt) : '';
    this.durationDraft = c?.durationMinutes ?? null;
    this.attachments.set(c?.attachments ?? []);
    this.actionTasks.set(c?.tasks ?? []);
  }

  get communication(): Communication | null {
    const c = this.task.communication;
    if (!c?.id) return null;
    return c as unknown as Communication;
  }

  private toLocalInput(iso: string): string {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private isScheduleInFuture(): boolean {
    if (!this.scheduledAtDraft) return false;
    const start = new Date(this.scheduledAtDraft);
    const end = new Date(start.getTime() + (this.durationDraft ?? 0) * 60 * 1000);
    return end.getTime() > Date.now();
  }

  updateStatus(): void {
    const c = this.communication;
    if (!c) return;
    this.saving.set(true);
    this.errorMessage.set(null);
    this.communicationsService.updateStatus(c.id, this.statusDraft).subscribe({
      next: (updated) => {
        // Keep this modal open so the CEO can continue creating follow-up actions.
        if (this.task.communication) {
          this.task.communication = { ...this.task.communication, status: updated.status };
        }
        this.saving.set(false);
        this.updated.emit();
      },
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(
          typeof err.error?.message === 'string' ? err.error.message : 'errors.ceoOffice.statusFailed',
        );
        this.saving.set(false);
      },
    });
  }

  reschedule(): void {
    const c = this.communication;
    if (!c || !this.scheduledAtDraft) {
      this.errorMessage.set('errors.ceoOffice.scheduleRequired');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);

    const participantIds = (c.participants ?? []).map((p) => p.id);
    const entityAttendeeIds = (c.entityAttendees ?? []).map((a) => a.id);
    if (!c.businessEntityId || participantIds.length === 0) {
      this.errorMessage.set('errors.ceoOffice.rescheduleMissingData');
      this.saving.set(false);
      return;
    }

    const movingToFuture = this.isScheduleInFuture();

    this.communicationsService
      .update(c.id, {
        type: c.type,
        scheduledAt: new Date(this.scheduledAtDraft).toISOString(),
        notes: c.notes ?? null,
        businessEntityId: c.businessEntityId,
        organization: c.organization ?? null,
        contactPerson: c.contactPerson ?? null,
        position: c.position ?? null,
        contactEmail: c.contactEmail ?? null,
        contactPhone: c.contactPhone ?? null,
        businessPartnerType: c.businessPartnerType ?? null,
        meetingMode: c.meetingMode ?? null,
        meetingLink: c.meetingLink ?? null,
        location: c.location ?? null,
        durationMinutes: this.durationDraft,
        participantIds,
        entityAttendeeIds,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.updated.emit();
          if (movingToFuture) {
            this.closed.emit();
          }
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(
            typeof err.error?.message === 'string'
              ? err.error.message
              : 'errors.ceoOffice.rescheduleFailed',
          );
          this.saving.set(false);
        },
      });
  }

  onFilesSelected(event: Event): void {
    const c = this.communication;
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (!c || files.length === 0) return;

    this.uploading.set(true);
    this.errorMessage.set(null);
    this.communicationsService.uploadAttachments(c.id, files).subscribe({
      next: (created) => {
        this.attachments.update((list) => [...list, ...created]);
        this.uploading.set(false);
        this.updated.emit();
      },
      error: () => {
        this.errorMessage.set('errors.ceoOffice.attachFailed');
        this.uploading.set(false);
      },
    });
  }

  downloadAttachment(attachment: CommunicationAttachment): void {
    const c = this.communication;
    if (!c) return;
    this.errorMessage.set(null);
    this.communicationsService.downloadAttachment(c.id, attachment.id).subscribe({
      next: (blob) => {
        const mime = attachment.mimeType || blob.type || 'application/octet-stream';
        const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });
        const url = URL.createObjectURL(typed);
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (!opened) {
          const link = document.createElement('a');
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.click();
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.errorMessage.set('errors.ceoOffice.attachOpenFailed'),
    });
  }

  removeAttachment(attachment: CommunicationAttachment): void {
    const c = this.communication;
    if (!c) return;
    this.communicationsService.deleteAttachment(c.id, attachment.id).subscribe({
      next: () => {
        this.attachments.update((list) => list.filter((a) => a.id !== attachment.id));
        this.updated.emit();
      },
      error: () => this.errorMessage.set('errors.ceoOffice.attachDeleteFailed'),
    });
  }

  openActionForm(): void {
    this.showActionForm.set(true);
  }

  closeActionForm(): void {
    this.showActionForm.set(false);
  }

  onActionSaved(task: Task): void {
    this.showActionForm.set(false);
    this.actionTasks.update((list) => [task, ...list]);
    this.updated.emit();
  }

  openAction(task: Task): void {
    this.viewingAction.set(task);
  }

  closeAction(): void {
    this.viewingAction.set(null);
  }

  onActionStatusChange(status: TaskStatus): void {
    const action = this.viewingAction();
    if (!action) return;
    if (status === 'DONE' && action.type === 'MEETING_ACTION') {
      this.taskPendingComplete.set(action);
      return;
    }
    this.tasksService.updateStatus(action.id, status).subscribe({
      next: (updated) => this.applyActionUpdate(updated),
      error: () => this.errorMessage.set('errors.tasks.statusFailed'),
    });
  }

  closeComplete(): void {
    this.taskPendingComplete.set(null);
  }

  onActionCompleted(task: Task): void {
    this.taskPendingComplete.set(null);
    this.applyActionUpdate(task);
  }

  private applyActionUpdate(updated: Task): void {
    this.actionTasks.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
    if (this.viewingAction()?.id === updated.id) {
      this.viewingAction.set(updated);
    }
    this.updated.emit();
  }

  close(): void {
    this.closed.emit();
  }
}
