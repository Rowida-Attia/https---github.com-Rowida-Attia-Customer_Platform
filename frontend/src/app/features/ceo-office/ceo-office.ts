import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CeoInboxTask, CeoOfficeService } from '../../core/services/ceo-office.service';
import { CommunicationsService } from '../../core/services/communications.service';
import { LocaleService } from '../../core/services/locale.service';
import { Communication } from '../../core/models/communication.model';
import { CommunicationDetailModal } from '../communications/communication-detail-modal/communication-detail-modal';

@Component({
  selector: 'app-ceo-office',
  imports: [DatePipe, TranslateModule, CommunicationDetailModal],
  templateUrl: './ceo-office.html',
  styleUrl: './ceo-office.scss',
})
export class CeoOffice implements OnInit {
  private readonly ceoOffice = inject(CeoOfficeService);
  private readonly communicationsService = inject(CommunicationsService);
  readonly locale = inject(LocaleService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly inbox = signal<CeoInboxTask[]>([]);
  readonly viewingMeeting = signal<Communication | null>(null);
  readonly wrapUpTaskId = signal<string | null>(null);

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.ceoOffice.inbox().subscribe({
      next: (tasks) => {
        this.inbox.set(tasks);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.ceoOffice.loadFailed');
        this.loading.set(false);
      },
    });
  }

  open(task: CeoInboxTask): void {
    const communicationId = task.communicationId ?? task.communication?.id;
    if (!communicationId) {
      this.errorMessage.set('errors.tasks.meetingLoadFailed');
      return;
    }
    this.communicationsService.getById(communicationId).subscribe({
      next: (communication) => {
        this.wrapUpTaskId.set(task.id);
        this.viewingMeeting.set(communication);
      },
      error: () => this.errorMessage.set('errors.tasks.meetingLoadFailed'),
    });
  }

  closeMeeting(): void {
    this.viewingMeeting.set(null);
    this.wrapUpTaskId.set(null);
  }

  onWrapUpSaved(): void {
    this.closeMeeting();
    this.refresh();
  }

  meetingLabel(task: CeoInboxTask): string | null {
    const c = task.communication;
    return c?.businessEntity?.name || c?.organization || task.businessEntity?.name || null;
  }
}
