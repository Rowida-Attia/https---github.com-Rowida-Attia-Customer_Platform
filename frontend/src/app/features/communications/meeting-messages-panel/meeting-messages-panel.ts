import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { AuthService } from '../../../core/services/auth.service';
import { LocaleService } from '../../../core/services/locale.service';
import { Communication } from '../../../core/models/communication.model';
import { MeetingMessage, MilestoneKind } from '../../../core/models/meeting-message.model';

@Component({
  selector: 'app-meeting-messages-panel',
  imports: [FormsModule, DatePipe, TranslateModule],
  templateUrl: './meeting-messages-panel.html',
  styleUrl: './meeting-messages-panel.scss',
})
export class MeetingMessagesPanel implements OnChanges {
  @Input({ required: true }) communication!: Communication;

  private readonly messagesService = inject(MeetingMessagesService);
  private readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly messages = signal<MeetingMessage[]>([]);
  readonly addingMilestone = signal(false);

  milestoneKindDraft: MilestoneKind = 'ACHIEVEMENT';
  bodyDraft = '';

  readonly milestoneKinds: MilestoneKind[] = ['ACHIEVEMENT', 'OPPORTUNITY', 'OTHER'];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['communication']) {
      this.addingMilestone.set(false);
      this.load();
    }
  }

  private load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.messagesService.listMessages(this.communication.id).subscribe({
      next: (messages) => {
        this.messages.set(messages);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.communications.messagesLoadFailed');
        this.loading.set(false);
      },
    });
  }

  get isAdmin(): boolean {
    return this.auth.isAdmin();
  }

  /** ngx-translate key for the message trigger / milestone kind badge. */
  triggerLabelKey(trigger: MeetingMessage['trigger'], milestoneKind?: MilestoneKind | null): string {
    if (trigger === 'MILESTONE') {
      return milestoneKind
        ? `presentation.milestoneKind.${milestoneKind}`
        : 'presentation.milestoneKind.OTHER';
    }
    return trigger === 'BEFORE'
      ? 'communications.messages.beforeMeeting'
      : 'communications.messages.afterMeeting';
  }

  milestoneKindLabelKey(kind: MilestoneKind): string {
    return `presentation.milestoneKind.${kind}`;
  }

  isVisible(message: MeetingMessage): boolean {
    return new Date(message.visibleAt).getTime() <= Date.now();
  }

  startMilestone(): void {
    this.bodyDraft = '';
    this.milestoneKindDraft = 'ACHIEVEMENT';
    this.errorMessage.set(null);
    this.addingMilestone.set(true);
  }

  cancelMilestone(): void {
    this.addingMilestone.set(false);
  }

  saveMilestone(): void {
    if (!this.bodyDraft.trim()) {
      this.errorMessage.set('errors.communications.messagesBodyRequired');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.messagesService
      .addMilestone(this.communication.id, { milestoneKind: this.milestoneKindDraft, body: this.bodyDraft.trim() })
      .subscribe({
        next: (message) => {
          this.messages.update((list) => [message, ...list]);
          this.saving.set(false);
          this.addingMilestone.set(false);
        },
        error: () => {
          this.errorMessage.set('errors.communications.messagesSaveFailed');
          this.saving.set(false);
        },
      });
  }

  deleteMessage(message: MeetingMessage): void {
    this.messagesService.deleteMessage(this.communication.id, message.id).subscribe({
      next: () => this.messages.update((list) => list.filter((m) => m.id !== message.id)),
      error: () => this.errorMessage.set('errors.communications.messagesDeleteFailed'),
    });
  }
}
