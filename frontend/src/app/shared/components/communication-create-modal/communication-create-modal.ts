import { OverlayModule } from '@angular/cdk/overlay';
import { Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { CommunicationsService } from '../../../core/services/communications.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  Communication,
  CommunicationAttachment,
  CommunicationType,
  MeetingMode,
} from '../../../core/models/communication.model';
import { BusinessEntity, BusinessEntityAttendee, BusinessEntityType } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { Role, User } from '../../../core/models/user.model';
import { MessageDepartment } from '../../../core/models/task.model';
import {
  ATTENDEE_EMAIL_VALIDATORS,
  findDuplicateAttendee,
  toAttendeePayload,
} from '../../../core/utils/attendee-form.util';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../../core/constants/colors.constants';
import {
  communicationTypeLabel,
  meetingModeIcon,
  meetingModeLabel,
} from '../../../core/utils/communication-presentation.util';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { DatePicker } from '../../../shared/components/date-picker/date-picker';
import { TimePicker } from '../../../shared/components/time-picker/time-picker';
import { DepartmentPicker } from '../../../shared/components/department-picker/department-picker';
import { RichTextEditor } from '../../../shared/components/rich-text-editor/rich-text-editor';

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toTimeInputValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function endTimeFromStart(scheduledAt: Date, durationMinutes: number | null | undefined): string {
  if (!durationMinutes || durationMinutes <= 0) return '';
  const end = new Date(scheduledAt);
  end.setMinutes(end.getMinutes() + durationMinutes);
  return toTimeInputValue(end);
}

function timeToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes between two same-day `HH:mm` values, or null when end is not after start. */
function durationMinutesBetween(startTime: string, endTime: string): number | null {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start == null || end == null) return null;
  const minutes = end - start;
  return minutes > 0 ? minutes : null;
}

function writerDepartment(
  communication: Communication,
  timing: 'BEFORE' | 'AFTER' | null,
): MessageDepartment | null {
  return (
    (communication.tasks ?? []).find(
      (task) => task.actionType === 'MESSAGE' && (task.meetingTiming ?? null) === timing,
    )?.department ?? null
  );
}

function endAfterStartValidator(control: AbstractControl): ValidationErrors | null {
  const start = control.parent?.get('scheduledTime')?.value;
  const end = control.value;
  if (!start || !end) return null;
  const startMinutes = timeToMinutes(start);
  const endMinutes = timeToMinutes(end);
  if (startMinutes == null || endMinutes == null) return null;
  return endMinutes > startMinutes ? null : { endTimeAfterStart: true };
}

interface ContactDetails {
  contactPerson: string;
  position: string;
  contactEmail: string;
  contactPhone: string;
}

const EMPTY_CONTACT_DETAILS: ContactDetails = {
  contactPerson: '',
  position: '',
  contactEmail: '',
  contactPhone: '',
};

const TYPE_ICON: Record<CommunicationType, string> = {
  MEETING: 'pi-users',
  CALL: 'pi-phone',
  MESSAGE: 'pi-comment',
};

/** Position marking the entity contact we deal with, matched case-insensitively. */
const BUSINESS_PARTNER_POSITION = 'business partner';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ACCEPTED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.png',
  '.jpg',
  '.jpeg',
  '.txt',
]);

const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/png',
  'image/jpeg',
  'text/plain',
]);

interface LocalAttachment {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
}

@Component({
  selector: 'app-communication-create-modal',
  imports: [
    OverlayModule,
    ReactiveFormsModule,
    FormsModule,
    TranslateModule,
    Modal,
    ModalFooter,
    DatePicker,
    TimePicker,
    DepartmentPicker,
    RichTextEditor,
  ],
  templateUrl: './communication-create-modal.html',
  styleUrl: './communication-create-modal.scss',
})
export class CommunicationCreateModal implements OnInit, OnDestroy {
  @Input() users: User[] = [];
  @Input() businessEntities: BusinessEntity[] = [];
  @Input() groups: Group[] = [];
  @Input() editing: Communication | null = null;
  /** Prefill a new meeting from an existing one; save still creates a new record. */
  @Input() copyFrom: Communication | null = null;
  /** Meetings available for the in-form "Copy from existing" picker (create mode only). */
  @Input() meetingsForCopy: Communication[] = [];
  @Input() defaultDate: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<Communication>();
  @Output() updated = new EventEmitter<Communication>();
  /** Lets the page holding the entity list show the new attendee without reloading. */
  @Output() entityAttendeeCreated = new EventEmitter<BusinessEntityAttendee>();

