import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { DashboardService } from '../../core/services/dashboard.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { CommunicationsService } from '../../core/services/communications.service';
import { DashboardSummary } from '../../core/models/dashboard.model';
import { BusinessEntity } from '../../core/models/business-entity.model';
import { Communication } from '../../core/models/communication.model';
import { AuthService } from '../../core/services/auth.service';
import { previousSnapshot, summarizeAudit } from '../../core/utils/audit-summary.util';
import {
  communicationTypeIcon,
  communicationTypeLabel,
} from '../../core/utils/communication-presentation.util';

interface ActivityItem {
  id: string;
  summary: string;
  entityId: string;
  entityName: string;
  changedBy: string;
  timestamp: string;
}

/** A business entity whose scoring inputs are still blank, so it can't be classified. */
interface IncompleteEntity {
  id: string;
  name: string;
  missing: string[];
}

const METRIC_LABELS: { key: keyof BusinessEntity; label: string }[] = [
  { key: 'totalRevenue', label: 'Total Revenue' },
  { key: 'successfulOpportunityRate', label: 'Successful Opportunity Rate' },
  { key: 'partnershipDurationMonths', label: 'Partnership Duration' },
  { key: 'strategicAlignment', label: 'Strategic Alignment' },
  { key: 'customerBudgetSize', label: 'Customer Budget Size' },
  { key: 'points', label: 'Points' },
];

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DatePipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly communicationsService = inject(CommunicationsService);
  readonly auth = inject(AuthService);

  readonly summary = signal<DashboardSummary | null>(null);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly communications = signal<Communication[]>([]);
  readonly loading = signal(true);

  readonly upcoming = computed(() => this.summary()?.upcomingCommunications ?? []);

  readonly activity = computed<ActivityItem[]>(() => {
    const audits = this.summary()?.recentAudits ?? [];
    return audits.map((audit) => {
      const sameEntity = audits.filter((other) => other.businessEntity.id === audit.businessEntity.id);
      return {
        id: audit.id,
        summary: summarizeAudit(audit, previousSnapshot(audit, sameEntity)),
        entityId: audit.businessEntity.id,
        entityName: audit.businessEntity.name,
        changedBy: audit.changedBy.name,
        timestamp: audit.timestamp,
      };
    });
  });

  /** Scheduled meetings whose time has passed: nobody closed them out as done or cancelled. */
  readonly overdue = computed(() => {
    const now = Date.now();
    return this.communications()
      .filter((c) => c.status === 'SCHEDULED' && new Date(c.scheduledAt).getTime() < now)
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });

  readonly incomplete = computed<IncompleteEntity[]>(() =>
    this.entities()
      .map((entity) => ({
        id: entity.id,
        name: entity.name,
        missing: METRIC_LABELS.filter(({ key }) => entity[key] === null || entity[key] === undefined).map(
          ({ label }) => label,
        ),
      }))
      .filter((entity) => entity.missing.length > 0),
  );

  readonly attentionCount = computed(() => this.overdue().length + this.incomplete().length);

  ngOnInit(): void {
    forkJoin({
      summary: this.dashboardService.getSummary(),
      entities: this.entitiesService.list(),
      communications: this.communicationsService.list(),
    }).subscribe({
      next: ({ summary, entities, communications }) => {
        this.summary.set(summary);
        this.entities.set(entities);
        this.communications.set(communications);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  typeCount(type: string): number {
    return this.summary()?.businessEntitiesByType.find((row) => row.type === type)?.count ?? 0;
  }

  typeIcon(communication: Communication): string {
    return communicationTypeIcon(communication.type);
  }

  typeLabel(communication: Communication): string {
    return communicationTypeLabel(communication.type);
  }

  counterpart(communication: Communication): string {
    return communication.businessEntity?.name || communication.organization || 'No business entity';
  }

  participantNames(communication: Communication): string {
    const names = communication.participants.map((p) => p.name);
    if (names.length === 0) return 'No participants yet';
    if (names.length <= 2) return names.join(' and ');
    return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  }

  missingSummary(entity: IncompleteEntity): string {
    if (entity.missing.length === METRIC_LABELS.length) return 'No metrics recorded yet';
    return `Missing ${entity.missing.join(', ')}`;
  }
}
