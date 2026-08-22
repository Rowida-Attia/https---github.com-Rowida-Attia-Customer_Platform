import { OverlayModule } from '@angular/cdk/overlay';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Communication, CommunicationType } from '../../../core/models/communication.model';
import {
  communicationTypeIcon,
  communicationTypeLabel,
  messageDepartmentIcon,
  messageDepartmentLabel,
} from '../../../core/utils/communication-presentation.util';
import {
  MessageDepartment,
  Task,
  TaskActionType,
  TaskAttachment,
  TaskMeetingTiming,
  TaskStatus,
  TaskType,
} from '../../../core/models/task.model';
import { AuthService } from '../../../core/services/auth.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { TasksService } from '../../../core/services/tasks.service';
import {
  Modal,
  ModalFooter,
} from '../../../shared/components/modal/modal';
import { DepartmentPicker } from '../../../shared/components/department-picker/department-picker';
import { MeetingMinutesPanel } from '../../communications/meeting-minutes-panel/meeting-minutes-panel';

@Component({
  selector: 'app-task-detail-modal',
  imports: [OverlayModule, FormsModule, TranslateModule, Modal, ModalFooter, MeetingMinutesPanel, DepartmentPicker],
  templateUrl: './task-detail-modal.html',
  styleUrl: './task-detail-modal.scss',
})
export class TaskDetailModal implements OnChanges, OnDestroy {
  @Input({ required: true }) task!: Task;
  @Input() allowDelete = false;
  @Output() closed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<Task>();
  @Output() delete = new EventEmitter<Task>();
  @Output() statusChange = new EventEmitter<TaskStatus>();
  @Output() meetingRequested = new EventEmitter<string>();
  @Output() saved = new EventEmitter<Task>();

  readonly auth = inject(AuthService);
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
  readonly editingMessage = signal(false);
  readonly savingMessage = signal(false);
  readonly messageError = signal<string | null>(null);
  readonly editingWriter = signal(false);
  readonly savingWriter = signal(false);
  readonly writerError = signal<string | null>(null);
  readonly statusMenuOpen = signal(false);
  messageDraft = '';
  writerDraft: MessageDepartment | null = null;

  actionCompleteError: string | null = null;
  actionResolution = '';
  actionProofFiles: File[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['task']) return;
    const previous = changes['task'].previousValue as Task | undefined;
    if (previous?.id === this.task.id && this.isMeetingWorkspace()) {
      if (this.selectedAction()?.id === this.task.id) {
        this.selectedAction.set(this.task);
      }
      return;
    }
    this.resetFollowUpState();
    if (this.isMeetingWorkspace()) this.loadFollowUpWorkspace();
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onStatusMenuKeydown, true);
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
    return this.displayedTask().status;
  }

  displayedTask(): Task {
    return this.selectedAction() ?? this.task;
  }

  communicationKind(): CommunicationType | null {
    const type = this.meeting()?.type ?? this.task.communication?.type;
    if (type === 'MEETING' || type === 'CALL' || type === 'MESSAGE') return type;
    return null;
  }

  communicationKindKey(type: CommunicationType): string {
    return communicationTypeLabel(type);
  }

  communicationKindIcon(type: CommunicationType): string {
    return communicationTypeIcon(type);
  }

  meetingTiming(): TaskMeetingTiming | null {
    return this.displayedTask().meetingTiming ?? null;
  }

  meetingTimingKey(timing: TaskMeetingTiming): string {
    return timing === 'BEFORE'
      ? 'communications.messages.beforeMeeting'
      : 'communications.messages.afterMeeting';
  }

  isScheduledMessageTask(): boolean {
    const task = this.displayedTask();
    return task.type === 'MEETING_ACTION' && task.actionType === 'MESSAGE' && this.hasLinkedMeeting();
  }

  isMessageWriterTask(): boolean {
    const task = this.displayedTask();
    if (task.type !== 'MEETING_ACTION' || !this.hasLinkedMeeting()) return false;
    return task.actionType === 'MESSAGE' || task.actionType === 'CALL' || task.actionType === 'MEETING';
  }

  writerDepartment(): MessageDepartment | null {
    return this.displayedTask().department ?? null;
  }

  departmentLabel(department: MessageDepartment): string {
    return messageDepartmentLabel(department);
  }

  departmentIcon(department: MessageDepartment): string {
    return messageDepartmentIcon(department);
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

  toggleStatusMenu(): void {
    if (this.statusMenuOpen()) {
      this.closeStatusMenu();
      return;
    }
    this.statusMenuOpen.set(true);
    document.addEventListener('keydown', this.onStatusMenuKeydown, true);
  }

  closeStatusMenu(): void {
    if (!this.statusMenuOpen()) return;
    this.statusMenuOpen.set(false);
    document.removeEventListener('keydown', this.onStatusMenuKeydown, true);
  }

  pickStatus(status: TaskStatus): void {
    this.closeStatusMenu();
    if (status === this.headerStatus()) return;
    this.onStatusChange(status);
  }

  private readonly onStatusMenuKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.statusMenuOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeStatusMenu();
  };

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

  isOverdue(task: Task = this.displayedTask()): boolean {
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
    return this.canUpdateTaskStatus(this.displayedTask());
  }

  canUpdateTaskStatus(task: Task): boolean {
    return (
      this.auth.isAdmin() ||
      this.auth.isCeoOffice() ||
      task.assigneeId === this.auth.currentUser()?.id
    );
  }

  startEditMessage(): void {
    this.messageDraft = this.displayedTask().description ?? '';
    this.messageError.set(null);
    this.editingMessage.set(true);
  }

  cancelEditMessage(): void {
    this.editingMessage.set(false);
    this.savingMessage.set(false);
    this.messageError.set(null);
    this.messageDraft = '';
  }

  saveMessage(): void {
    const action = this.displayedTask();
    this.savingMessage.set(true);
    this.messageError.set(null);
    this.tasksService.update(action.id, { description: this.messageDraft.trim() || null }).subscribe({
      next: (updated) => {
        this.savingMessage.set(false);
        this.editingMessage.set(false);
        this.replaceAction(updated);
        this.saved.emit(updated);
      },
      error: () => {
        this.messageError.set('errors.tasks.saveFailed');
        this.savingMessage.set(false);
      },
    });
  }

  startEditWriter(): void {
    this.writerDraft = this.writerDepartment();
    this.writerError.set(null);
    this.editingWriter.set(true);
  }

  cancelEditWriter(): void {
    this.editingWriter.set(false);
    this.savingWriter.set(false);
    this.writerError.set(null);
    this.writerDraft = null;
  }

  saveWriter(): void {
    const action = this.displayedTask();
    const department = this.writerDraft;
    if (!department) {
      this.writerError.set('tasks.adHoc.messageWriterRequired');
      return;
    }
    if (department === action.department) {
      this.cancelEditWriter();
      return;
    }
    this.savingWriter.set(true);
    this.writerError.set(null);
    this.tasksService.update(action.id, { department }).subscribe({
      next: (updated) => {
        this.savingWriter.set(false);
        this.editingWriter.set(false);
        this.replaceAction(updated);
        this.saved.emit(updated);
      },
      error: () => {
        this.writerError.set('errors.tasks.saveFailed');
        this.savingWriter.set(false);
      },
    });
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
    this.closeStatusMenu();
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
    this.cancelEditMessage();
    this.cancelEditWriter();
    this.closeStatusMenu();
  }
}
