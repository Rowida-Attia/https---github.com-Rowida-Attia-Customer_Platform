import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { LocaleService } from '../../../core/services/locale.service';
import { SummaryCard } from '../../../core/models/summary-card.model';
import {
  previousSnapshot,
  summarizeAudit,
  translateAuditSummary,
} from '../../../core/utils/audit-summary.util';
import { BusinessEntityAudit, BusinessEntityType } from '../../../core/models/business-entity.model';
import { CommunicationType } from '../../../core/models/communication.model';
import { classificationLabel } from '../../business-entities/entity-presentation.util';

@Component({
  selector: 'app-entity-report',
  imports: [DatePipe, RouterLink, TranslateModule],
  templateUrl: './entity-report.html',
  styleUrl: './entity-report.scss',
})
export class EntityReport implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly translate = inject(TranslateService);
  readonly locale = inject(LocaleService);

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
        this.errorMessage.set('errors.reports.entityLoadFailed');
        this.loading.set(false);
      },
    });
  }

  classificationLabel(classification: string): string {
    return classificationLabel(classification);
  }

  entityTypeLabel(type: BusinessEntityType): string {
    return `presentation.entityType.${type}`;
  }

  communicationTypeLabel(type: CommunicationType | string): string {
    return `presentation.communicationType.${type}`;
  }

  describeAudit(audit: BusinessEntityAudit): string {
    this.locale.locale();
    const list = this.summary()?.recentAudits ?? [];
    return translateAuditSummary(
      summarizeAudit(audit, previousSnapshot(audit, list)),
      this.translate,
    );
  }

  print(): void {
    window.print();
  }
}
