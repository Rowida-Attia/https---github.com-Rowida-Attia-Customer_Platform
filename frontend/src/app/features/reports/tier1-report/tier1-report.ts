import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { DashboardService } from '../../../core/services/dashboard.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { LocaleService } from '../../../core/services/locale.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import {
  previousSnapshot,
  summarizeAudit,
  translateAuditSummary,
} from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit } from '../../../core/models/business-entity.model';
import { classificationLabel } from '../../business-entities/entity-presentation.util';

@Component({
  selector: 'app-tier1-report',
  imports: [DatePipe, RouterLink, TranslateModule],
  templateUrl: './tier1-report.html',
  styleUrl: './tier1-report.scss',
})
export class Tier1Report implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly translate = inject(TranslateService);
  readonly locale = inject(LocaleService);

  readonly cards = signal<SummaryCard[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly generatedAt = new Date();

  ngOnInit(): void {
    this.dashboardService.getTier1Cards().subscribe({
      next: (tier1) => {
        if (tier1.length === 0) {
          this.cards.set([]);
          this.loading.set(false);
          return;
        }
        forkJoin(tier1.map((t) => this.entitiesService.getSummaryCard(t.entity.id))).subscribe({
          next: (summaries) => {
            this.cards.set(summaries);
            this.loading.set(false);
          },
          error: () => {
            this.errorMessage.set('errors.reports.tier1PartialFailed');
            this.loading.set(false);
          },
        });
      },
      error: () => {
        this.errorMessage.set('errors.reports.tier1LoadFailed');
        this.loading.set(false);
      },
    });
  }

  classificationLabel(classification: string): string {
    return classificationLabel(classification);
  }

  describeAudit(summary: SummaryCard, audit: BusinessEntityAudit): string {
    this.locale.locale();
    return translateAuditSummary(
      summarizeAudit(audit, previousSnapshot(audit, summary.recentAudits)),
      this.translate,
    );
  }

  print(): void {
    window.print();
  }
}
