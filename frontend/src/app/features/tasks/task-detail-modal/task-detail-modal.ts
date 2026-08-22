import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Communication } from '../../../core/models/communication.model';
import {
  Task,
  TaskActionType,
  TaskAttachment,
  TaskStatus,
  TaskType,
} from '../../../core/models/task.model';
import { AuthService } from '../../../core/services/auth.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { LocaleService } from '../../../core/services/locale.service';
import { TasksService } from '../../../core/services/tasks.service';
import {
  Modal,
  ModalFooter,
} from '../../../shared/components/modal/modal';
import { MeetingMinutesPanel } from '../../communications/meeting-minutes-panel/meeting-minutes-panel';

@Component({
  selector: 'app-task-detail-modal',
  imports: [DatePipe, FormsModule, TranslateModule, Modal, ModalFooter, MeetingMinutesPanel],
  templateUrl: './task-detail-modal.html',
  styleUrl: './task-detail-modal.scss',
})
export class TaskDetailModal implements OnChanges {
  @Input({ required: true }) task!: Task;
  @Input() allowDelete = false;
  @Output() closed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<Task>();
  @Output() delete = new EventEmitter<Task>();
  @Output() statusChange = new EventEmitter<TaskStatus>();
  @Output() meetingRequested = new EventEmitter<string>();
  @Output() saved = new EventEmitter<Task>();

  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);
  private readonly tasksService = inject(TasksService);
  private readonly communicationsService = inject(CommunicationsService);

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
  downloadError: string | null = null;

  readonly meeting = signal<Communication | null>(null);
  readonly followUpTask = signal<Task | null>(null);
  readonly selectedAction = signal<Task | null>(null);
  readonly loadingMeeting = signal(false);
  readonly meetingError = signal<string | null>(null);
  readonly showActionComplete = signal(false);
  readonly completingAction = signal(false);

  actionCompleteError: string | null = null;
  actionResolution = '';
  actionProofFiles: File[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['task']) return;
    const previous = changes['task'].previousValue as Task | undefined;
    if (previous?.id === this.task.id && this.isMeetingWorkspace()) {
      return;
    }
    this.resetFollowUpState();
    if (this.isMeetingWorkspace()) this.loadFollowUpWorkspace();
  }

  isMeetingFollowUp(): boolean {
    return this.task.type === 'UPDATE_MEETING_DETAILS';
  }

  isLinkedMeetingAction(): boolean {
    return this.task.type === 'MEETING_ACTION' && this.hasLinkedMeeting();
  }

  isMeetingWorkspace(): boolean {
    return this.isMeetingFollowUp() || this.isLinkedMeetingAction();
  }

  headerType(): TaskType {
    return this.isMeetingWorkspace() ? 'UPDATE_MEETING_DETAILS' : this.task.type;
  }

  headerStatus(): TaskStatus {
    return this.workspaceFollowUp()?.status ?? this.task.status;
  }

  headerDueDate(): string | null | undefined {
    return this.workspaceFollowUp()?.dueDate ?? this.task.dueDate;
  }

  workspaceFollowUp(): Task | null {
    if (this.isMeetingFollowUp()) return this.task;
    return this.followUpTask();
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

  statusClass(status: TaskStatus): string {
    return status.toLowerCase().replace(/_/g, '-');
  }

  headerTitle(): string {
    return this.task.businessEntity?.name || this.task.title;
  }

  titleLink(): string[] | null {
    const id = this.task.businessEntity?.id;
    return id ? ['/business-entities', id] : null;
  }

  headerSubtitle(): string | null {
    if (!this.task.businessEntity?.name) return null;
    if (this.isMeetingWorkspace()) return this.workspaceFollowUp()?.title ?? this.task.title;
    return this.task.title;
  }

  meetingLinkLabel(): string {
    const communication = this.meeting() ?? this.task.communication;
    return (
      communication?.businessEntity?.name ||
      communication?.organization ||
      this.task.businessEntity?.name ||
      ''
    );
  }

  isOverdue(task: Task = this.workspaceFollowUp() ?? this.task): boolean {
    if (!task.dueDate || task.status === 'DONE' || task.status === 'CANCELLED') return false;
    return new Date(task.dueDate).getTime() < Date.now();
  }

  canEdit(): boolean {
    return this.auth.isAdmin();
  }

  canDelete(): boolean {
    return this.allowDelete && this.auth.isAdmin();
  }

  canUpdateStatus(): boolean {
    const target = this.workspaceFollowUp() ?? this.task;
    return this.canUpdateTaskStatus(target);
  }

  canUpdateTaskStatus(task: Task): boolean {
    return (
      this.auth.isAdmin() ||
      this.auth.isCeoOffice() ||
      task.assigneeId === this.auth.currentUser()?.id
    );
  }

  backToMeeting(): void {
    this.selectedAction.set(null);
    this.resetActionComplete();
  }

  onActionProofSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;
    this.actionProofFiles = [...this.actionProofFiles, ...files];
  }

  removeActionProof(index: number): void {
    this.actionProofFiles = this.actionProofFiles.filter((_, i) => i !== index);
  }

  submitActionComplete(): void {
    const action = this.selectedAction();
    if (!action) return;
    const resolution = this.actionResolution.trim();
    if (!resolution) {
      this.actionCompleteError = 'tasks.complete.resolutionRequired';
      return;
    }
    const existingCount = action.attachments?.length ?? 0;
    if (existingCount === 0 && this.actionProofFiles.length === 0) {
      this.actionCompleteError = 'tasks.complete.proofRequired';
      return;
    }

    this.completingAction.set(true);
    this.actionCompleteError = null;
    const finish = () => {
      this.tasksService.updateStatus(action.id, 'DONE', resolution).subscribe({
        next: (updated) => {
          this.completingAction.set(false);
          this.replaceAction(updated);
          this.resetActionComplete();
          this.saved.emit(updated);
        },
        error: () => {
          this.actionCompleteError = 'errors.tasks.statusFailed';
          this.completingAction.set(false);
        },
      });
    };

    if (this.actionProofFiles.length > 0) {
      this.tasksService.uploadAttachments(action.id, this.actionProofFiles).subscribe({
        next: () => finish(),
        error: () => {
          this.actionCompleteError = 'tasks.complete.uploadFailed';
          this.completingAction.set(false);
        },
      });
    } else {
      finish();
    }
  }

  hasLinkedMeeting(): boolean {
    return !!(this.task.communicationId ?? this.task.communication?.id);
  }

  onStatusChange(status: TaskStatus): void {
    const followUp = this.workspaceFollowUp();
    if (followUp && followUp.id !== this.task.id) {
      this.tasksService.updateStatus(followUp.id, status).subscribe({
        next: (updated) => {
          this.followUpTask.set(updated);
          this.saved.emit(updated);
        },
        error: () => {
          this.meetingError.set('errors.tasks.statusFailed');
        },
      });
      return;
    }
    this.statusChange.emit(status);
  }

  openMeeting(): void {
    const id = this.task.communicationId ?? this.task.communication?.id;
    if (id) this.meetingRequested.emit(id);
  }

  downloadAttachment(attachment: TaskAttachment, taskId = this.task.id): void {
    this.downloadError = null;
    this.tasksService.downloadAttachment(taskId, attachment.id).subscribe({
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
      error: () => {
        this.downloadError = 'errors.tasks.openAttachmentFailed';
      },
    });
  }

  close(): void {
    this.closed.emit();
  }

  private loadFollowUpWorkspace(): void {
    const id = this.task.communicationId ?? this.task.communication?.id;
    if (!id) return;

    this.loadingMeeting.set(true);
    this.meetingError.set(null);
    this.communicationsService.getById(id).subscribe({
      next: (communication) => {
        this.meeting.set(communication);
        this.loadingMeeting.set(false);
      },
      error: () => {
        this.meetingError.set('errors.tasks.meetingLoadFailed');
        this.loadingMeeting.set(false);
      },
    });

    this.tasksService.list({ communicationId: id, type: 'UPDATE_MEETING_DETAILS' }).subscribe({
      next: (tasks) => {
        const followUp =
          tasks.find((t) => t.type === 'UPDATE_MEETING_DETAILS') ??
          (this.isMeetingFollowUp() ? this.task : null);
        this.followUpTask.set(followUp);
      },
      error: () => this.followUpTask.set(this.isMeetingFollowUp() ? this.task : null),
    });
  }

  private replaceAction(updated: Task): void {
    if (this.selectedAction()?.id === updated.id) this.selectedAction.set(updated);
  }

  private resetActionComplete(): void {
    this.showActionComplete.set(false);
    this.completingAction.set(false);
    this.actionCompleteError = null;
    this.actionResolution = '';
    this.actionProofFiles = [];
  }

  private resetFollowUpState(): void {
    this.meeting.set(null);
    this.followUpTask.set(null);
    this.selectedAction.set(this.isLinkedMeetingAction() ? this.task : null);
    this.loadingMeeting.set(false);
    this.meetingError.set(null);
    this.resetActionComplete();
  }
}
