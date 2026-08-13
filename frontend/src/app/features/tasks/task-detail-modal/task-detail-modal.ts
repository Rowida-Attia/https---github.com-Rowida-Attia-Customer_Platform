import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  Task,
  TaskActionType,
  TaskAttachment,
  TaskStatus,
  TaskType,
} from '../../../core/models/task.model';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
} from '../../../core/models/communication.model';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { TasksService } from '../../../core/services/tasks.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../../core/utils/brand-colors.util';
import {
  Modal,
  ModalFooter,
  ModalSubtitleMetaItem,
} from '../../../shared/components/modal/modal';
import { MeetingMinutesPanel } from '../../communications/meeting-minutes-panel/meeting-minutes-panel';
import { TaskFormModal } from '../task-form-modal/task-form-modal';
import { TaskCompleteModal } from '../task-complete-modal/task-complete-modal';

@Component({
  selector: 'app-task-detail-modal',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    TranslateModule,
    Modal,
    ModalFooter,
    MeetingMinutesPanel,
    TaskFormModal,
    TaskCompleteModal,
    forwardRef(() => TaskDetailModal),
  ],
  templateUrl: './task-detail-modal.html',
  styleUrl: './task-detail-modal.scss',
})
export class TaskDetailModal implements OnInit {
  @Input({ required: true }) task!: Task;
  /**
   * When false, hide the meeting-follow-up workspace (used when this modal is
   * opened as a nested action detail from another follow-up view).
   */
  @Input() showMeetingWorkspace = true;
  @Output() closed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<Task>();
  @Output() statusChange = new EventEmitter<TaskStatus>();
  @Output() meetingRequested = new EventEmitter<string>();
  @Output() copyMeetingRequested = new EventEmitter<Communication>();
  @Output() followUpChanged = new EventEmitter<void>();

  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);
  private readonly tasksService = inject(TasksService);
  private readonly communicationsService = inject(CommunicationsService);

  readonly statuses: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];
  readonly meetingStatuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];

  readonly meeting = signal<Communication | null>(null);
  readonly meetingLoading = signal(false);
  readonly meetingAttachments = signal<CommunicationAttachment[]>([]);
  readonly actionTasks = signal<Task[]>([]);
  readonly showActionForm = signal(false);
  readonly viewingAction = signal<Task | null>(null);
  readonly taskPendingComplete = signal<Task | null>(null);
  readonly savingMeeting = signal(false);
  readonly uploading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  downloadError: string | null = null;
  meetingStatusDraft: CommunicationStatus = 'SCHEDULED';

  ngOnInit(): void {
    if (this.hasLinkedMeeting()) {
      this.loadMeeting();
    }
  }

  hasLinkedMeeting(): boolean {
    return !!(this.task.communicationId || this.task.communication?.id);
  }

  canShowMeetingWorkspace(): boolean {
    if (!this.showMeetingWorkspace) return false;
    if (!this.hasLinkedMeeting()) return false;
    if (this.task.type === 'UPDATE_MEETING_DETAILS') return true;
    return this.auth.isAdmin() || this.auth.isCeo();
  }

  roleLabel(role: string): string {
    if (role === 'ADMIN') return 'presentation.role.admin';
    if (role === 'CEO') return 'presentation.role.ceo';
    return 'presentation.role.member';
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
    if (this.task.businessEntity?.name) return this.task.title;
    return null;
  }

  subtitleMeta(): ModalSubtitleMetaItem[] | null {
    const items: ModalSubtitleMetaItem[] = [];
    if (this.task.assignee?.email) {
      items.push({
        icon: 'pi-envelope',
        text: this.task.assignee.email,
        href: `mailto:${this.task.assignee.email}`,
      });
    }
    if (this.task.createdBy?.name) {
      items.push({
        icon: 'pi-user',
        text: this.task.createdBy.name,
        titleKey: 'tasks.detail.createdBy',
      });
    }
    return items.length > 0 ? items : null;
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  memberAvatar(userId: string): BrandSwatch {
    let hash = 0;
    for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
    return MEMBER_AVATAR_COLORS[Math.abs(hash) % MEMBER_AVATAR_COLORS.length];
  }

  isOverdue(): boolean {
    const task = this.task;
    if (!task.dueDate || task.status === 'DONE' || task.status === 'CANCELLED') return false;
    return new Date(task.dueDate).getTime() < Date.now();
  }

  canEdit(): boolean {
    return this.auth.isAdmin();
  }

  canUpdateStatus(): boolean {
    return (
      this.auth.isAdmin() ||
      this.auth.isCeo() ||
      this.task.assigneeId === this.auth.currentUser()?.id
    );
  }

  onStatusChange(status: TaskStatus): void {
    this.statusChange.emit(status);
  }

  meetingLabel(): string {
    const c = this.meeting() ?? this.task.communication;
    if (!c) return '';
    return (
      ('businessEntity' in c && c.businessEntity?.name) ||
      c.organization ||
      this.task.businessEntity?.name ||
      ''
    );
  }

  meetingScheduledAt(): string | null {
    return this.task.communication?.scheduledAt ?? this.meeting()?.scheduledAt ?? null;
  }

  openMeeting(): void {
    const id = this.task.communicationId ?? this.task.communication?.id;
    if (id) this.meetingRequested.emit(id);
  }

  private loadMeeting(): void {
    const id = this.task.communicationId ?? this.task.communication?.id;
    if (!id) return;
    this.meetingLoading.set(true);
    this.errorMessage.set(null);
    this.communicationsService.getById(id).subscribe({
      next: (communication) => {
        this.meeting.set(communication);
        this.meetingStatusDraft = communication.status;
        this.meetingAttachments.set(communication.attachments ?? []);
        this.meetingLoading.set(false);
        if (this.canShowMeetingWorkspace()) {
          this.loadActionTasks(id);
        }
        this.communicationsService.listAttachments(id).subscribe({
          next: (files) => this.meetingAttachments.set(files),
        });
      },
      error: () => {
        this.errorMessage.set('errors.tasks.meetingLoadFailed');
        this.meetingLoading.set(false);
      },
    });
  }

  private loadActionTasks(communicationId: string): void {
    this.tasksService.list({ communicationId, type: 'MEETING_ACTION' }).subscribe({
      next: (tasks) => this.actionTasks.set(tasks),
    });
  }

  updateMeetingStatus(): void {
    const c = this.meeting();
    if (!c) return;
    this.savingMeeting.set(true);
    this.errorMessage.set(null);
    this.communicationsService.updateStatus(c.id, this.meetingStatusDraft).subscribe({
      next: (updated) => {
        this.meeting.set(updated);
        this.savingMeeting.set(false);
        this.followUpChanged.emit();
      },
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(
          typeof err.error?.message === 'string' ? err.error.message : 'errors.ceoOffice.statusFailed',
        );
        this.savingMeeting.set(false);
      },
    });
  }

  onFilesSelected(event: Event): void {
    const c = this.meeting();
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (!c || files.length === 0) return;

    this.uploading.set(true);
    this.errorMessage.set(null);
    this.communicationsService.uploadAttachments(c.id, files).subscribe({
      next: (created) => {
        this.meetingAttachments.update((list) => [...list, ...created]);
        this.uploading.set(false);
        this.followUpChanged.emit();
      },
      error: () => {
        this.errorMessage.set('errors.ceoOffice.attachFailed');
        this.uploading.set(false);
      },
    });
  }

  downloadMeetingAttachment(attachment: CommunicationAttachment): void {
    const c = this.meeting();
    if (!c) return;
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

  removeMeetingAttachment(attachment: CommunicationAttachment): void {
    const c = this.meeting();
    if (!c) return;
    this.communicationsService.deleteAttachment(c.id, attachment.id).subscribe({
      next: () => {
        this.meetingAttachments.update((list) => list.filter((a) => a.id !== attachment.id));
        this.followUpChanged.emit();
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
    this.followUpChanged.emit();
  }

  openAction(task: Task): void {
    this.viewingAction.set(task);
  }

  closeAction(): void {
    this.viewingAction.set(null);
  }

  onNestedActionStatusChange(status: TaskStatus): void {
    const action = this.viewingAction();
    if (!action) return;
    if (status === 'DONE' && action.type === 'MEETING_ACTION') {
      this.taskPendingComplete.set(action);
      return;
    }
    this.tasksService.updateStatus(action.id, status).subscribe({
      next: (updated) => this.applyNestedActionUpdate(updated),
      error: () => this.errorMessage.set('errors.tasks.statusFailed'),
    });
  }

  closeNestedComplete(): void {
    this.taskPendingComplete.set(null);
  }

  onNestedActionCompleted(task: Task): void {
    this.taskPendingComplete.set(null);
    this.applyNestedActionUpdate(task);
  }

  private applyNestedActionUpdate(updated: Task): void {
    this.actionTasks.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
    if (this.viewingAction()?.id === updated.id) {
      this.viewingAction.set(updated);
    }
    this.followUpChanged.emit();
  }

  requestCopyMeeting(): void {
    const c = this.meeting();
    if (c) this.copyMeetingRequested.emit(c);
  }

  downloadAttachment(attachment: TaskAttachment): void {
    this.downloadError = null;
    this.tasksService.downloadAttachment(this.task.id, attachment.id).subscribe({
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
}
