import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommunicationsService } from '../../../core/services/communications.service';
import { Communication, CommunicationType } from '../../../core/models/communication.model';
import { BusinessEntity, BusinessEntityAttendee, BusinessEntityType } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { User } from '../../../core/models/user.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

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

interface AvatarStyle {
  bg: string;
  color: string;
}

interface ContactDetails {
  contactPerson: string;
  position: string;
  contactEmail: string;
  contactPhone: string;
}

/** Decorative avatar colors cycled per member, purely for visual variety. */
const MEMBER_AVATAR_COLORS: AvatarStyle[] = [
  { bg: '#dbeafe', color: '#1d4ed8' },
  { bg: '#fce7f3', color: '#be185d' },
  { bg: '#ede9fe', color: '#6d28d9' },
  { bg: '#fef3c7', color: '#b45309' },
  { bg: '#d1fae5', color: '#047857' },
];

const TYPE_ICON: Record<CommunicationType, string> = {
  MEETING: 'pi-users',
  CALL: 'pi-phone',
  MESSAGE: 'pi-comment',
};

/** Position marking the entity contact we deal with, matched case-insensitively. */
const BUSINESS_PARTNER_POSITION = 'business partner';

const ENTITY_TYPE_LABEL: Record<BusinessEntityType, string> = {
  PARTNER: 'Partner',
  CLIENT: 'Client',
  END_USER: 'End User',
};

@Component({
  selector: 'app-communication-create-modal',
  imports: [ReactiveFormsModule, FormsModule, Modal, ModalFooter],
  templateUrl: './communication-create-modal.html',
  styleUrl: './communication-create-modal.scss',
})
export class CommunicationCreateModal implements OnInit {
  @Input() users: User[] = [];
  @Input() businessEntities: BusinessEntity[] = [];
  @Input() groups: Group[] = [];
  @Input() editing: Communication | null = null;
  @Input() defaultDate: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<Communication>();
  @Output() updated = new EventEmitter<Communication>();

