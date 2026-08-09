import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { DashboardService } from '../../core/services/dashboard.service';
import { CommunicationsService } from '../../core/services/communications.service';
import { DashboardSummary, IncompleteEntitySummary } from '../../core/models/dashboard.model';
import { Communication } from '../../core/models/communication.model';
import { AuthService } from '../../core/services/auth.service';
import { previousSnapshot, summarizeAudit } from '../../core/utils/audit-summary.util';
import {
  communicationTypeIcon,
  communicationTypeLabel,
} from '../../core/utils/communication-presentation.util';
import { GrowthSatisfactionWidget } from './growth-satisfaction-widget/growth-satisfaction-widget';
import { Tier1CardsWidget } from './tier1-cards-widget/tier1-cards-widget';
import { MyTasksWidget } from './my-tasks-widget/my-tasks-widget';
import { CommunicationDetailModal } from '../communications/communication-detail-modal/communication-detail-modal';

interface ActivityItem {
  id: string;
  summary: string;
  entityId: string;
  entityName: string;
  changedBy: string;
  timestamp: string;
}

const METRIC_FIELD_COUNT = 6;
const ACTIVITY_PAGE_SIZE = 10;
const ACTIVITY_EXPANDED_TAKE = 40;

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    DatePipe,
    GrowthSatisfactionWidget,
    Tier1CardsWidget,
    MyTasksWidget,
    CommunicationDetailModal,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly communicationsService = inject(CommunicationsService);
  readonly auth = inject(AuthService);

  readonly summary = signal<DashboardSummary | null>(null);
  /** Same records as the Communications page — Upcoming/Overdue are derived from this. */
  readonly communications = signal<Communication[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingMoreActivity = signal(false);
  readonly selectedCommunication = signal<Communication | null>(null);

  readonly upcoming = computed(() => {
    const now = Date.now();
    return this.communications()
      .filter((c) => c.status === 'SCHEDULED' && new Date(c.scheduledAt).getTime() >= now)
      .slice()
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });
  readonly overdue = computed(() => {
    const now = Date.now();
    return this.communications()
      .filter((c) => c.status === 'SCHEDULED' && new Date(c.scheduledAt).getTime() < now)
      .slice()
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });
  readonly incomplete = computed(() => this.summary()?.incompleteEntities ?? []);
  readonly attentionCount = computed(() => this.overdue().length + this.incomplete().length);

  readonly isFirstRun = computed(() => {
    const s = this.summary();
    if (!s) return false;
    return s.entityTotalCount === 0 && s.communicationTotalCount === 0;
  });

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

  readonly activityHasMore = computed(() => this.summary()?.activityHasMore ?? false);

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      summary: this.dashboardService.getSummary({ activityTake: ACTIVITY_PAGE_SIZE }),
      communications: this.communicationsService.list(),
    }).subscribe({
      next: ({ summary, communications }) => {
        this.summary.set(summary);
        this.communications.set(communications);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set("Couldn't load the dashboard. Check your connection and try again.");
        this.loading.set(false);
      },
    });
  }

  loadMoreActivity(): void {
    this.loadingMoreActivity.set(true);
    this.dashboardService.getSummary({ activityTake: ACTIVITY_EXPANDED_TAKE }).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loadingMoreActivity.set(false);
      },
      error: () => {
        // Keep the loaded dashboard visible; only the "Show more" control failed.
        this.loadingMoreActivity.set(false);
      },
    });
  }

  openCommunicationDetail(communication: Communication): void {
    this.selectedCommunication.set(communication);
  }

  closeCommunicationDetail(): void {
    this.selectedCommunication.set(null);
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

  missingSummary(entity: IncompleteEntitySummary): string {
    if (entity.missing.length === METRIC_FIELD_COUNT) return 'No metrics recorded yet';
    return `Missing ${entity.missing.join(', ')}`;
  }

  meetingQueryParams(communication: Communication): { date: string; highlight: string } {
    return { date: communication.scheduledAt, highlight: communication.id };
  }
}
