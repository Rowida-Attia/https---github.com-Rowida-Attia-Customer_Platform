import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommunicationsService } from '../../../core/services/communications.service';
import { Communication, CommunicationType } from '../../../core/models/communication.model';
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { User } from '../../../core/models/user.model';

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

const ENTITY_TYPE_LABEL: Record<BusinessEntityType, string> = {
  PARTNER: 'Partner',
  CLIENT: 'Client',
  END_USER: 'End User',
};

@Component({
  selector: 'app-communication-create-modal',
  imports: [ReactiveFormsModule, FormsModule],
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
  entitySearch = '';
  entityTypeFilter: BusinessEntityType | '' = '';

  /** Participants added automatically from the entity's groups, so they can be swapped out on entity change. */
  private autoAddedIds = new Set<string>();

  readonly form = this.fb.group({
    type: ['MEETING' as CommunicationType, [Validators.required]],
    businessEntityId: ['', [Validators.required]],
    scheduledDate: ['', [Validators.required]],
    scheduledTime: ['', [Validators.required]],
    contactPerson: [''],
    position: [''],
    contactEmail: [''],
    businessPartnerType: ['' as BusinessEntityType | ''],
    contactPhone: [''],
    participantIds: this.fb.control<string[]>([], [Validators.required]),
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
        businessPartnerType: this.editing.businessPartnerType ?? '',
        contactPhone: this.editing.contactPhone ?? '',
        participantIds: this.editing.participants.map((p) => p.id),
      });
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
    this.form.controls.contactEmail.setValue(entity.email ?? '');
    this.form.controls.contactPhone.setValue(entity.phone ?? '');
    this.form.controls.businessPartnerType.setValue(entity.type);
    this.syncEntityTeam(entity);
  }

  clearEntity(): void {
    this.form.controls.businessEntityId.setValue('');
    this.removeAutoAdded();
  }

  /** Members of the groups this entity is assigned to — our default attendees for it. */
  private entityTeamIds(entity: BusinessEntity): string[] {
    const entityGroupIds = new Set(entity.groups.map((g) => g.id));
    const ids = new Set<string>();
    for (const group of this.groups) {
      if (!entityGroupIds.has(group.id)) continue;
      for (const member of group.members) ids.add(member.id);
    }
    return [...ids];
  }

  /** Swaps the previous entity's auto-added attendees for the new entity's, keeping manual picks. */
  private syncEntityTeam(entity: BusinessEntity): void {
    const manualIds = this.selectedIds.filter((id) => !this.autoAddedIds.has(id));
    const teamIds = this.entityTeamIds(entity).filter((id) => this.users.some((u) => u.id === id));
    this.autoAddedIds = new Set(teamIds.filter((id) => !manualIds.includes(id)));
    this.form.controls.participantIds.setValue([...manualIds, ...this.autoAddedIds]);
  }

  private removeAutoAdded(): void {
    this.form.controls.participantIds.setValue(this.selectedIds.filter((id) => !this.autoAddedIds.has(id)));
    this.autoAddedIds.clear();
  }

  isAutoAdded(userId: string): boolean {
    return this.autoAddedIds.has(userId);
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

  memberAvatar(user: User): AvatarStyle {
    return MEMBER_AVATAR_COLORS[this.hashCode(user.id) % MEMBER_AVATAR_COLORS.length];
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
    this.autoAddedIds.delete(this.selectedUserId);
    this.form.controls.participantIds.setValue([...this.selectedIds, this.selectedUserId]);
    this.selectedUserId = '';
  }

  removeParticipant(userId: string): void {
    this.autoAddedIds.delete(userId);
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
      businessPartnerType,
      contactPhone,
      participantIds,
    } = this.form.getRawValue();
    const payload = {
      type: type!,
      businessEntityId: businessEntityId!,
      scheduledAt: new Date(`${scheduledDate}T${scheduledTime}`).toISOString(),
      // Snapshot of the entity name so past communications keep their label if the entity is renamed.
      organization: this.selectedEntity?.name ?? null,
      contactPerson: contactPerson || null,
      position: position || null,
      contactEmail: contactEmail || null,
      contactPhone: contactPhone || null,
      businessPartnerType: businessPartnerType || null,
      participantIds: participantIds!,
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
