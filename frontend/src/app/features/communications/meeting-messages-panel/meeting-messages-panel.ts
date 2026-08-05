import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { AuthService } from '../../../core/services/auth.service';
import { Communication } from '../../../core/models/communication.model';
import { MeetingMessage, MilestoneKind } from '../../../core/models/meeting-message.model';

@Component({
  selector: 'app-meeting-messages-panel',
  imports: [FormsModule, DatePipe],
  templateUrl: './meeting-messages-panel.html',
  styleUrl: './meeting-messages-panel.scss',
})
export class MeetingMessagesPanel implements OnChanges {
  @Input({ required: true }) communication!: Communication;

  private readonly messagesService = inject(MeetingMessagesService);
  private readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly messages = signal<MeetingMessage[]>([]);
  readonly addingMilestone = signal(false);

  milestoneKindDraft: MilestoneKind = 'ACHIEVEMENT';
  bodyDraft = '';

  readonly milestoneKinds: { value: MilestoneKind; label: string }[] = [
    { value: 'ACHIEVEMENT', label: 'Achievement' },
    { value: 'OPPORTUNITY', label: 'Opportunity' },
    { value: 'OTHER', label: 'Other' },
  ];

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
        this.errorMessage.set("Couldn't load messages.");
        this.loading.set(false);
      },
    });
  }

  get isAdmin(): boolean {
    return this.auth.isAdmin();
  }

  triggerLabel(trigger: MeetingMessage['trigger'], milestoneKind?: MilestoneKind | null): string {
    if (trigger === 'MILESTONE') {
      const kind = this.milestoneKinds.find((k) => k.value === milestoneKind);
      return kind ? `Milestone · ${kind.label}` : 'Milestone';
    }
    return trigger === 'BEFORE' ? 'Before meeting' : 'After meeting';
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
      this.errorMessage.set('Add a message before saving.');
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
          this.errorMessage.set("Couldn't save the milestone message — try again.");
          this.saving.set(false);
        },
      });
  }

  deleteMessage(message: MeetingMessage): void {
    this.messagesService.deleteMessage(this.communication.id, message.id).subscribe({
      next: () => this.messages.update((list) => list.filter((m) => m.id !== message.id)),
      error: () => this.errorMessage.set("Couldn't delete that message."),
    });
  }
}
