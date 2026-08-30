import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
  CommunicationType,
} from '../../../core/models/communication.model';
import {
  MeetingActionDraft,
  MessageDepartment,
  Task,
  TaskActionType,
  TaskMeetingTiming,
} from '../../../core/models/task.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  communicationStatusLabel,
  communicationTypeIcon,
  communicationTypeLabel,
  messageDepartmentIcon,
  messageDepartmentLabel,
} from '../../../core/utils/communication-presentation.util';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../../core/constants/colors.constants';
import { minutesHaveContent } from '../../../core/utils/minutes-content.util';
import { formatNarrativeToHtml } from '../../../core/utils/narrative-rich-text.util';
import { CommunicationsService } from '../../../core/services/communications.service';
import { TasksService } from '../../../core/services/tasks.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Modal, ModalFooter, ModalSize, ModalSubtitleMetaItem } from '../../../shared/components/modal/modal';
import { RichTextEditor } from '../../../shared/components/rich-text-editor/rich-text-editor';
import { MeetingMinutesPanel } from '../meeting-minutes-panel/meeting-minutes-panel';

@Component({
  selector: 'app-communication-detail-modal',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    TranslateModule,
    Modal,
    ModalFooter,
    MeetingMinutesPanel,
    RichTextEditor,
  ],
  templateUrl: './communication-detail-modal.html',
  styleUrl: './communication-detail-modal.scss',
})
export class CommunicationDetailModal implements OnChanges, OnInit {
  private readonly communicationsService = inject(CommunicationsService);
  private readonly tasksService = inject(TasksService);
  private readonly sanitizer = inject(DomSanitizer);
  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  @Input({ required: true }) communication!: Communication;
  /** Admin edit/delete buttons (Communications page). Hidden during wrap-up. */
  @Input() showAdminActions = false;
  /** Status dropdown when the viewer may update it immediately (not wrap-up). */
  @Input() canUpdateStatus = false;
  @Input() statuses: CommunicationStatus[] = ['SCHEDULED', 'COMPLETED', 'CANCELLED'];
  /** When set, footer shows a link into the calendar for this event. */
  @Input() showCalendarLink = false;
  /**
   * Simplified layout used by the Dashboard's Upcoming popup: labels minutes as
   * the agenda.
   */
  @Input() simplifiedMeeting = false;
  /**
   * Coordinator wrap-up: draft status + minutes + next actions, saved together
   * via the follow-up task. Never patches status until Save.
   */
  @Input() wrapUp = false;
  @Input() followUpTaskId: string | null = null;
  /** Sequential copy-from-this-meeting. Parent must close this modal first. */
  @Input() canCopyMeeting = false;

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly edit = new EventEmitter<Communication>();
  @Output() readonly deleteRequested = new EventEmitter<Communication>();
  @Output() readonly statusChange = new EventEmitter<CommunicationStatus>();
  @Output() readonly copyMeetingRequested = new EventEmitter<Communication>();
  @Output() readonly wrapUpSaved = new EventEmitter<Task>();

  @ViewChild(MeetingMinutesPanel) minutesPanel?: MeetingMinutesPanel;

  downloadError: string | null = null;
  downloadErrorParams: Record<string, string> = {};
  meetingStatusDraft: CommunicationStatus = 'SCHEDULED';
  actionChannel: 'CALL' | 'MESSAGE' = 'CALL';
  actionAssigneeId = '';
  actionMessage = '';
  actionDueDate = '';
  actionComposerError: string | null = null;

  ceoTaskChannel: 'CALL' | 'MESSAGE' = 'CALL';
  ceoTaskTiming: TaskMeetingTiming = 'BEFORE';
  ceoTaskMessage = '';
  ceoTaskDueDate = '';
  ceoTaskError: string | null = null;

