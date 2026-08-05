import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { DashboardService } from '../../../core/services/dashboard.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import { previousSnapshot, summarizeAudit } from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-tier1-report',
  imports: [DatePipe, RouterLink],
  templateUrl: './tier1-report.html',
  styleUrl: './tier1-report.scss',
})
export class Tier1Report implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly entitiesService = inject(BusinessEntitiesService);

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
            this.errorMessage.set("Couldn't load every Tier 1 snapshot.");
            this.loading.set(false);
          },
        });
      },
      error: () => {
        this.errorMessage.set("Couldn't load Tier 1 accounts.");
        this.loading.set(false);
      },
    });
  }

  describeAudit(summary: SummaryCard, audit: BusinessEntityAudit): string {
    return summarizeAudit(audit, previousSnapshot(audit, summary.recentAudits));
  }

  print(): void {
    window.print();
  }
}