  private readonly fb = inject(FormBuilder);
  private readonly communicationsService = inject(CommunicationsService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly meetingMessagesService = inject(MeetingMessagesService);
  private readonly auth = inject(AuthService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  /** When set, `errorMessage` is interpolated with a translated `prefix`. */
  readonly errorPrefixKey = signal<string | null>(null);
  readonly attachmentError = signal<string | null>(null);
  /** When set, `attachmentError` is interpolated with a translated `prefix`. */
  readonly attachmentErrorPrefixKey = signal<string | null>(null);
  readonly attachmentErrorParams = signal<Record<string, string>>({});
  readonly attendeeErrorParams = signal<Record<string, string>>({});
  /** Files picked here but not yet uploaded — turned into real attachments once the communication is saved. */
  readonly attachments = signal<LocalAttachment[]>([]);
  /** Already-persisted attachments, loaded when editing an existing communication. */
  readonly remoteAttachments = signal<CommunicationAttachment[]>([]);
  readonly loadingAttachments = signal(false);
  readonly uploadingAttachments = signal(false);
  readonly removingAttachmentId = signal<string | null>(null);
  readonly dragOver = signal(false);
  /**
   * Set once the communication row itself is saved. While set, `save()` no longer
   * creates/updates the record — it only retries the attachment upload — so a
   * failed upload can be retried without risking a duplicate communication.
   */
  readonly savedCommunication = signal<Communication | null>(null);
  private readonly allTypes: CommunicationType[] = ['MEETING', 'CALL', 'MESSAGE'];
  /** CEO Office may only create meetings; everyone else with create access keeps the full set. */
  readonly types: CommunicationType[] = this.auth.isCeoOffice() ? ['MEETING'] : this.allTypes;
  readonly meetingModes: MeetingMode[] = ['ONLINE', 'OFFLINE'];
  readonly acceptedFileTypes = [...ACCEPTED_EXTENSIONS].join(',');

  selectedUserId = '';
  selectedAttendeeId = '';
  copySourceId = '';
  coordinatorPanelWidth = 0;
  entityPanelWidth = 0;
  readonly coordinatorMenuOpen = signal(false);
  readonly coordinatorQuery = signal('');
  readonly entityMenuOpen = signal(false);
  readonly entityQuery = signal('');
  @ViewChild('coordinatorSearch') private coordinatorSearch?: ElementRef<HTMLInputElement>;
  @ViewChild('entitySearchInput') private entitySearchInput?: ElementRef<HTMLInputElement>;

  readonly newAttendeeOpen = signal(false);
  readonly savingAttendee = signal(false);
  readonly attendeeError = signal<string | null>(null);
  /** Attendees created from this modal, kept so they show before the entity list reloads. */
  private readonly createdAttendees = signal<BusinessEntityAttendee[]>([]);
  /** True once the entity was picked here, which is what licenses rewriting the contact. */
  private entityRepicked = false;

  /** Taken from the entity's business partner and saved with the communication, without being shown in the form. */
  private contactDetails: ContactDetails = EMPTY_CONTACT_DETAILS;

  readonly newAttendeeForm = this.fb.group({
    name: ['', [Validators.required]],
    position: [''],
    email: ['', ATTENDEE_EMAIL_VALIDATORS],
    phone: [''],
  });

  readonly form = this.fb.group({
    subject: ['', [Validators.required, Validators.maxLength(200)]],
    type: ['MEETING' as CommunicationType, [Validators.required]],
    meetingMode: this.fb.control<MeetingMode | null>(null),
    meetingLink: [''],
    location: [''],
    keyPoints: [''],
    notes: [''],
    beforeMessage: [''],
    beforeMessageDepartment: this.fb.control<MessageDepartment | null>(null),
    afterMessage: [''],
    afterMessageDepartment: this.fb.control<MessageDepartment | null>(null),
    messageSenderDepartment: this.fb.control<MessageDepartment | null>(null),
    businessEntityId: ['', [Validators.required]],
    scheduledDate: ['', [Validators.required]],
    scheduledTime: ['', [Validators.required]],
    endTime: ['', [Validators.required]],
    participantIds: this.fb.control<string[]>([]),
    entityAttendeeIds: this.fb.control<string[]>([]),
    coordinatorId: this.fb.control<string | null>(null, [Validators.required]),
  });

  ngOnInit(): void {
    if (this.editing) {
      const scheduledAt = new Date(this.editing.scheduledAt);
      this.form.setValue({
        subject: this.editing.subject ?? '',
        type: this.editing.type,
        meetingMode: this.editing.meetingMode ?? null,
        meetingLink: this.editing.meetingLink ?? '',
        location: this.editing.location ?? '',
        keyPoints: '',
        notes: this.editing.notes ?? '',
        beforeMessage: '',
        beforeMessageDepartment: writerDepartment(this.editing, 'BEFORE'),
        afterMessage: '',
        afterMessageDepartment: writerDepartment(this.editing, 'AFTER'),
        messageSenderDepartment: writerDepartment(this.editing, null),
        businessEntityId: this.editing.businessEntity?.id ?? this.editing.businessEntityId ?? '',
        scheduledDate: toDateInputValue(scheduledAt),
        scheduledTime: toTimeInputValue(scheduledAt),
        endTime: endTimeFromStart(scheduledAt, this.editing.durationMinutes),
        participantIds: this.editing.participants.map((p) => p.id),
        entityAttendeeIds: (this.editing.entityAttendees ?? []).map((a) => a.id),
        coordinatorId: this.editing.coordinatorId ?? this.editing.coordinator?.id ?? null,
      });
      // Keep the contact this was saved with unless the entity is changed.
      this.contactDetails = {
        contactPerson: this.editing.contactPerson ?? '',
        position: this.editing.position ?? '',
        contactEmail: this.editing.contactEmail ?? '',
        contactPhone: this.editing.contactPhone ?? '',
      };
      this.remoteAttachments.set(this.editing.attachments ?? []);
      this.loadingAttachments.set(true);
      this.communicationsService.listAttachments(this.editing.id).subscribe({
        next: (attachments) => {
          this.remoteAttachments.set(attachments);
          this.loadingAttachments.set(false);
        },
        error: () => this.loadingAttachments.set(false),
      });
      if (this.editing.type === 'MEETING') {
        this.meetingMessagesService.getMinute(this.editing.id).subscribe({
          next: (minute) => {
            if (!minute) return;
            this.form.controls.keyPoints.setValue(minute.decisions ?? minute.summary ?? '');
          },
        });
      }
      this.communicationsService.getById(this.editing.id).subscribe({
        next: (fresh) => {
          this.form.patchValue({
            beforeMessageDepartment: writerDepartment(fresh, 'BEFORE'),
            afterMessageDepartment: writerDepartment(fresh, 'AFTER'),
            messageSenderDepartment: writerDepartment(fresh, null),
          });
        },
      });
    } else if (this.copyFrom) {
      this.applyCopySource(this.copyFrom);
    } else if (this.defaultDate) {
      this.form.controls.scheduledDate.setValue(this.defaultDate);
    }
    this.form.controls.scheduledTime.valueChanges.subscribe(() => {
      this.form.controls.endTime.updateValueAndValidity({ emitEvent: false });
    });
    this.form.controls.beforeMessage.valueChanges.subscribe(() =>
      this.form.controls.beforeMessageDepartment.updateValueAndValidity({ emitEvent: false }),
    );
    this.form.controls.beforeMessageDepartment.valueChanges.subscribe(() =>
      this.form.controls.beforeMessage.updateValueAndValidity({ emitEvent: false }),
    );
    this.form.controls.afterMessage.valueChanges.subscribe(() =>
      this.form.controls.afterMessageDepartment.updateValueAndValidity({ emitEvent: false }),
    );
    this.form.controls.afterMessageDepartment.valueChanges.subscribe(() =>
      this.form.controls.afterMessage.updateValueAndValidity({ emitEvent: false }),
    );
    this.syncMeetingValidators();
    this.ensureCoordinatorSelection();
  }

  ngOnDestroy(): void {
    document.removeEventListener('keydown', this.onCoordinatorKeydown, true);
    document.removeEventListener('keydown', this.onEntityKeydown, true);
  }

  /**
   * Prefill create form from an existing meeting. Schedule defaults to
   * `defaultDate` (or tomorrow) so the user must confirm time before save.
   * Minutes/attachments/tasks are intentionally not copied.
   */
  applyCopySource(source: Communication): void {
    this.copySourceId = source.id;
    const scheduleBase = this.defaultDate
      ? new Date(`${this.defaultDate}T10:00:00`)
      : (() => {
          const d = new Date();
          d.setDate(d.getDate() + 1);
          d.setHours(10, 0, 0, 0);
          return d;
        })();
    const duration = source.durationMinutes ?? 60;
    this.form.patchValue({
      subject: source.subject ?? '',
      type: 'MEETING',
      meetingMode: source.meetingMode ?? null,
      meetingLink: source.meetingLink ?? '',
      location: source.location ?? '',
      keyPoints: '',
      notes: source.notes ?? '',
      beforeMessage: '',
      beforeMessageDepartment: null,
      afterMessage: '',
      afterMessageDepartment: null,
      messageSenderDepartment: null,
      businessEntityId: source.businessEntity?.id ?? source.businessEntityId ?? '',
      scheduledDate: toDateInputValue(scheduleBase),
      scheduledTime: toTimeInputValue(scheduleBase),
      endTime: endTimeFromStart(scheduleBase, duration),
      participantIds: source.participants.map((p) => p.id),
      entityAttendeeIds: (source.entityAttendees ?? []).map((a) => a.id),
      coordinatorId: source.coordinatorId ?? source.coordinator?.id ?? source.participants[0]?.id ?? null,
    });
    this.contactDetails = {
      contactPerson: source.contactPerson ?? '',
      position: source.position ?? '',
      contactEmail: source.contactEmail ?? '',
      contactPhone: source.contactPhone ?? '',
    };
    this.remoteAttachments.set([]);
    this.attachments.set([]);
    this.entityRepicked = false;
    this.syncMeetingValidators();
    this.ensureCoordinatorSelection();
  }

  onCopySourcePicked(): void {
    if (!this.copySourceId) return;
    const source = this.meetingsForCopy.find((m) => m.id === this.copySourceId);
    if (source) this.applyCopySource(source);
  }

  meetingCopyLabel(c: Communication): string {
    const entity = c.businessEntity?.name || c.organization || '';
    const subject = c.subject?.trim();
    return subject && entity ? `${subject} — ${entity}` : subject || entity;
  }

  // --- Business entity selection -------------------------------------------

  get selectedEntity(): BusinessEntity | null {
    const id = this.form.controls.businessEntityId.value;
    return this.businessEntities.find((e) => e.id === id) ?? null;
  }

  get filteredEntities(): BusinessEntity[] {
    const term = this.entityQuery().trim().toLowerCase();
    if (!term) return this.businessEntities;
    return this.businessEntities.filter(
      (entity) =>
        entity.name.toLowerCase().includes(term) ||
        entity.type.toLowerCase().replace(/_/g, ' ').includes(term),
    );
  }

  entityTypeLabel(type: BusinessEntityType): string {
    return `presentation.entityType.${type}`;
  }

  selectEntity(entity: BusinessEntity): void {
    this.form.controls.businessEntityId.setValue(entity.id);
    this.entityQuery.set('');
    this.entityRepicked = true;
    this.cancelNewAttendee();
    const contact = this.defaultContactFor(entity);
    this.contactDetails = this.contactDetailsFor(entity, contact);
    // Everyone saved on the entity joins by default; unwanted attendees are removed deliberately.
    this.form.controls.entityAttendeeIds.setValue(this.entityContacts.map((a) => a.id));
    this.selectedAttendeeId = '';
    // Our side is whoever owns this entity's groups, so they all join by default too.
    this.form.controls.participantIds.setValue(this.entityGroupUsers.map((u) => u.id));
    this.selectedUserId = '';
    this.ensureCoordinatorSelection();
  }

  clearEntity(): void {
    this.form.controls.businessEntityId.setValue('');
    this.entityRepicked = true;
    this.cancelNewAttendee();
    this.contactDetails = EMPTY_CONTACT_DETAILS;
    this.form.controls.entityAttendeeIds.setValue([]);
    this.selectedAttendeeId = '';
    this.form.controls.participantIds.setValue([]);
    this.form.controls.coordinatorId.setValue(null);
    this.selectedUserId = '';
    this.ensureCoordinatorSelection();
  }

  pickEntity(entity: BusinessEntity): void {
    this.selectEntity(entity);
    this.closeEntityMenu();
  }

  toggleEntityMenu(originEl: HTMLElement): void {
    if (this.entityMenuOpen()) {
      this.closeEntityMenu();
      return;
    }
    this.openEntityMenu(originEl);
  }

  openEntityMenu(originEl: HTMLElement): void {
    this.closeCoordinatorMenu();
    this.entityPanelWidth = originEl.offsetWidth;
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

  private readonly onEntityKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.entityMenuOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeEntityMenu();
  };

  // --- Entity contacts ------------------------------------------------------

  /**
   * Contacts saved on the selected entity, offered as ready-made attendees.
   * Anyone created here is merged in by id: the page that owns the entity list
   * also adds them, and a person listed twice would break the `track` keys.
   */
  get entityContacts(): BusinessEntityAttendee[] {
    const entity = this.selectedEntity;
    if (!entity) return [];
    const saved = entity.attendees ?? [];
    const created = this.createdAttendees().filter((a) => a.businessEntityId === entity.id);
    if (created.length === 0) return saved;
    const byId = new Map(saved.map((a) => [a.id, a]));
    for (const attendee of created) byId.set(attendee.id, attendee);
    return [...byId.values()];
  }

  contactLabel(contact: BusinessEntityAttendee): string {
    return contact.position ? `${contact.name} — ${contact.position}` : contact.name;
  }

  private isBusinessPartnerContact(contact: BusinessEntityAttendee): boolean {
    return (contact.position ?? '').trim().toLowerCase() === BUSINESS_PARTNER_POSITION;
  }

  /** The entity's business partner is who we deal with by default; anyone else is a deliberate pick. */
  private defaultContactFor(entity: BusinessEntity): BusinessEntityAttendee | null {
    const contacts = entity.id === this.selectedEntity?.id ? this.entityContacts : (entity.attendees ?? []);
    return contacts.find((c) => this.isBusinessPartnerContact(c)) ?? contacts[0] ?? null;
  }

  /** Contact's own details, falling back to the entity's shared email/phone when the contact has none. */
  private contactDetailsFor(entity: BusinessEntity, contact: BusinessEntityAttendee | null): ContactDetails {
    return {
      contactPerson: contact?.name ?? '',
      position: contact?.position ?? '',
      contactEmail: contact?.email ?? entity.email ?? '',
      contactPhone: contact?.phone ?? entity.phone ?? '',
    };
  }

  // --- Business entity attendees --------------------------------------------

  get selectedEntityAttendeeIds(): string[] {
    return this.form.controls.entityAttendeeIds.value ?? [];
  }

  get selectedEntityAttendees(): BusinessEntityAttendee[] {
    return this.entityContacts.filter((a) => this.selectedEntityAttendeeIds.includes(a.id));
  }

  get availableEntityAttendees(): BusinessEntityAttendee[] {
    return this.entityContacts.filter((a) => !this.selectedEntityAttendeeIds.includes(a.id));
  }

  addEntityAttendee(): void {
    if (!this.selectedAttendeeId) return;
    this.form.controls.entityAttendeeIds.setValue([...this.selectedEntityAttendeeIds, this.selectedAttendeeId]);
    this.selectedAttendeeId = '';
  }

  removeEntityAttendee(attendeeId: string): void {
    this.form.controls.entityAttendeeIds.setValue(
      this.selectedEntityAttendeeIds.filter((id) => id !== attendeeId)
    );
  }

  // --- Creating a new entity attendee ---------------------------------------

  openNewAttendee(): void {
    this.attendeeError.set(null);
    this.attendeeErrorParams.set({});
    this.errorMessage.set(null);
    this.errorPrefixKey.set(null);
    this.newAttendeeForm.reset({ name: '', position: '', email: '', phone: '' });
    this.newAttendeeOpen.set(true);
  }

  cancelNewAttendee(): void {
    this.newAttendeeOpen.set(false);
    this.attendeeError.set(null);
    this.attendeeErrorParams.set({});
    this.errorMessage.set(null);
    this.errorPrefixKey.set(null);
  }

  /**
   * Enter in a field saves the attendee, since letting it through would submit
   * the schedule form instead. Buttons keep their own behaviour.
   */
  onNewAttendeeEnter(event: Event): void {
    if ((event.target as HTMLElement | null)?.tagName === 'BUTTON') return;
    event.preventDefault();
    this.saveNewAttendee();
  }

  saveNewAttendee(): void {
    const entity = this.selectedEntity;
    if (!entity || this.savingAttendee()) return;
    // Cleared up front so a message from the previous attempt cannot linger
    // next to whatever went wrong this time.
    this.attendeeError.set(null);
    this.attendeeErrorParams.set({});
    if (this.newAttendeeForm.invalid) {
      this.newAttendeeForm.markAllAsTouched();
      return;
    }

    const payload = toAttendeePayload(this.newAttendeeForm.getRawValue());
    if (findDuplicateAttendee(this.entityContacts, payload.name, payload.email ?? null)) {
      this.attendeeError.set('entities.attendees.alreadyAttendee');
      this.attendeeErrorParams.set({ name: payload.name });
      return;
    }

    this.savingAttendee.set(true);
    this.entitiesService.createAttendee(entity.id, payload).subscribe({
      next: (attendee) => {
        this.savingAttendee.set(false);
        this.createdAttendees.update((list) => [...list, attendee]);
        this.form.controls.entityAttendeeIds.setValue([...this.selectedEntityAttendeeIds, attendee.id]);
        // A new business partner becomes who we deal with, but an existing
        // communication keeps the contact it was saved with.
        if (!this.editing || this.entityRepicked) {
          this.contactDetails = this.contactDetailsFor(entity, this.defaultContactFor(entity));
        }
        this.cancelNewAttendee();
        this.entityAttendeeCreated.emit(attendee);
      },
      error: (err: { status?: number }) => {
        this.savingAttendee.set(false);
        this.attendeeError.set(this.attendeeMessageFor(err));
      },
    });
  }

  private attendeeMessageFor(err: { status?: number }): string {
    if (err.status === 403) return 'errors.communications.addAttendeeForbidden';
    if (err.status === 400) return 'errors.communications.addAttendeeEmailRejected';
    return 'errors.communications.addAttendeeFailed';
  }

  // --- Participants ---------------------------------------------------------

  get selectedIds(): string[] {
    return this.form.controls.participantIds.value ?? [];
  }

  get availableUsers(): User[] {
    return this.users.filter((u) => !this.selectedIds.includes(u.id));
  }

  get selectedMembers(): User[] {
    return this.users.filter((u) => this.selectedIds.includes(u.id));
  }

  /** Coordinator can be anyone in the entity's groups, or any Elm user if the entity has none. */
  get coordinatorCandidates(): User[] {
    return this.entityGroupUsers.length > 0 ? this.entityGroupUsers : this.users;
  }

  get selectedCoordinator(): User | null {
    const id = this.form.controls.coordinatorId.value;
    return this.users.find((u) => u.id === id) ?? null;
  }

  get filteredCoordinatorCandidates(): User[] {
    const query = this.coordinatorQuery().trim().toLowerCase();
    const list = this.coordinatorCandidates;
    if (!query) return list;
    return list.filter(
      (user) =>
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.role.toLowerCase().replace(/_/g, ' ').includes(query),
    );
  }

  toggleCoordinatorMenu(originEl: HTMLElement): void {
    if (this.coordinatorMenuOpen()) {
      this.closeCoordinatorMenu();
      return;
    }
    this.openCoordinatorMenu(originEl);
  }

  openCoordinatorMenu(originEl: HTMLElement): void {
    this.closeEntityMenu();
    this.coordinatorPanelWidth = originEl.offsetWidth;
    this.coordinatorQuery.set('');
    this.coordinatorMenuOpen.set(true);
    document.addEventListener('keydown', this.onCoordinatorKeydown, true);
    setTimeout(() => this.coordinatorSearch?.nativeElement.focus(), 0);
  }

  closeCoordinatorMenu(): void {
    if (!this.coordinatorMenuOpen()) return;
    this.coordinatorMenuOpen.set(false);
    this.coordinatorQuery.set('');
    document.removeEventListener('keydown', this.onCoordinatorKeydown, true);
    this.form.controls.coordinatorId.markAsTouched();
  }

  pickCoordinator(user: User): void {
    this.form.controls.coordinatorId.setValue(user.id);
    this.closeCoordinatorMenu();
  }

  private readonly onCoordinatorKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.coordinatorMenuOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeCoordinatorMenu();
  };

  /** elm members who own the selected entity through its groups, resolved against our user list for roles. */
  get entityGroupUsers(): User[] {
    const entity = this.selectedEntity;
    if (!entity) return [];
    const entityGroupIds = new Set(entity.groups.map((g) => g.id));
    const memberIds = new Set(
      this.groups.filter((g) => entityGroupIds.has(g.id)).flatMap((g) => g.members.map((m) => m.id))
    );
    return this.users.filter((u) => memberIds.has(u.id));
  }

  /** Names of the groups the members come from, used to label them in the dropdown. */
  get entityGroupNames(): string {
    return (this.selectedEntity?.groups ?? []).map((g) => g.name).join(', ');
  }

  /** Once the entity's groups name our side, the dropdown offers only them instead of the whole company. */
  get availableGroupUsers(): User[] {
    const groupIds = new Set(this.entityGroupUsers.map((u) => u.id));
    return this.availableUsers.filter((u) => groupIds.has(u.id));
  }

  /**
   * Prefer group members for the selected entity; fall back to every elm user so an
   * ungrouped entity is still schedulable.
   */
  get inviteableUsers(): User[] {
    return this.entityGroupUsers.length > 0 ? this.availableGroupUsers : this.availableUsers;
  }

  get usingAllMembersFallback(): boolean {
    return !!this.selectedEntity && this.entityGroupUsers.length === 0;
  }

  get memberPlaceholderKey(): string {
    if (this.entityGroupUsers.length > 0 && this.availableGroupUsers.length === 0) {
      return 'communications.form.everyoneInGroupAlreadyAdded';
    }
    if (this.usingAllMembersFallback && this.availableUsers.length === 0) {
      return 'communications.form.everyoneAlreadyAdded';
    }
    return 'communications.form.selectAMember';
  }

  /** Who we deal with for this communication — shown so the admin can confirm or change it. */
  get primaryContact(): ContactDetails {
    return this.contactDetails;
  }

  get hasPrimaryContact(): boolean {
    return !!(
      this.contactDetails.contactPerson ||
      this.contactDetails.contactEmail ||
      this.contactDetails.contactPhone
    );
  }

  makePrimaryContact(attendee: BusinessEntityAttendee): void {
    const entity = this.selectedEntity;
    if (!entity) return;
    this.contactDetails = this.contactDetailsFor(entity, attendee);
  }

  isPrimaryContact(attendee: BusinessEntityAttendee): boolean {
    const contact = this.contactDetails;
    if (!contact.contactPerson) return false;
    return (
      attendee.name.trim().toLowerCase() === contact.contactPerson.trim().toLowerCase() &&
      (attendee.position ?? '').trim().toLowerCase() === (contact.position ?? '').trim().toLowerCase()
    );
  }

  /** Every group an elm member belongs to, not just the selected entity's, so their reach is visible. */
  groupNamesFor(userId: string): string[] {
    return this.groups.filter((g) => g.members.some((m) => m.id === userId)).map((g) => g.name);
  }

  roleLabel(role: Role): string {
    return `presentation.role.${role.toLowerCase()}`;
  }

  setType(type: CommunicationType): void {
    this.form.controls.type.setValue(type);
    if (type !== 'MEETING') {
      // Calls and messages have nowhere to happen, so drop anything a meeting left behind.
      this.form.controls.meetingMode.setValue(null);
      this.form.controls.meetingLink.setValue('');
      this.form.controls.location.setValue('');
      this.form.controls.keyPoints.setValue('');
      this.form.controls.beforeMessage.setValue('');
      this.form.controls.beforeMessageDepartment.setValue(null);
      this.form.controls.afterMessage.setValue('');
      this.form.controls.afterMessageDepartment.setValue(null);
      this.form.controls.endTime.setValue('');
    }
    if (type !== 'MESSAGE') {
      this.form.controls.notes.setValue('');
    }
    if (type !== 'MESSAGE' && type !== 'CALL') {
      this.form.controls.messageSenderDepartment.setValue(null);
    }
    this.syncMeetingValidators();
    this.ensureCoordinatorSelection();
  }

  typeIcon(type: CommunicationType): string {
    return TYPE_ICON[type] ?? 'pi-calendar';
  }

  // --- Meeting mode ---------------------------------------------------------

  get isMeeting(): boolean {
    return this.form.controls.type.value === 'MEETING';
  }

  get isCall(): boolean {
    return this.form.controls.type.value === 'CALL';
  }

  get isMessage(): boolean {
    return this.form.controls.type.value === 'MESSAGE';
  }

  get meetingMode(): MeetingMode | null {
    return this.form.controls.meetingMode.value;
  }

  setMeetingMode(mode: MeetingMode): void {
    this.form.controls.meetingMode.setValue(mode);
    // Only the field matching the mode is kept, so switching modes clears the other.
    if (mode === 'ONLINE') {
      this.form.controls.location.setValue('');
    } else {
      this.form.controls.meetingLink.setValue('');
    }
    this.syncMeetingValidators();
  }

  meetingModeIcon(mode: MeetingMode): string {
    return meetingModeIcon(mode);
  }

  meetingModeLabel(mode: MeetingMode): string {
    return meetingModeLabel(mode);
  }

  /** Meetings need a date plus start/end; calls and messages need a date and a single time. */
  private syncMeetingValidators(): void {
    const { meetingMode, meetingLink, location, notes, endTime, scheduledDate, scheduledTime } = this.form.controls;
    meetingMode.setValidators([]);
    meetingLink.setValidators([]);
    location.setValidators([]);
    scheduledDate.setValidators([Validators.required]);
    scheduledTime.setValidators([Validators.required]);
    endTime.setValidators(this.isMeeting ? [Validators.required, endAfterStartValidator] : []);
    notes.setValidators([]);
    this.form.controls.coordinatorId.setValidators([Validators.required]);
    this.form.controls.beforeMessage.setValidators([]);
    this.form.controls.beforeMessageDepartment.setValidators([]);
    this.form.controls.afterMessage.setValidators([]);
    this.form.controls.afterMessageDepartment.setValidators([]);
    meetingMode.updateValueAndValidity({ emitEvent: false });
    meetingLink.updateValueAndValidity({ emitEvent: false });
    location.updateValueAndValidity({ emitEvent: false });
    scheduledDate.updateValueAndValidity({ emitEvent: false });
    scheduledTime.updateValueAndValidity({ emitEvent: false });
    endTime.updateValueAndValidity({ emitEvent: false });
    notes.updateValueAndValidity({ emitEvent: false });
    this.form.controls.coordinatorId.updateValueAndValidity({ emitEvent: false });
    this.form.controls.beforeMessage.updateValueAndValidity({ emitEvent: false });
    this.form.controls.beforeMessageDepartment.updateValueAndValidity({ emitEvent: false });
    this.form.controls.afterMessage.updateValueAndValidity({ emitEvent: false });
    this.form.controls.afterMessageDepartment.updateValueAndValidity({ emitEvent: false });
  }

  formatType(type: CommunicationType): string {
    return communicationTypeLabel(type);
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  avatarFor(id: string): BrandSwatch {
    return MEMBER_AVATAR_COLORS[this.hashCode(id) % MEMBER_AVATAR_COLORS.length];
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  addParticipant(): void {
    if (!this.selectedUserId) return;
    this.form.controls.participantIds.setValue([...this.selectedIds, this.selectedUserId]);
    this.selectedUserId = '';
    this.ensureCoordinatorSelection();
  }

  removeParticipant(userId: string): void {
    this.form.controls.participantIds.setValue(this.selectedIds.filter((id) => id !== userId));
    const coordinatorId = this.form.controls.coordinatorId.value;
    if (coordinatorId === userId) this.form.controls.coordinatorId.setValue(null);
    this.ensureCoordinatorSelection();
  }

  ensureCoordinatorSelection(): void {
    const candidates = this.coordinatorCandidates;
    const current = this.form.controls.coordinatorId.value;
    if (current && candidates.some((u) => u.id === current)) return;
    const next = this.selectedIds.find((id) => candidates.some((u) => u.id === id)) ?? candidates[0]?.id ?? null;
    this.form.controls.coordinatorId.setValue(next);
  }

  // --- Attachments (client-side only for this pass) --------------------------

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(input.files);
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver.set(false);
    this.addFiles(event.dataTransfer?.files ?? null);
  }

  removeAttachment(id: string): void {
    this.attachments.update((list) => list.filter((item) => item.id !== id));
    this.clearAttachmentError();
  }

  private clearAttachmentError(): void {
    this.attachmentError.set(null);
    this.attachmentErrorPrefixKey.set(null);
    this.attachmentErrorParams.set({});
  }

  /** Already-uploaded attachment, only shown when editing — removed immediately, no save needed. */
  removeRemoteAttachment(attachment: CommunicationAttachment): void {
    if (!this.editing || this.removingAttachmentId()) return;
    this.removingAttachmentId.set(attachment.id);
    this.communicationsService.deleteAttachment(this.editing.id, attachment.id).subscribe({
      next: () => {
        this.remoteAttachments.update((list) => list.filter((item) => item.id !== attachment.id));
        this.removingAttachmentId.set(null);
      },
      error: () => {
        this.attachmentError.set('errors.communications.removeAttachmentFailed');
        this.attachmentErrorPrefixKey.set(null);
        this.attachmentErrorParams.set({ fileName: attachment.fileName });
        this.removingAttachmentId.set(null);
      },
    });
  }

  downloadAttachment(attachment: CommunicationAttachment): void {
    const communicationId = this.editing?.id ?? this.savedCommunication()?.id;
    if (!communicationId) return;
    this.communicationsService.downloadAttachment(communicationId, attachment.id).subscribe({
      next: (blob) => this.openBlobInBrowser(blob, attachment.mimeType),
      error: () => {
        this.attachmentError.set('errors.communications.openAttachmentFailed');
        this.attachmentErrorPrefixKey.set(null);
        this.attachmentErrorParams.set({ fileName: attachment.fileName });
      },
    });
  }

  /** Open the file in a new tab (PDF viewer for PDFs; browser preview for images/text). */
  private openBlobInBrowser(blob: Blob, mimeType: string): void {
    const mime = mimeType || blob.type || 'application/octet-stream';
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
  }

  fileSizeTranslation(bytes: number): { key: string; count: string } {
    if (bytes < 1024) return { key: 'presentation.fileSize.bytes', count: String(bytes) };
    if (bytes < 1024 * 1024) {
      return { key: 'presentation.fileSize.kb', count: (bytes / 1024).toFixed(1) };
    }
    return { key: 'presentation.fileSize.mb', count: (bytes / (1024 * 1024)).toFixed(1) };
  }

  attachmentIcon(item: LocalAttachment): string {
    const ext = this.extensionOf(item.name);
    if (ext === '.pdf') return 'pi-file-pdf';
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') return 'pi-image';
    if (ext === '.xls' || ext === '.xlsx') return 'pi-file-excel';
    if (ext === '.ppt' || ext === '.pptx') return 'pi-chart-bar';
    if (ext === '.doc' || ext === '.docx') return 'pi-file-word';
    return 'pi-file';
  }

  private addFiles(fileList: FileList | null): void {
    if (!fileList || fileList.length === 0) return;

    const rejected: { key: string; fileName: string }[] = [];
    const next = [...this.attachments()];

    for (const file of Array.from(fileList)) {
      if (!this.isAcceptedFile(file)) {
        rejected.push({ key: 'communications.form.fileTypeNotSupported', fileName: file.name });
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        rejected.push({ key: 'communications.form.fileTooLarge', fileName: file.name });
        continue;
      }
      if (next.some((item) => item.name === file.name && item.size === file.size)) {
        continue;
      }
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        size: file.size,
        type: file.type,
      });
    }

    this.attachments.set(next);
    this.attachmentError.set(rejected[0]?.key ?? null);
    this.attachmentErrorPrefixKey.set(null);
    this.attachmentErrorParams.set(rejected[0] ? { fileName: rejected[0].fileName } : {});
  }