  readonly savingWrapUp = signal(false);
  readonly wrapUpError = signal<string | null>(null);
  readonly showDiscardHint = signal(false);
  readonly showActionComposer = signal(false);
  readonly draftedActions = signal<MeetingActionDraft[]>([]);
  readonly actionTasks = signal<Task[]>([]);
  readonly showCeoTaskComposer = signal(false);
  readonly creatingCeoTask = signal(false);
  readonly ceoTasks = signal<Task[]>([]);
  /** Writer tasks from the latest GET — the create response can omit them. */
  private readonly writerTasks = signal<Communication['tasks'] | null>(null);

  ngOnInit(): void {
    this.refreshWriterTasks();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['communication'] && !changes['communication'].firstChange) {
      this.writerTasks.set(null);
      this.refreshWriterTasks();
    }
    if (changes['communication'] || changes['wrapUp'] || changes['followUpTaskId']) {
      this.meetingStatusDraft = this.communication.status;
      this.draftedActions.set([]);
      this.showActionComposer.set(false);
      this.showDiscardHint.set(false);
      this.wrapUpError.set(null);
      this.resetActionComposer();
      if (this.wrapUp && this.communication.type === 'MEETING') {
        this.loadActionTasks();
      } else {
        this.actionTasks.set([]);
      }
      if (this.communication.type === 'MEETING') {
        if (this.showsCeoTasks()) {
          this.loadMeetingAssignmentTasks();
        } else {
          this.ceoTasks.set([]);
          this.showCeoTaskComposer.set(false);
          this.resetCeoTaskComposer();
        }
      } else {
        this.ceoTasks.set([]);
        this.showCeoTaskComposer.set(false);
        this.resetCeoTaskComposer();
      }
    }
  }

  showsCeoTasks(): boolean {
    return (
      this.communication.type === 'MEETING' &&
      !this.isWrapUp() &&
      !this.simplifiedMeeting &&
      (this.auth.isAdmin() || this.auth.isCeoOffice())
    );
  }

  isWrapUp(): boolean {
    return this.wrapUp && this.communication.type === 'MEETING' && !!this.followUpTaskId;
  }

  modalSize(): ModalSize {
    return this.isWrapUp() ? 'lg' : 'md';
  }

  eventTitle(): string {
    return (
      this.communication.subject?.trim() ||
      this.communication.businessEntity?.name ||
      this.communication.organization ||
      this.typeLabel(this.communication.type)
    );
  }

  customerName(): string {
    return this.communication.businessEntity?.name?.trim() || this.communication.organization?.trim() || '';
  }

  headerMeta(): ModalSubtitleMetaItem[] | null {
    const name = this.customerName();
    if (!name) return null;
    const entityId = this.communication.businessEntity?.id;
    return [
      {
        icon: 'pi-building',
        text: name,
        titleKey: 'communications.form.businessEntity',
        ...(entityId ? { routerLink: ['/business-entities', entityId] } : {}),
      },
    ];
  }

  detailSubtitle(): string | null {
    const parts = [this.communication.contactPerson, this.communication.position].filter(Boolean);
    return parts.length > 0 ? parts.join(' — ') : null;
  }

  calendarQueryParams(): { date: string; highlight: string } {
    return { date: this.communication.scheduledAt, highlight: this.communication.id };
  }

  typeIcon(type: CommunicationType): string {
    return communicationTypeIcon(type);
  }

  typeLabel(type: CommunicationType): string {
    return communicationTypeLabel(type);
  }

  statusLabel(status: CommunicationStatus): string {
    return communicationStatusLabel(status);
  }

  endTimeLabel(scheduledAt: string, durationMinutes: number): string {
    const end = new Date(scheduledAt);
    end.setMinutes(end.getMinutes() + durationMinutes);
    return end.toLocaleTimeString(this.locale.dateLocale(), { hour: 'numeric', minute: '2-digit' });
  }

  durationTranslation(durationMinutes: number | null | undefined): { key: string; params?: { count: number } } {
    if (durationMinutes == null || durationMinutes <= 0) {
      return { key: 'presentation.relative.notSet' };
    }
    if (durationMinutes === 1) {
      return { key: 'presentation.relative.oneMinute' };
    }
    return { key: 'presentation.relative.minutes', params: { count: durationMinutes } };
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  memberAvatar(userId: string): BrandSwatch {
    return MEMBER_AVATAR_COLORS[this.hashCode(userId) % MEMBER_AVATAR_COLORS.length];
  }

  fileSizeTranslation(bytes: number): { key: string; count: string } {
    if (bytes < 1024) return { key: 'presentation.fileSize.bytes', count: String(bytes) };
    if (bytes < 1024 * 1024) {
      return { key: 'presentation.fileSize.kb', count: (bytes / 1024).toFixed(1) };
    }
    return { key: 'presentation.fileSize.mb', count: (bytes / (1024 * 1024)).toFixed(1) };
  }

  notesHtml(): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(formatNarrativeToHtml(this.communication.notes ?? ''));
  }

  coordinator() {
    return this.communication.coordinator ?? null;
  }

  afterMessageWriter(): MessageDepartment | null {
    return this.writerDepartment(this.writerTaskList(), 'AFTER');
  }

  beforeMessageWriter(): MessageDepartment | null {
    return this.writerDepartment(this.writerTaskList(), 'BEFORE');
  }

  /** Single department writer assigned when scheduling a call or message (no before/after timing). */
  messageWriter(): MessageDepartment | null {
    return (
      this.writerTaskList().find(
        (t) => t.actionType === 'MESSAGE' && !!t.department && !t.meetingTiming,
      )?.department ?? null
    );
  }

  departmentLabel(department: MessageDepartment): string {
    return messageDepartmentLabel(department);
  }

  departmentIcon(department: MessageDepartment): string {
    return messageDepartmentIcon(department);
  }

  elmAttendeeOptions() {
    return this.communication.participants ?? [];
  }

  downloadAttachment(attachment: CommunicationAttachment): void {
    this.downloadError = null;
    this.downloadErrorParams = {};
    this.communicationsService.downloadAttachment(this.communication.id, attachment.id).subscribe({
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
        this.downloadError = 'errors.communications.openAttachmentFailed';
        this.downloadErrorParams = { fileName: attachment.fileName };
      },
    });
  }

  onStatusChange(status: CommunicationStatus): void {
    if (this.isWrapUp()) {
      this.meetingStatusDraft = status;
      this.showDiscardHint.set(false);
      return;
    }
    this.statusChange.emit(status);
  }

  openActionComposer(): void {
    this.resetActionComposer();
    this.showActionComposer.set(true);
  }

  cancelActionComposer(): void {
    this.showActionComposer.set(false);
    this.resetActionComposer();
  }

  addDraftedAction(): void {
    const assignee = this.elmAttendeeOptions().find((p) => p.id === this.actionAssigneeId);
    if (!assignee) {
      this.actionComposerError = 'tasks.form.elmAttendeeRequired';
      return;
    }
    if (this.actionChannel === 'MESSAGE' && !this.actionMessage.trim()) {
      this.actionComposerError = 'tasks.form.messageRequired';
      return;
    }
    const title = this.buildMeetingActionTitle(this.actionChannel, assignee.name);
    const dueDate = this.actionDueDate ? new Date(`${this.actionDueDate}T00:00:00`).toISOString() : null;
    this.draftedActions.update((list) => [
      {
        clientId: crypto.randomUUID?.() ?? `draft-${Date.now()}`,
        title,
        actionType: this.actionChannel,
        description: this.actionChannel === 'MESSAGE' ? this.actionMessage.trim() : this.actionMessage.trim() || null,
        dueDate,
        assigneeId: assignee.id,
        assignee: { id: assignee.id, name: assignee.name, email: assignee.email ?? '' },
      },
      ...list,
    ]);
    this.showActionComposer.set(false);
    this.resetActionComposer();
    this.showDiscardHint.set(false);
  }

  removeDraftedAction(clientId: string): void {
    this.draftedActions.update((list) => list.filter((a) => a.clientId !== clientId));
  }

  requestCopyMeeting(): void {
    this.copyMeetingRequested.emit(this.communication);
  }

  requestEdit(): void {
    this.edit.emit({ ...this.communication, tasks: this.writerTaskList() });
  }

  isDirty(): boolean {
    if (!this.isWrapUp()) return false;
    if (this.meetingStatusDraft !== this.communication.status) return true;
    if (this.draftedActions().length > 0) return true;
    if (this.showActionComposer()) return true;
    const minute = this.minutesPanel?.minute();
    const summary = this.minutesPanel?.summaryDraft ?? '';
    const decisions = this.minutesPanel?.decisionsDraft ?? '';
    if (summary !== (minute?.summary ?? '')) return true;
    if (decisions !== (minute?.decisions ?? '')) return true;
    return false;
  }

  saveWrapUp(): void {
    if (!this.isWrapUp() || !this.followUpTaskId) return;
    const summary = this.minutesPanel?.summaryDraft ?? '';
    const decisions = this.minutesPanel?.decisionsDraft ?? '';
    if (this.meetingStatusDraft === 'COMPLETED' && !minutesHaveContent(summary)) {
      this.wrapUpError.set('errors.tasks.minutesRequired');
      return;
    }

    this.savingWrapUp.set(true);
    this.wrapUpError.set(null);
    this.tasksService
      .completeMeetingFollowUp(this.followUpTaskId, {
        status: this.meetingStatusDraft,
        minutes: { summary, decisions: decisions.trim() || null },
        actions: this.draftedActions().map((a) => ({
          title: a.title,
          actionType: a.actionType,
          description: a.description ?? null,
          dueDate: a.dueDate ?? null,
          assigneeId: a.assigneeId,
        })),
      })
      .subscribe({
        next: (updated) => {
          this.savingWrapUp.set(false);
          this.draftedActions.set([]);
          this.showDiscardHint.set(false);
          this.wrapUpSaved.emit(updated);
          this.closed.emit();
        },
        error: (err: HttpErrorResponse) => {
          this.wrapUpError.set(
            typeof err.error?.message === 'string' ? err.error.message : 'errors.tasks.followUpSaveFailed',
          );
          this.savingWrapUp.set(false);
        },
      });
  }

  close(): void {
    if (this.isWrapUp() && this.isDirty() && !this.showDiscardHint()) {
      this.showDiscardHint.set(true);
      return;
    }
    this.closed.emit();
  }

  keepEditing(): void {
    this.showDiscardHint.set(false);
  }

  openCeoTaskComposer(): void {
    this.resetCeoTaskComposer();
    this.showCeoTaskComposer.set(true);
  }

  cancelCeoTaskComposer(): void {
    this.showCeoTaskComposer.set(false);
    this.resetCeoTaskComposer();
  }

  addCeoTask(): void {
    if (this.ceoTaskChannel === 'MESSAGE' && !this.ceoTaskMessage.trim()) {
      this.ceoTaskError = 'tasks.form.messageRequired';
      return;
    }

    this.creatingCeoTask.set(true);
    this.ceoTaskError = null;
    const dueDate = this.ceoTaskDueDate ? new Date(`${this.ceoTaskDueDate}T00:00:00`).toISOString() : null;
    this.tasksService
      .create({
        type: 'MEETING_ACTION',
        actionType: this.ceoTaskChannel,
        meetingTiming: this.ceoTaskTiming,
        title: this.buildCeoTaskTitle(this.ceoTaskChannel, this.ceoTaskTiming),
        description:
          this.ceoTaskChannel === 'MESSAGE' ? this.ceoTaskMessage.trim() : this.ceoTaskMessage.trim() || null,
        dueDate,
        businessEntityId: this.communication.businessEntityId ?? null,
        communicationId: this.communication.id,
      })
      .subscribe({
        next: (created) => {
          this.ceoTasks.update((list) => [created, ...list]);
          this.creatingCeoTask.set(false);
          this.showCeoTaskComposer.set(false);
          this.resetCeoTaskComposer();
        },
        error: (err: HttpErrorResponse) => {
          this.creatingCeoTask.set(false);
          this.ceoTaskError =
            err.error?.message === 'No CEO user exists to assign this task.'
              ? 'communications.detail.noCeoUser'
              : 'errors.tasks.actionCreateFailed';
        },
      });
  }

  private writerTaskList(): NonNullable<Communication['tasks']> {
    return this.writerTasks() ?? this.communication.tasks ?? [];
  }

  private refreshWriterTasks(): void {
    this.communicationsService.getById(this.communication.id).subscribe({
      next: (fresh) => {
        if (fresh.tasks) this.writerTasks.set(fresh.tasks);
      },
      error: () => undefined,
    });
  }

  private loadActionTasks(): void {
    this.tasksService.list({ communicationId: this.communication.id, type: 'MEETING_ACTION' }).subscribe({
      next: (tasks) => this.actionTasks.set(tasks.filter((t) => !t.meetingTiming)),
      error: () => this.actionTasks.set([]),
    });
  }

  private loadMeetingAssignmentTasks(): void {
    this.tasksService.list({ communicationId: this.communication.id, type: 'MEETING_ACTION' }).subscribe({
      next: (tasks) => {
        this.ceoTasks.set(tasks.filter((t) => !!t.meetingTiming && !this.isDepartmentWriterTask(t)));
      },
      error: () => {
        this.ceoTasks.set([]);
        this.showCeoTaskComposer.set(false);
        this.resetCeoTaskComposer();
      },
    });
  }

  private writerDepartment(
    tasks: Array<{
      actionType?: string | null;
      department?: MessageDepartment | null;
      meetingTiming?: TaskMeetingTiming | null;
    }>,
    timing: TaskMeetingTiming,
  ): MessageDepartment | null {
    return tasks.find((t) => this.isDepartmentWriterTask(t) && t.meetingTiming === timing)?.department ?? null;
  }

  private isDepartmentWriterTask(task: {
    actionType?: string | null;
    department?: MessageDepartment | null;
    meetingTiming?: TaskMeetingTiming | null;
  }): boolean {
    return task.actionType === 'MESSAGE' && !!task.department && !!task.meetingTiming;
  }

  private resetActionComposer(): void {
    this.actionChannel = 'CALL';
    this.actionAssigneeId = this.elmAttendeeOptions()[0]?.id ?? '';
    this.actionMessage = '';
    this.actionDueDate = '';
    this.actionComposerError = null;
  }

  private resetCeoTaskComposer(): void {
    this.ceoTaskChannel = 'CALL';
    this.ceoTaskTiming = 'BEFORE';
    this.ceoTaskMessage = '';
    this.ceoTaskDueDate = '';
    this.ceoTaskError = null;
  }

  private buildMeetingActionTitle(actionType: TaskActionType, attendeeName: string): string {
    if (actionType === 'MESSAGE') return `Message – ${attendeeName}`;
    if (actionType === 'CALL') return `Call – ${attendeeName}`;
    return `${actionType} – ${attendeeName}`;
  }

  private buildCeoTaskTitle(actionType: TaskActionType, timing: TaskMeetingTiming): string {
    const when = timing === 'BEFORE' ? 'before meeting' : 'after meeting';
    if (actionType === 'MESSAGE') return `Message – CEO (${when})`;
    if (actionType === 'CALL') return `Call – CEO (${when})`;
    return `${actionType} – CEO (${when})`;
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }
}
