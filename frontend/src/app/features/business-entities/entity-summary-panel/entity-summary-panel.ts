import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import { previousSnapshot, summarizeAudit } from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-entity-summary-panel',
  imports: [DatePipe, RouterLink],
  templateUrl: './entity-summary-panel.html',
  styleUrl: './entity-summary-panel.scss',
})
export class EntitySummaryPanel implements OnChanges {
  @Input({ required: true }) entityId!: string;

  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly summary = signal<SummaryCard | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['entityId']) {
      this.load();
    }
  }

  private load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.entitiesService.getSummaryCard(this.entityId).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set("Couldn't load the summary card.");
        this.loading.set(false);
      },
    });
  }

  describeAudit(audit: BusinessEntityAudit): string {
    const list = this.summary()?.recentAudits ?? [];
    return summarizeAudit(audit, previousSnapshot(audit, list));
  }
}