  private isAcceptedFile(file: File): boolean {
    const ext = this.extensionOf(file.name);
    if (ACCEPTED_EXTENSIONS.has(ext)) return true;
    return !!file.type && ACCEPTED_MIME_TYPES.has(file.type);
  }

  private extensionOf(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot >= 0 ? name.slice(dot).toLowerCase() : '';
  }

  save(): void {
    // Base record already exists — this click is only retrying the attachment upload.
    const alreadySaved = this.savedCommunication();
    if (alreadySaved) {
      this.uploadPendingAttachments(alreadySaved);
      return;
    }

    // An attendee still being typed would be thrown away silently otherwise.
    if (this.newAttendeeOpen()) {
      this.errorMessage.set('communications.form.saveOrCancelAttendeeFirst');
      this.errorPrefixKey.set(null);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.errorMessage.set(null);
    this.errorPrefixKey.set(null);
    this.saving.set(true);
    const {
      subject,
      type,
      meetingMode,
      meetingLink,
      location,
      beforeMessage,
      beforeMessageDepartment,
      afterMessage,
      afterMessageDepartment,
      messageSenderDepartment,
      businessEntityId,
      scheduledDate,
      scheduledTime,
      endTime,
      participantIds,
      coordinatorId,
    } = this.form.getRawValue();
    const { contactPerson, position, contactEmail, contactPhone } = this.contactDetails;
    const isMeeting = type === 'MEETING';
    const isMessage = type === 'MESSAGE';
    const isCall = type === 'CALL';
    const coordinator = coordinatorId ?? null;
    const nextParticipantIds = [...(participantIds ?? [])];
    if (coordinator && !nextParticipantIds.includes(coordinator)) {
      nextParticipantIds.push(coordinator);
    }
    const scheduledAt =
      scheduledDate && scheduledTime
        ? new Date(`${scheduledDate}T${scheduledTime}`).toISOString()
        : this.editing?.scheduledAt ?? new Date().toISOString();
    const payload = {
      type: type!,
      subject: subject!.trim(),
      businessEntityId: businessEntityId!,
      scheduledAt,
      meetingMode: isMeeting ? (meetingMode ?? this.editing?.meetingMode ?? null) : null,
      meetingLink: isMeeting ? (meetingLink?.trim() || this.editing?.meetingLink || null) : null,
      location: isMeeting ? (location?.trim() || this.editing?.location || null) : null,
      durationMinutes:
        isMeeting && scheduledTime && endTime ? durationMinutesBetween(scheduledTime, endTime) : null,
      notes: isMessage ? (this.editing?.notes ?? null) : null,
      // Snapshot of the entity name and type so past communications keep their labels if the entity changes.
      organization: this.selectedEntity?.name ?? null,
      businessPartnerType: this.selectedEntity?.type ?? null,
      contactPerson: contactPerson || null,
      position: position || null,
      contactEmail: contactEmail || null,
      contactPhone: contactPhone || null,
      participantIds: nextParticipantIds,
      coordinatorId: coordinator,
      // Resolved against the entity's current attendees so removed ones are never sent.
      entityAttendeeIds: this.selectedEntityAttendees.map((a) => a.id),
      // Writer department tags; create also sends optional before/after copy.
      ...(isMeeting
        ? {
            ...(this.editing
              ? {}
              : {
                  beforeMessage: beforeMessage?.trim() || null,
                  afterMessage: afterMessage?.trim() || null,
                }),
            beforeMessageDepartment: beforeMessageDepartment ?? null,
            afterMessageDepartment: afterMessageDepartment ?? null,
          }
        : {}),
      ...((isMessage || isCall) ? { messageSenderDepartment: messageSenderDepartment ?? null } : {}),
    };

    const request = this.editing
      ? this.communicationsService.update(this.editing.id, payload)
      : this.communicationsService.create(payload);

    request.subscribe({
      next: (communication) => {
        this.persistMeetingMinutes(communication, () => {
          this.saving.set(false);
          this.uploadPendingAttachments(communication);
        });
      },
      error: () => {
        this.errorMessage.set(
          this.editing
            ? 'errors.communications.saveChangesFailed'
            : 'errors.communications.scheduleFailed',
        );
        this.errorPrefixKey.set(null);
        this.saving.set(false);
      },
    });
  }

  /**
   * Optional key points for meetings. Stored as the minute summary so a later
   * write-up can expand it from the detail view.
   */
  private persistMeetingMinutes(communication: Communication, done: () => void): void {
    if (communication.type !== 'MEETING') {
      done();
      return;
    }
    const keyPoints = this.form.controls.keyPoints.value?.trim() ?? '';
    if (!keyPoints) {
      done();
      return;
    }
    this.meetingMessagesService.saveMinute(communication.id, { summary: keyPoints, decisions: null }).subscribe({
      next: () => done(),
      error: () => {
        this.errorMessage.set('communications.form.partialKeyPoints');
        this.errorPrefixKey.set(
          this.editing ? 'communications.form.changesWereSaved' : 'communications.form.scheduled',
        );
        done();
      },
    });
  }

  /**
   * The meeting/call/message itself is already saved by the time this runs.
   * A failed upload here must not look like the whole save failed, and a retry
   * must not re-create the communication — hence `savedCommunication` gating
   * `save()` above once this is reached.
   */
  private uploadPendingAttachments(communication: Communication): void {
    const pending = this.attachments();
    if (pending.length === 0) {
      this.emitSaved(communication);
      return;
    }

    this.savedCommunication.set(communication);
    this.uploadingAttachments.set(true);
    this.clearAttachmentError();
    this.communicationsService.uploadAttachments(communication.id, pending.map((item) => item.file)).subscribe({
      next: () => {
        this.uploadingAttachments.set(false);
        this.attachments.set([]);
        this.emitSaved(communication);
      },
      error: () => {
        this.uploadingAttachments.set(false);
        this.attachmentError.set('communications.form.partialAttachments');
        this.attachmentErrorPrefixKey.set(
          this.editing ? 'communications.form.changesWereSaved' : 'communications.form.scheduled',
        );
        this.attachmentErrorParams.set({});
      },
    });
  }

  /** Drops the pending local files and closes out the save without them. */
  continueWithoutAttachments(): void {
    const communication = this.savedCommunication();
    if (!communication) return;
    this.attachments.set([]);
    this.clearAttachmentError();
    this.emitSaved(communication);
  }

  private emitSaved(communication: Communication): void {
    this.savedCommunication.set(null);
    if (this.editing) {
      this.updated.emit(communication);
    } else {
      this.created.emit(communication);
    }
  }

  close(): void {
    this.closeEntityMenu();
    this.closeCoordinatorMenu();
    this.attachments.set([]);
    this.clearAttachmentError();
    this.dragOver.set(false);
    this.savedCommunication.set(null);
    this.closed.emit();
  }
}
