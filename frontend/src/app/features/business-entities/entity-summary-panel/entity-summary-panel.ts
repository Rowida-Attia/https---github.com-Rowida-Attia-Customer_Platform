import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { LocaleService } from '../../../core/services/locale.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import {
  previousSnapshot,
  summarizeAudit,
  translateAuditSummary,
} from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-entity-summary-panel',
  imports: [DatePipe, RouterLink, TranslateModule],
  templateUrl: './entity-summary-panel.html',
  styleUrl: './entity-summary-panel.scss',
})
export class EntitySummaryPanel implements OnChanges {
  @Input({ required: true }) entityId!: string;

  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly translate = inject(TranslateService);
  readonly locale = inject(LocaleService);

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
        this.errorMessage.set('errors.entities.summaryLoadFailed');
        this.loading.set(false);
      },
    });
  }

  describeAudit(audit: BusinessEntityAudit): string {
    this.locale.locale();
    const list = this.summary()?.recentAudits ?? [];
    return translateAuditSummary(
      summarizeAudit(audit, previousSnapshot(audit, list)),
      this.translate,
    );
  }

  communicationTypeLabel(type: string): string {
    return `presentation.communicationType.${type}`;
  }
}
