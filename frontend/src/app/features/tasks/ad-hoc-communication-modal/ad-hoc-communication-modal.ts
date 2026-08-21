import { OverlayModule } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { of, switchMap } from 'rxjs';
import { CommunicationsService } from '../../../core/services/communications.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { AuthService } from '../../../core/services/auth.service';
import { Communication, CommunicationType } from '../../../core/models/communication.model';
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
import { MessageDepartment } from '../../../core/models/task.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { DatePicker } from '../../../shared/components/date-picker/date-picker';
import { TimePicker } from '../../../shared/components/time-picker/time-picker';
import { DepartmentPicker } from '../../../shared/components/department-picker/department-picker';

type AdHocChannel = Extract<CommunicationType, 'CALL' | 'MESSAGE'>;

@Component({
  selector: 'app-ad-hoc-communication-modal',
  imports: [
    OverlayModule,
    ReactiveFormsModule,
    TranslateModule,
    Modal,
    ModalFooter,
    DatePicker,
    TimePicker,
    DepartmentPicker,
  ],
  templateUrl: './ad-hoc-communication-modal.html',
  styleUrl: './ad-hoc-communication-modal.scss',
})
export class AdHocCommunicationModal implements OnInit, OnDestroy {
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly created = new EventEmitter<Communication>();

  private readonly fb = inject(FormBuilder);
  private readonly communicationsService = inject(CommunicationsService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly auth = inject(AuthService);

  readonly loadingOptions = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly pendingFiles = signal<File[]>([]);
  readonly channelDraft = signal<AdHocChannel>('CALL');
  readonly entityMenuOpen = signal(false);
  readonly entityQuery = signal('');
  readonly entityPanelWidth = signal(0);
  readonly selectedEntityId = signal('');

  @ViewChild('entitySearchInput') private entitySearchInput?: ElementRef<HTMLInputElement>;

  readonly form = this.fb.group({
    businessEntityId: ['', [Validators.required]],
    type: this.fb.nonNullable.control<AdHocChannel>('CALL'),
    messageSenderDepartment: this.fb.control<MessageDepartment | null>(null, [Validators.required]),
    dueDate: ['', [Validators.required]],
    dueTime: ['', [Validators.required]],
  });

  readonly selectedEntity = computed(() => {
    const id = this.selectedEntityId();
    return this.entities().find((entity) => entity.id === id) ?? null;
  });

  readonly filteredEntities = computed(() => {
    const term = this.entityQuery().trim().toLowerCase();
    const list = this.entities();
    if (!term) return list;
    return list.filter(
      (entity) =>
        entity.name.toLowerCase().includes(term) ||
        entity.type.toLowerCase().replace(/_/g, ' ').includes(term),
    );
  });

  ngOnInit(): void {
    this.entitiesService.list().subscribe({
      next: (entities) => {
        this.entities.set(entities);
        this.loadingOptions.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.tasks.optionsLoadFailed');
        this.loadingOptions.set(false);
      },
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onEntityKeydown, true);
  }

  entityTypeLabel(type: BusinessEntityType): string {
    return `presentation.entityType.${type}`;
  }

  toggleEntityMenu(originEl: HTMLElement): void {
    if (this.entityMenuOpen()) {
      this.closeEntityMenu();
      return;
    }
    this.entityPanelWidth.set(originEl.offsetWidth);
    this.entityQuery.set('');
    this.entityMenuOpen.set(true);
    document.addEventListener('keydown', this.onEntityKeydown, true);
    setTimeout(() => this.entitySearchInput?.nativeElement.focus(), 0);
  }

  closeEntityMenu(): void {
    if (!this.entityMenuOpen()) return;
    this.entityMenuOpen.set(false);
    this.entityQuery.set('');
    document.removeEventListener('keydown', this.onEntityKeydown, true);
    this.form.controls.businessEntityId.markAsTouched();
  }

  pickEntity(entity: BusinessEntity): void {
    this.form.controls.businessEntityId.setValue(entity.id);
    this.selectedEntityId.set(entity.id);
    this.closeEntityMenu();
  }

  onEntityQuery(event: Event): void {
    this.entityQuery.set((event.target as HTMLInputElement).value);
  }

  setChannel(channel: AdHocChannel): void {
    this.channelDraft.set(channel);
    this.form.controls.type.setValue(channel);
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

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('common.validation.completeRequiredFields');
      return;
    }

    const user = this.auth.currentUser();
    if (!user) {
      this.errorMessage.set('errors.communications.scheduleFailed');
      return;
    }

    const raw = this.form.getRawValue();
    const entity = this.entities().find((item) => item.id === raw.businessEntityId);
    if (!entity) {
      this.errorMessage.set('tasks.adHoc.customerRequired');
      return;
    }

    this.errorMessage.set(null);
    this.saving.set(true);
    const type = raw.type;
    const files = this.pendingFiles();
    const scheduledAt = new Date(`${raw.dueDate}T${raw.dueTime}`).toISOString();
    const label = type === 'CALL' ? 'Call' : 'Message';

    this.communicationsService
      .create({
        type,
        subject: `${label} – ${entity.name}`,
        businessEntityId: entity.id,
        scheduledAt,
        organization: entity.name,
        businessPartnerType: entity.type,
        participantIds: [user.id],
        coordinatorId: user.id,
        messageSenderDepartment: raw.messageSenderDepartment,
      })
      .pipe(
        switchMap((communication) => {
          if (files.length === 0) return of(communication);
          return this.communicationsService.uploadAttachments(communication.id, files).pipe(
            switchMap((attachments) =>
              of({ ...communication, attachments: [...(communication.attachments ?? []), ...attachments] }),
            ),
          );
        }),
      )
      .subscribe({
        next: (communication) => {
          this.saving.set(false);
          this.created.emit(communication);
        },
        error: (err: HttpErrorResponse) => {
          const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
          this.errorMessage.set(serverMessage ?? 'errors.communications.scheduleFailed');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }

  private readonly onEntityKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.entityMenuOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeEntityMenu();
  };
}
