import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CeoInboxTask, CeoOfficeService } from '../../core/services/ceo-office.service';
import { LocaleService } from '../../core/services/locale.service';
import { UpdateMeetingDetailsModal } from './update-meeting-details-modal/update-meeting-details-modal';

@Component({
  selector: 'app-ceo-office',
  imports: [DatePipe, TranslateModule, UpdateMeetingDetailsModal],
  templateUrl: './ceo-office.html',
  styleUrl: './ceo-office.scss',
})
export class CeoOffice implements OnInit {
  private readonly ceoOffice = inject(CeoOfficeService);
  readonly locale = inject(LocaleService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly inbox = signal<CeoInboxTask[]>([]);
  readonly selected = signal<CeoInboxTask | null>(null);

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
        const selectedId = this.selected()?.id;
        if (selectedId) {
          // Prefer the refreshed inbox row, but keep the open modal if the
          // follow-up left the inbox after meeting COMPLETED/CANCELLED.
          const refreshed = tasks.find((t) => t.id === selectedId);
          if (refreshed) this.selected.set(refreshed);
        }
      },
      error: () => {
        this.errorMessage.set('errors.ceoOffice.loadFailed');
        this.loading.set(false);
      },
    });
  }

  open(task: CeoInboxTask): void {
    this.selected.set(task);
  }

  closeDetail(): void {
    this.selected.set(null);
  }

  onUpdated(): void {
    this.refresh();
  }

  meetingLabel(task: CeoInboxTask): string | null {
    const c = task.communication;
    return c?.businessEntity?.name || c?.organization || task.businessEntity?.name || null;
  }
}
