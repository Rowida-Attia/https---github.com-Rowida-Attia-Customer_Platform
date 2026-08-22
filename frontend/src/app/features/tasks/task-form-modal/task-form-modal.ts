import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin, of, switchMap } from 'rxjs';
import { CeoInboxTask, TasksService } from '../../../core/services/tasks.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import {
  Task,
  TaskActionType,
  TaskType,
  MeetingActionDraft,
  MessageDepartment,
} from '../../../core/models/task.model';
import { TaskKind, taskKind, taskKindLabel } from '../../../core/utils/task-presentation.util';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import { Communication } from '../../../core/models/communication.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { DatePicker } from '../../../shared/components/date-picker/date-picker';
import { UserPicker } from '../../../shared/components/user-picker/user-picker';
import { DepartmentPicker } from '../../../shared/components/department-picker/department-picker';
import { RichTextEditor } from '../../../shared/components/rich-text-editor/rich-text-editor';

@Component({
  selector: 'app-task-form-modal',
  imports: [
    ReactiveFormsModule,
    DatePipe,
    TranslateModule,
    Modal,
    ModalFooter,
    DatePicker,
    UserPicker,
    DepartmentPicker,
    RichTextEditor,
  ],
  templateUrl: './task-form-modal.html',
  styleUrl: './task-form-modal.scss',
})
export class TaskFormModal implements OnInit {
  /** Edit mode when set; only title/description/dueDate/assignee/actionType are editable server-side. */
  @Input() task: Task | null = null;
  /** Preselects the business entity when opened from an entity's Tasks tab. */
  @Input() businessEntityId: string | null = null;
  /** Preselects the communication when opened from a communication's detail modal. */
  @Input() communicationId: string | null = null;
  /** When true, emit a draft instead of POSTing a meeting action. */
  @Input() deferPersist = false;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Task>();
  @Output() drafted = new EventEmitter<MeetingActionDraft>();
  /** Emitted when CEO Office/admin starts Update Meeting Details; parent should open the workspace modal. */
  @Output() meetingFollowUpCreated = new EventEmitter<CeoInboxTask>();