  private readonly fb = inject(FormBuilder);
  private readonly communicationsService = inject(CommunicationsService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly types: CommunicationType[] = ['MEETING', 'CALL', 'MESSAGE'];
  readonly entityTypes: BusinessEntityType[] = ['PARTNER', 'CLIENT', 'END_USER'];

  selectedUserId = '';
  selectedAttendeeId = '';
  entitySearch = '';
  entityTypeFilter: BusinessEntityType | '' = '';
  selectedContactId = '';

  /** What we last auto-filled into the contact fields, so manual edits are never overwritten or wiped. */
  private autoFilledContact: ContactDetails | null = null;

  /** The attendee mirrored from the Contact Details pick, so it can be swapped when that pick changes. */
  private contactAttendeeId: string | null = null;

  readonly form = this.fb.group({
    type: ['MEETING' as CommunicationType, [Validators.required]],
    businessEntityId: ['', [Validators.required]],
    scheduledDate: ['', [Validators.required]],
    scheduledTime: ['', [Validators.required]],
    contactPerson: [''],
    position: [''],
    contactEmail: [''],
    contactPhone: [''],
    participantIds: this.fb.control<string[]>([], [Validators.required]),
    entityAttendeeIds: this.fb.control<string[]>([]),
  });

  ngOnInit(): void {
    if (this.editing) {
      const scheduledAt = new Date(this.editing.scheduledAt);
      this.form.setValue({
        type: this.editing.type,
        businessEntityId: this.editing.businessEntity?.id ?? this.editing.businessEntityId ?? '',
        scheduledDate: toDateInputValue(scheduledAt),
        scheduledTime: toTimeInputValue(scheduledAt),
        contactPerson: this.editing.contactPerson ?? '',
        position: this.editing.position ?? '',
        contactEmail: this.editing.contactEmail ?? '',
        contactPhone: this.editing.contactPhone ?? '',
        participantIds: this.editing.participants.map((p) => p.id),
        entityAttendeeIds: (this.editing.entityAttendees ?? []).map((a) => a.id),
      });
      // Treat the saved contact as auto-filled so picking another entity refreshes it.
      this.autoFilledContact = {
        contactPerson: this.editing.contactPerson ?? '',
        position: this.editing.position ?? '',
        contactEmail: this.editing.contactEmail ?? '',
        contactPhone: this.editing.contactPhone ?? '',
      };
      this.selectedContactId =
        this.entityContacts.find((c) => c.name === this.editing?.contactPerson)?.id ?? '';
      this.contactAttendeeId = this.selectedContactId || null;
    } else if (this.defaultDate) {
      this.form.controls.scheduledDate.setValue(this.defaultDate);
    }
  }

  // --- Business entity selection -------------------------------------------

  get selectedEntity(): BusinessEntity | null {
    const id = this.form.controls.businessEntityId.value;
    return this.businessEntities.find((e) => e.id === id) ?? null;
  }

  get filteredEntities(): BusinessEntity[] {
    const term = this.entitySearch.trim().toLowerCase();
    return this.businessEntities.filter((entity) => {
      if (this.entityTypeFilter && entity.type !== this.entityTypeFilter) return false;
      if (!term) return true;
      return (
        entity.name.toLowerCase().includes(term) ||
        (entity.email ?? '').toLowerCase().includes(term) ||
        entity.groups.some((g) => g.name.toLowerCase().includes(term))
      );
    });
  }

  entityTypeLabel(type: BusinessEntityType): string {
    return ENTITY_TYPE_LABEL[type] ?? type;
  }

  selectEntity(entity: BusinessEntity): void {
    this.form.controls.businessEntityId.setValue(entity.id);
    this.entitySearch = '';
    const contact = this.defaultContactFor(entity);
    this.selectedContactId = contact?.id ?? '';
    this.applyContactDetails(this.contactDetailsFor(entity, contact));
    // Only the contact we are meeting joins by default; anyone else is added deliberately.
    this.contactAttendeeId = contact?.id ?? null;
    this.form.controls.entityAttendeeIds.setValue(contact ? [contact.id] : []);
    this.selectedAttendeeId = '';
  }

  clearEntity(): void {
    this.form.controls.businessEntityId.setValue('');
    this.selectedContactId = '';
    this.applyContactDetails({ contactPerson: '', position: '', contactEmail: '', contactPhone: '' });
    this.contactAttendeeId = null;
    this.form.controls.entityAttendeeIds.setValue([]);
    this.selectedAttendeeId = '';
  }

  // --- Contact details ------------------------------------------------------

  /** Contacts saved on the selected entity, offered as ready-made "who we are meeting" options. */
  get entityContacts(): BusinessEntityAttendee[] {
    return this.selectedEntity?.attendees ?? [];
  }

  contactLabel(contact: BusinessEntityAttendee): string {
    return contact.position ? `${contact.name} — ${contact.position}` : contact.name;
  }

  isBusinessPartnerContact(contact: BusinessEntityAttendee): boolean {
    return (contact.position ?? '').trim().toLowerCase() === BUSINESS_PARTNER_POSITION;
  }

  /** The entity's business partner is who we deal with by default; anyone else is a deliberate pick. */
  private defaultContactFor(entity: BusinessEntity): BusinessEntityAttendee | null {
    const contacts = entity.attendees ?? [];
    return contacts.find((c) => this.isBusinessPartnerContact(c)) ?? contacts[0] ?? null;
  }

  onContactChange(): void {
    const entity = this.selectedEntity;
    if (!entity) return;
    const contact = this.entityContacts.find((c) => c.id === this.selectedContactId) ?? null;
    this.applyContactDetails(this.contactDetailsFor(entity, contact));
    this.syncContactAttendee(contact);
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

  /** Writes the auto-filled values, leaving any field the user typed in themselves untouched. */
  private applyContactDetails(details: ContactDetails): void {
    const controls = this.form.controls;
    const current: ContactDetails = {
      contactPerson: controls.contactPerson.value ?? '',
      position: controls.position.value ?? '',
      contactEmail: controls.contactEmail.value ?? '',
      contactPhone: controls.contactPhone.value ?? '',
    };
    const previous = this.autoFilledContact;
    const filled: ContactDetails = { ...current };

    for (const key of Object.keys(details) as (keyof ContactDetails)[]) {
      const isManual = current[key] !== '' && current[key] !== (previous?.[key] ?? '');
      if (isManual) continue;
      controls[key].setValue(details[key]);
      filled[key] = details[key];
    }

    this.autoFilledContact = filled;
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

  /** Follows the Contact Details pick, replacing the previous contact but keeping deliberate additions. */
  private syncContactAttendee(contact: BusinessEntityAttendee | null): void {
    const ids = this.selectedEntityAttendeeIds.filter((id) => id !== this.contactAttendeeId);
    this.contactAttendeeId = contact?.id ?? null;
    if (contact && !ids.includes(contact.id)) ids.push(contact.id);
    this.form.controls.entityAttendeeIds.setValue(ids);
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

  setType(type: CommunicationType): void {
    this.form.controls.type.setValue(type);
  }

  typeIcon(type: CommunicationType): string {
    return TYPE_ICON[type] ?? 'pi-calendar';
  }

  formatType(type: string): string {
    const label = type.replace(/_/g, ' ').toLowerCase();
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  avatarFor(id: string): AvatarStyle {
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
  }

  removeParticipant(userId: string): void {
    this.form.controls.participantIds.setValue(this.selectedIds.filter((id) => id !== userId));
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const {
      type,
      businessEntityId,
      scheduledDate,
      scheduledTime,
      contactPerson,
      position,
      contactEmail,
      contactPhone,
      participantIds,
    } = this.form.getRawValue();
    const payload = {
      type: type!,
      businessEntityId: businessEntityId!,
      scheduledAt: new Date(`${scheduledDate}T${scheduledTime}`).toISOString(),
      // Snapshot of the entity name and type so past communications keep their labels if the entity changes.
      organization: this.selectedEntity?.name ?? null,
      businessPartnerType: this.selectedEntity?.type ?? null,
      contactPerson: contactPerson || null,
      position: position || null,
      contactEmail: contactEmail || null,
      contactPhone: contactPhone || null,
      participantIds: participantIds!,
      // Resolved against the entity's current attendees so removed ones are never sent.
      entityAttendeeIds: this.selectedEntityAttendees.map((a) => a.id),
    };

    const request = this.editing
      ? this.communicationsService.update(this.editing.id, payload)
      : this.communicationsService.create(payload);

    request.subscribe({
      next: (communication) => {
        this.saving.set(false);
        if (this.editing) {
          this.updated.emit(communication);
        } else {
          this.created.emit(communication);
        }
      },
      error: () => {
        this.errorMessage.set(`Failed to ${this.editing ? 'save changes to' : 'schedule'} communication.`);
        this.saving.set(false);
      },
    });
  }

  close(): void {
    this.closed.emit();
  }
}
