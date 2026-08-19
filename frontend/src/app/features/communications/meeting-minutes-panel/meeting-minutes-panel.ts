import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Communication } from '../../../core/models/communication.model';
import { MeetingMinute } from '../../../core/models/meeting-message.model';
import { formatNarrativeToHtml } from '../../../core/utils/narrative-rich-text.util';
import { RichTextEditor } from '../../../shared/components/rich-text-editor/rich-text-editor';

@Component({
  selector: 'app-meeting-minutes-panel',
  imports: [FormsModule, DatePipe, TranslateModule, RichTextEditor],
  templateUrl: './meeting-minutes-panel.html',
  styleUrl: './meeting-minutes-panel.scss',
})
export class MeetingMinutesPanel implements OnChanges {
  @Input({ required: true }) communication!: Communication;
  /** When true, keep the editors open and let a parent Save persist the drafts. */
  @Input() draftMode = false;
  /** Section heading. Dashboard upcoming uses the agenda label. */
  @Input() headingKey = 'communications.minutes.title';

  private readonly messagesService = inject(MeetingMessagesService);
  private readonly auth = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);
  readonly locale = inject(LocaleService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly minute = signal<MeetingMinute | null>(null);
  readonly editing = signal(false);

  summaryDraft = '';
  decisionsDraft = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['communication']) {
      this.editing.set(false);
      this.load();
    }
  }

  private load(): void {
    if (this.communication.type !== 'MEETING') {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.errorMessage.set(null);
    this.messagesService.getMinute(this.communication.id).subscribe({
      next: (minute) => {
        this.minute.set(minute);
        this.loading.set(false);
        if (this.draftMode) this.startEdit();
      },
      error: () => {
        this.errorMessage.set('errors.communications.minutesLoadFailed');
        this.loading.set(false);
        if (this.draftMode) this.startEdit();
      },
    });
  }

  get canEdit(): boolean {
    if (this.auth.isAdmin() || this.auth.isCeo()) return true;
    const userId = this.auth.currentUser()?.id;
    return this.communication.participants.some((p) => p.id === userId);
  }

  richHtml(markup: string | null | undefined): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(formatNarrativeToHtml(markup ?? ''));
  }

  startEdit(): void {
    const existing = this.minute();
    this.summaryDraft = existing?.summary ?? '';
    this.decisionsDraft = existing?.decisions ?? '';
    this.errorMessage.set(null);
    this.editing.set(true);
  }

  cancelEdit(): void {
    this.editing.set(false);
  }

  save(): void {
    if (!this.summaryDraft.trim()) {
      this.errorMessage.set('errors.communications.minutesSummaryRequired');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.messagesService
      .saveMinute(this.communication.id, {
        summary: this.summaryDraft.trim(),
        decisions: this.decisionsDraft.trim() || null,
      })
      .subscribe({
        next: (minute) => {
          this.minute.set(minute);
          this.saving.set(false);
          this.editing.set(false);
        },
        error: () => {
          this.errorMessage.set('errors.communications.minutesSaveFailed');
          this.saving.set(false);
        },
      });
  }
}
