import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { BusinessEntityAttendee } from '../../../core/models/business-entity.model';
import {
  ATTENDEE_EMAIL_VALIDATORS,
  findDuplicateAttendee,
  toAttendeePayload,
} from '../../../core/utils/attendee-form.util';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

@Component({
  selector: 'app-business-entity-attendees',
  imports: [ReactiveFormsModule, ConfirmDialog, Modal, ModalFooter],
  templateUrl: './business-entity-attendees.html',
  styleUrl: './business-entity-attendees.scss',
})
export class BusinessEntityAttendees implements OnInit {
  @Input({ required: true }) entityId!: string;
  @Input() canEdit = false;

  private readonly fb = inject(FormBuilder);
  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly attendees = signal<BusinessEntityAttendee[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  /** Null while adding a new attendee; holds the attendee id while editing an existing one. */
  readonly editingId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly attendeePendingDelete = signal<BusinessEntityAttendee | null>(null);

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    position: [''],
    email: ['', ATTENDEE_EMAIL_VALIDATORS],
    phone: [''],
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.entitiesService.listAttendees(this.entityId).subscribe({
      next: (attendees) => {
        this.attendees.set(attendees);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load attendees.');
        this.loading.set(false);
      },
    });
  }

  startAdd(): void {
    this.errorMessage.set(null);
    this.editingId.set(null);
    this.form.reset({ name: '', position: '', email: '', phone: '' });
    this.formOpen.set(true);
  }

  startEdit(attendee: BusinessEntityAttendee): void {
    this.errorMessage.set(null);
    this.editingId.set(attendee.id);
    this.form.reset({
      name: attendee.name,
      position: attendee.position || '',
      email: attendee.email || '',
      phone: attendee.phone || '',
    });
    this.formOpen.set(true);
  }

  cancel(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
    this.errorMessage.set(null);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.errorMessage.set(null);

    const payload = toAttendeePayload(this.form.getRawValue());
    const editingId = this.editingId();
    const duplicate = findDuplicateAttendee(this.attendees(), payload.name, payload.email ?? null, editingId ?? undefined);
    if (duplicate) {
      this.errorMessage.set(`${payload.name} is already an attendee of this business entity.`);
      return;
    }

    this.saving.set(true);
    const request = editingId
      ? this.entitiesService.updateAttendee(this.entityId, editingId, payload)
      : this.entitiesService.createAttendee(this.entityId, payload);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.cancel();
        this.refresh();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(this.messageFor(err, 'Failed to save attendee.'));
      },
    });
  }

  askRemove(attendee: BusinessEntityAttendee): void {
    this.attendeePendingDelete.set(attendee);
  }

  cancelRemove(): void {
    this.attendeePendingDelete.set(null);
  }

  remove(attendee: BusinessEntityAttendee): void {
    this.errorMessage.set(null);
    this.entitiesService.deleteAttendee(this.entityId, attendee.id).subscribe({
      next: () => {
        this.attendeePendingDelete.set(null);
        if (this.editingId() === attendee.id) this.cancel();
        this.refresh();
      },
      error: (err) => {
        this.attendeePendingDelete.set(null);
        this.errorMessage.set(this.messageFor(err, 'Failed to delete attendee.'));
      },
    });
  }

  private messageFor(err: { status?: number }, fallback: string): string {
    return err.status === 403
      ? 'You are not a member of a group assigned to this business entity.'
      : fallback;
  }
}
