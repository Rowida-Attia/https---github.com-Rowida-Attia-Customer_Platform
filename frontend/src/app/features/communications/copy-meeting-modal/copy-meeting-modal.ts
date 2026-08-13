import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { Communication } from '../../../core/models/communication.model';
import { CommunicationsService } from '../../../core/services/communications.service';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

@Component({
  selector: 'app-copy-meeting-modal',
  imports: [FormsModule, TranslateModule, Modal, ModalFooter],
  templateUrl: './copy-meeting-modal.html',
})
export class CopyMeetingModal {
  @Input({ required: true }) source!: Communication;
  @Output() closed = new EventEmitter<void>();
  @Output() copied = new EventEmitter<Communication>();

  private readonly communicationsService = inject(CommunicationsService);

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  scheduledAtDraft = '';

  constructor() {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.scheduledAtDraft = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  submit(): void {
    if (!this.scheduledAtDraft) {
      this.errorMessage.set('communications.copy.scheduleRequired');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.communicationsService
      .copy(this.source.id, new Date(this.scheduledAtDraft).toISOString())
      .subscribe({
        next: (created) => {
          this.saving.set(false);
          this.copied.emit(created);
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(
            typeof err.error?.message === 'string'
              ? err.error.message
              : 'errors.communications.copyFailed',
          );
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