  private readonly fb = inject(FormBuilder);
  private readonly tasksService = inject(TasksService);
  private readonly usersService = inject(UsersService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly communicationsService = inject(CommunicationsService);
  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingOptions = signal(true);
  readonly pendingFiles = signal<File[]>([]);

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly communications = signal<Communication[]>([]);

  readonly typeDraft = signal<TaskType>('MEETING_ACTION');
  /** Tracks meeting select so Elm Attendee dropdown reacts (form values are not signals). */
  readonly selectedCommunicationId = signal<string>(this.communicationId ?? '');
  /** Tracks Call/Message choice for reactive UI (form values are not signals). */
  readonly channelDraft = signal<'CALL' | 'MESSAGE'>('CALL');
  readonly isEdit = computed(() => this.task !== null);
  readonly editKind = computed<TaskKind | null>(() => (this.task ? taskKind(this.task) : null));

  /** Simplified create UI: Meeting → ELM attendee → Call/Message → attachments. */
  readonly isMeetingActionCreate = computed(
    () => !this.isEdit() && this.typeDraft() === 'MEETING_ACTION',
  );

  readonly isNormalEdit = computed(() => this.isEdit() && this.editKind() === 'NORMAL');
  readonly isAfterCommunicationEdit = computed(
    () =>
      this.isEdit() &&
      (this.editKind() === 'AFTER_MEETING' ||
        this.editKind() === 'AFTER_CALL' ||
        this.editKind() === 'AFTER_MESSAGE'),
  );
  readonly isFollowUpEdit = computed(() => this.isEdit() && this.typeDraft() === 'UPDATE_MEETING_DETAILS');
  readonly canChangeChannel = computed(
    () => this.isAfterCommunicationEdit() && this.typeDraft() === 'MEETING_ACTION' && !this.task?.meetingTiming,
  );

  readonly selectedCommunication = computed(() => {
    const id = this.selectedCommunicationId();
    if (!id) return null;
    return this.communications().find((c) => c.id === id) ?? null;
  });

  /** ELM attendees = meeting participants (shown after a meeting is selected). */
  readonly elmAttendeeOptions = computed(() => {
    const comm = this.selectedCommunication();
    if (!comm) return [];
    return comm.participants ?? [];
  });

  /**
   * Data-update assignees: any user.
   * Meeting-action create: ELM attendees of the selected meeting only.
   * Edit / other: CEO Office/admin may assign any user; otherwise participants.
   */
  readonly assigneeOptions = computed(() => {
    if (this.typeDraft() === 'DATA_UPDATE') return this.users();
    if (this.isMeetingActionCreate()) {
      return this.elmAttendeeOptions().map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
      })) as User[];
    }
    if (this.auth.isAdmin() || this.auth.isCeoOffice()) return this.users();
    const comm = this.selectedCommunication();
    return comm ? this.users().filter((u) => comm.participants.some((p) => p.id === u.id)) : [];
  });

  readonly canCreateDataUpdate = computed(() => this.auth.isAdmin());
  readonly canCreateMeetingFollowUp = computed(() => this.auth.isAdmin() || this.auth.isCeoOffice());

  readonly meetingOptions = computed(() => {
    let list = this.communications().filter((c) => c.type === 'MEETING');
    const entityId = this.businessEntityId;
    if (entityId && (this.typeDraft() === 'UPDATE_MEETING_DETAILS' || this.isMeetingActionCreate())) {
      list = list.filter((c) => c.businessEntityId === entityId);
    }
    return list;
  });

  /** When opened from CEO follow-up, lock type + meeting link. */
  readonly lockMeetingAction = computed(() => !!this.communicationId && !this.task);

  readonly form = this.fb.group({
    title: ['', [Validators.required]],
    description: [''],
    dueDate: [''],
    actionType: ['' as TaskActionType | ''],
    businessEntityId: [this.businessEntityId ?? ''],
    communicationId: [this.communicationId ?? '', this.task ? [] : [Validators.required]],
    assigneeId: ['', [Validators.required]],
    department: [null as MessageDepartment | null],
  });

  ngOnInit(): void {
    if (this.task) {
      this.typeDraft.set(this.task.type);
      this.form.patchValue({
        title: this.task.title,
        description: this.task.description ?? '',
        dueDate: this.task.dueDate ? this.task.dueDate.slice(0, 10) : '',
        actionType: this.task.actionType ?? '',
        businessEntityId: this.task.businessEntityId ?? '',
        communicationId: this.task.communicationId ?? '',
        assigneeId: this.task.assigneeId,
        department: this.task.department ?? null,
      });
      this.selectedCommunicationId.set(this.task.communicationId ?? '');
      const channel = this.task.actionType;
      if (channel === 'CALL' || channel === 'MESSAGE') {
        this.channelDraft.set(channel);
      }
      if (this.task.type === 'MEETING_ACTION') {
        this.form.controls.actionType.setValidators([Validators.required]);
      }
      if (this.task.type === 'UPDATE_MEETING_DETAILS') {
        this.form.controls.title.disable({ emitEvent: false });
        this.form.controls.assigneeId.clearValidators();
        this.form.controls.assigneeId.updateValueAndValidity();
      }
    } else if (this.communicationId) {
      // Follow-up from a meeting: keep the meeting-action create flow.
      this.typeDraft.set('MEETING_ACTION');
      this.form.patchValue({
        communicationId: this.communicationId,
        businessEntityId: this.businessEntityId ?? '',
        actionType: 'CALL',
      });
      this.selectedCommunicationId.set(this.communicationId);
      this.applyTypeValidators('MEETING_ACTION');
    } else {
      // New Task is a standalone assignment: name, description, Elm assignee, due date.
      this.typeDraft.set('DATA_UPDATE');
      this.applyTypeValidators('DATA_UPDATE');
    }

    forkJoin({
      users: this.usersService.list(),
      entities: this.entitiesService.list(),
      communications: this.communicationsService.list(),
    }).subscribe({
      next: ({ users, entities, communications }) => {
        this.users.set(users);
        this.entities.set(entities);
        this.communications.set(communications.filter((c) => c.type === 'MEETING' || c.type === 'CALL' || c.type === 'MESSAGE'));
        this.loadingOptions.set(false);
        // Ensure locked meeting is present in options for label/participants.
        if (this.communicationId && !this.communications().some((c) => c.id === this.communicationId)) {
          this.communicationsService.getById(this.communicationId).subscribe({
            next: (c) => this.communications.update((list) => [c, ...list]),
          });
        }
      },
      error: () => {
        this.errorMessage.set('errors.tasks.optionsLoadFailed');
        this.loadingOptions.set(false);
      },
    });
  }

  setType(type: TaskType): void {
    if (this.isEdit()) return;
    if (type === 'DATA_UPDATE' && !this.canCreateDataUpdate()) return;
    if (type === 'UPDATE_MEETING_DETAILS' && !this.canCreateMeetingFollowUp()) return;
    this.typeDraft.set(type);
    this.form.controls.assigneeId.setValue('');
    this.pendingFiles.set([]);
    this.applyTypeValidators(type);
  }

  private syncSelectedCommunicationId(id: string | null | undefined): void {
    this.selectedCommunicationId.set(id ?? '');
  }

  private applyTypeValidators(type: TaskType): void {
    if (type === 'DATA_UPDATE') {
      this.form.controls.communicationId.clearValidators();
      this.form.controls.communicationId.setValue('');
      this.syncSelectedCommunicationId('');
      this.form.controls.actionType.clearValidators();
      this.form.controls.actionType.setValue('');
      this.form.controls.title.setValidators([Validators.required]);
      if (this.form.controls.title.value === 'Update Meeting Details') {
        this.form.controls.title.setValue('');
      }
      this.form.controls.description.setValue('');
      this.form.controls.assigneeId.setValidators([Validators.required]);
    } else if (type === 'UPDATE_MEETING_DETAILS') {
      this.form.controls.communicationId.setValidators([Validators.required]);
      this.form.controls.actionType.clearValidators();
      this.form.controls.actionType.setValue('');
      this.form.controls.title.clearValidators();
      this.form.controls.title.setValue('Update Meeting Details');
      this.form.controls.description.setValue('');
      this.form.controls.assigneeId.clearValidators();
      this.form.controls.assigneeId.setValue('');
      const currentId = this.form.controls.communicationId.value;
      const current = this.communications().find((c) => c.id === currentId);
      if (!current || current.type !== 'MEETING') {
        this.form.controls.communicationId.setValue('');
        this.syncSelectedCommunicationId('');
      } else {
        this.syncSelectedCommunicationId(currentId);
      }
    } else {
      // MEETING_ACTION create: meeting + ELM attendee + Call/Message; title auto-generated.
      this.form.controls.communicationId.setValidators([Validators.required]);
      this.form.controls.actionType.setValidators([Validators.required]);
      const channel = this.form.controls.actionType.value;
      if (channel !== 'CALL' && channel !== 'MESSAGE') {
        this.form.controls.actionType.setValue('CALL');
        this.channelDraft.set('CALL');
      } else if (channel === 'CALL' || channel === 'MESSAGE') {
        this.channelDraft.set(channel);
      }
      this.form.controls.title.clearValidators();
      this.form.controls.title.setValue('');
      this.form.controls.assigneeId.setValidators([Validators.required]);
      if (!this.lockMeetingAction()) {
        const currentId = this.form.controls.communicationId.value;
        const current = this.communications().find((c) => c.id === currentId);
        if (current && current.type !== 'MEETING') {
          this.form.controls.communicationId.setValue('');
          this.syncSelectedCommunicationId('');
          this.form.controls.assigneeId.disable({ emitEvent: false });
        } else {
          this.syncSelectedCommunicationId(currentId);
          if (currentId) {
            this.form.controls.assigneeId.enable({ emitEvent: false });
          } else {
            this.form.controls.assigneeId.disable({ emitEvent: false });
          }
        }
      } else {
        this.syncSelectedCommunicationId(this.communicationId);
        this.form.controls.assigneeId.enable({ emitEvent: false });
      }
    }
    this.form.controls.communicationId.updateValueAndValidity();
    this.form.controls.actionType.updateValueAndValidity();
    this.form.controls.title.updateValueAndValidity();
    this.form.controls.assigneeId.updateValueAndValidity();
  }

  setChannel(channel: 'CALL' | 'MESSAGE'): void {
    this.channelDraft.set(channel);
    this.form.controls.actionType.setValue(channel);
    if (channel === 'CALL') {
      // Message body is only for messaging tasks.
      this.form.controls.description.setValue('');
    }
  }

  onCommunicationChange(): void {
    const id = this.form.controls.communicationId.value || '';
    this.syncSelectedCommunicationId(id);
    this.form.controls.assigneeId.setValue('');
    if (id || this.lockMeetingAction()) {
      this.form.controls.assigneeId.enable({ emitEvent: false });
    } else {
      this.form.controls.assigneeId.disable({ emitEvent: false });
    }
    const comm = this.selectedCommunication();
    if (comm?.businessEntityId) {
      this.form.controls.businessEntityId.setValue(comm.businessEntityId);
    }
  }

  kindLabelKey(): string {
    const kind = this.editKind();
    return kind ? taskKindLabel(kind) : 'tasks.form.editTitle';
  }

  modalSubtitleKey(): string {
    if (this.lockMeetingAction()) return 'tasks.form.followUpSubtitle';
    if (this.isNormalEdit()) return 'tasks.form.editNormalSubtitle';
    if (this.isAfterCommunicationEdit()) return 'tasks.form.editAfterSubtitle';
    return this.isEdit() ? 'tasks.form.editSubtitle' : 'tasks.form.createSubtitle';
  }

  sourceCommunicationLabel(): string {
    const comm = this.task?.communication;
    if (!comm) return '';
    return comm.businessEntity?.name || comm.organization || '';
  }

  lockedMeetingLabel(): string {
    const c =
      this.selectedCommunication() ??
      this.communications().find((item) => item.id === this.communicationId) ??
      null;
    if (!c) return '';
    return c.businessEntity?.name || c.organization || '';
  }

  lockedEntityLabel(): string {
    const id = this.form.controls.businessEntityId.value;
    if (!id) return '';
    return this.entities().find((e) => e.id === id)?.name ?? '';
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;
    this.pendingFiles.update((list) => [...list, ...files]);
  }

  removePendingFile(index: number): void {
    this.pendingFiles.update((list) => list.filter((_, i) => i !== index));
  }

  private buildMeetingActionTitle(actionType: TaskActionType, assigneeId: string): string {
    const attendee =
      this.elmAttendeeOptions().find((p) => p.id === assigneeId)?.name ||
      this.users().find((u) => u.id === assigneeId)?.name ||
      'Attendee';
    if (actionType === 'MESSAGE') return `Message – ${attendee}`;
    if (actionType === 'CALL') return `Call – ${attendee}`;
    return `${actionType} – ${attendee}`;
  }

  save(): void {
    if (this.typeDraft() === 'UPDATE_MEETING_DETAILS' && !this.isEdit()) {
      this.saveMeetingFollowUp();
      return;
    }

    if (this.isMeetingActionCreate()) {
      this.saveMeetingActionCreate();
      return;
    }

    if (
      this.isAfterCommunicationEdit() &&
      this.task?.type === 'MEETING_ACTION' &&
      (this.channelDraft() === 'MESSAGE' || this.form.controls.actionType.value === 'MESSAGE') &&
      !(this.form.controls.description.value || '').trim()
    ) {
      this.form.controls.description.markAsTouched();
      this.errorMessage.set('tasks.form.messageRequired');
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('common.validation.completeRequiredFields');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    const dueDate = raw.dueDate ? new Date(raw.dueDate).toISOString() : null;
    const files = this.pendingFiles();

    const request = this.task
      ? this.tasksService.update(this.task.id, this.buildEditPayload(raw, dueDate))
      : this.tasksService.create({
          type: this.typeDraft(),
          actionType: null,
          title: raw.title!,
          description: raw.description || null,
          dueDate,
          assigneeId: raw.assigneeId!,
          businessEntityId: raw.businessEntityId || null,
          communicationId: null,
        });

    request
      .pipe(
        switchMap((task) => {
          if (files.length === 0) return of(task);
          return this.tasksService.uploadAttachments(task.id, files).pipe(
            switchMap((attachments) =>
              of({ ...task, attachments: [...(task.attachments ?? []), ...attachments] }),
            ),
          );
        }),
      )
      .subscribe({
        next: (task) => {
          this.saving.set(false);
          this.saved.emit(task);
        },
        error: (err: HttpErrorResponse) => {
          const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
          this.errorMessage.set(serverMessage ?? 'errors.tasks.saveFailed');
          this.saving.set(false);
        },
      });
  }

  private saveMeetingActionCreate(): void {
    const raw = this.form.getRawValue();
    const communicationId = raw.communicationId || this.communicationId || '';
    const assigneeId = raw.assigneeId || '';
    const actionType = raw.actionType as TaskActionType;
    const message = (raw.description || '').trim();

    this.form.controls.communicationId.markAsTouched();
    this.form.controls.assigneeId.markAsTouched();
    this.form.controls.actionType.markAsTouched();

    if (!communicationId || !assigneeId || (actionType !== 'CALL' && actionType !== 'MESSAGE')) {
      this.errorMessage.set('common.validation.completeRequiredFields');
      return;
    }
    if (actionType === 'MESSAGE' && !message) {
      this.errorMessage.set('tasks.form.messageRequired');
      return;
    }

    const attendeeIds = new Set(this.elmAttendeeOptions().map((p) => p.id));
    if (!attendeeIds.has(assigneeId)) {
      this.errorMessage.set('tasks.form.elmAttendeeRequired');
      return;
    }

    this.errorMessage.set(null);
    this.saving.set(true);
    const dueDate = raw.dueDate ? new Date(raw.dueDate).toISOString() : null;
    const files = this.pendingFiles();
    const title = this.buildMeetingActionTitle(actionType, assigneeId);
    const comm = this.selectedCommunication();
    const assignee =
      this.elmAttendeeOptions().find((p) => p.id === assigneeId) ??
      this.users().find((u) => u.id === assigneeId);

    if (this.deferPersist) {
      this.drafted.emit({
        clientId: crypto.randomUUID?.() ?? `draft-${Date.now()}`,
        title,
        actionType,
        description: actionType === 'MESSAGE' ? message : message || null,
        dueDate,
        assigneeId,
        assignee: {
          id: assigneeId,
          name: assignee?.name ?? title,
          email: assignee?.email ?? '',
        },
      });
      this.saving.set(false);
      return;
    }

    this.tasksService
      .create({
        type: 'MEETING_ACTION',
        actionType,
        title,
        description: actionType === 'MESSAGE' ? message : message || null,
        dueDate,
        assigneeId,
        businessEntityId: raw.businessEntityId || comm?.businessEntityId || null,
        communicationId,
      })
      .pipe(
        switchMap((task) => {
          if (files.length === 0) return of(task);
          return this.tasksService.uploadAttachments(task.id, files).pipe(
            switchMap((attachments) =>
              of({ ...task, attachments: [...(task.attachments ?? []), ...attachments] }),
            ),
          );
        }),
      )
      .subscribe({
        next: (task) => {
          this.saving.set(false);
          this.saved.emit(task);
        },
        error: (err: HttpErrorResponse) => {
          const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
          this.errorMessage.set(serverMessage ?? 'errors.tasks.saveFailed');
          this.saving.set(false);
        },
      });
  }

  private saveMeetingFollowUp(): void {
    const communicationId = this.form.controls.communicationId.value;
    if (!communicationId) {
      this.form.controls.communicationId.markAsTouched();
      this.errorMessage.set('common.validation.completeRequiredFields');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const dueRaw = this.form.controls.dueDate.value;
    const dueDate = dueRaw ? new Date(dueRaw).toISOString() : null;

    this.tasksService.createMeetingFollowUp({ communicationId, dueDate }).subscribe({
      next: (task) => {
        this.saving.set(false);
        this.meetingFollowUpCreated.emit(task);
      },
      error: (err: HttpErrorResponse) => {
        const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
        this.errorMessage.set(serverMessage ?? 'errors.tasks.saveFailed');
        this.saving.set(false);
      },
    });
  }

  close(): void {
    this.closed.emit();
  }

  private buildEditPayload(
    raw: ReturnType<typeof this.form.getRawValue>,
    dueDate: string | null,
  ): Parameters<TasksService['update']>[1] {
    if (this.task?.type === 'UPDATE_MEETING_DETAILS') {
      return { dueDate };
    }

    const actionType =
      this.task?.type === 'MEETING_ACTION' ? (raw.actionType as TaskActionType) || null : null;
    const title =
      this.task?.type === 'MEETING_ACTION' && (actionType === 'CALL' || actionType === 'MESSAGE')
        ? this.buildMeetingActionTitle(actionType, raw.assigneeId!)
        : raw.title!;

    return {
      title,
      description: raw.description || null,
      dueDate,
      assigneeId: raw.assigneeId!,
      actionType,
      department: this.task?.type === 'MEETING_ACTION' ? raw.department ?? null : null,
    };
  }
}
