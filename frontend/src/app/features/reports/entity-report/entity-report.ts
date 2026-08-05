import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import { previousSnapshot, summarizeAudit } from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-entity-report',
  imports: [DatePipe, RouterLink],
  templateUrl: './entity-report.html',
  styleUrl: './entity-report.scss',
})
export class EntityReport implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly summary = signal<SummaryCard | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly generatedAt = new Date();

  ngOnInit(): void {
    const entityId = this.route.snapshot.params['id'];
    this.entitiesService.getSummaryCard(entityId).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set("Couldn't load this business entity's snapshot.");
        this.loading.set(false);
      },
    });
  }

  describeAudit(audit: BusinessEntityAudit): string {
    const list = this.summary()?.recentAudits ?? [];
    return summarizeAudit(audit, previousSnapshot(audit, list));
  }

  print(): void {
    window.print();
  }
}
