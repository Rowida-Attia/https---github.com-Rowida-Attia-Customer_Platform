import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { TasksService } from '../../../core/services/tasks.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Task, TaskType } from '../../../core/models/task.model';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import { Communication } from '../../../core/models/communication.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

@Component({
  selector: 'app-task-form-modal',
  imports: [ReactiveFormsModule, DatePipe, TranslateModule, Modal, ModalFooter],
  templateUrl: './task-form-modal.html',
  styleUrl: './task-form-modal.scss',
})
export class TaskFormModal implements OnInit {
  /** Edit mode when set; only title/description/dueDate/assignee are editable server-side. */
  @Input() task: Task | null = null;
  /** Preselects the business entity when opened from an entity's Tasks tab. */
  @Input() businessEntityId: string | null = null;
  /** Preselects the communication when opened from a communication's detail modal. */
  @Input() communicationId: string | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Task>();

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

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly communications = signal<Communication[]>([]);

  readonly typeDraft = signal<TaskType>('MEETING_ACTION');

  readonly isEdit = computed(() => this.task !== null);

  readonly selectedCommunication = computed(() => {
    const id = this.form?.controls.communicationId.value;
    return this.communications().find((c) => c.id === id) ?? null;
  });

  /** Meeting-action assignees are limited to that meeting's participants. */
  readonly assigneeOptions = computed(() => {
    if (this.typeDraft() === 'DATA_UPDATE') return this.users();
    const comm = this.selectedCommunication();
    return comm ? this.users().filter((u) => comm.participants.some((p) => p.id === u.id)) : [];
  });

  readonly canCreateDataUpdate = computed(() => this.auth.isAdmin());

  readonly form = this.fb.group({
    title: ['', [Validators.required]],
    description: [''],
    dueDate: [''],
    businessEntityId: [this.businessEntityId ?? ''],
    communicationId: [this.communicationId ?? '', this.task ? [] : [Validators.required]],
    assigneeId: ['', [Validators.required]],
  });

  ngOnInit(): void {
    if (this.task) {
      this.typeDraft.set(this.task.type);
      this.form.patchValue({
        title: this.task.title,
        description: this.task.description ?? '',
        dueDate: this.task.dueDate ? this.task.dueDate.slice(0, 10) : '',
        businessEntityId: this.task.businessEntityId ?? '',
        communicationId: this.task.communicationId ?? '',
        assigneeId: this.task.assigneeId,
      });
    } else {
      this.typeDraft.set(this.auth.isAdmin() && this.businessEntityId ? 'DATA_UPDATE' : 'MEETING_ACTION');
      if (this.typeDraft() === 'MEETING_ACTION') {
        this.form.controls.communicationId.setValidators([Validators.required]);
      } else {
        this.form.controls.communicationId.clearValidators();
      }
      this.form.controls.communicationId.updateValueAndValidity();
    }

    forkJoin({
      users: this.usersService.list(),
      entities: this.entitiesService.list(),
      communications: this.communicationsService.list(),
    }).subscribe({
      next: ({ users, entities, communications }) => {
        this.users.set(users);
        this.entities.set(entities);
        this.communications.set(communications.filter((c) => c.type === 'MEETING' || c.type === 'CALL'));
        this.loadingOptions.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.tasks.optionsLoadFailed');
        this.loadingOptions.set(false);
      },
    });
  }

  setType(type: TaskType): void {
    if (this.isEdit()) return;
    this.typeDraft.set(type);
    this.form.controls.assigneeId.setValue('');
    if (type === 'DATA_UPDATE') {
      this.form.controls.communicationId.clearValidators();
    } else {
      this.form.controls.communicationId.setValidators([Validators.required]);
    }
    this.form.controls.communicationId.updateValueAndValidity();
  }

  onCommunicationChange(): void {
    const comm = this.selectedCommunication();
    this.form.controls.assigneeId.setValue('');
    if (comm?.businessEntityId) {
      this.form.controls.businessEntityId.setValue(comm.businessEntityId);
    }
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('common.validation.completeRequiredFields');
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    const dueDate = raw.dueDate ? new Date(raw.dueDate).toISOString() : null;

    const request = this.task
      ? this.tasksService.update(this.task.id, {
          title: raw.title!,
          description: raw.description || null,
          dueDate,
          assigneeId: raw.assigneeId!,
        })
      : this.tasksService.create({
          type: this.typeDraft(),
          title: raw.title!,
          description: raw.description || null,
          dueDate,
          assigneeId: raw.assigneeId!,
          businessEntityId: raw.businessEntityId || null,
          communicationId: this.typeDraft() === 'MEETING_ACTION' ? raw.communicationId || null : null,
        });

    request.subscribe({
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

  close(): void {
    this.closed.emit();
  }
}
