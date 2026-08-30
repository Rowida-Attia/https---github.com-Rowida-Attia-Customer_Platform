import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { DashboardService } from '../../core/services/dashboard.service';
import { CommunicationsService } from '../../core/services/communications.service';
import { DashboardSummary } from '../../core/models/dashboard.model';
import { BusinessEntityType } from '../../core/models/business-entity.model';
import { Communication } from '../../core/models/communication.model';
import { LocaleService } from '../../core/services/locale.service';
import { communicationTypeIcon } from '../../core/utils/communication-presentation.util';
import { CommunicationDetailModal } from '../../shared/components/communication-detail-modal/communication-detail-modal';

const TYPE_METRIC_CARDS: {
  type: BusinessEntityType;
  theme: 'partners' | 'clients' | 'end-users';
  icon: string;
  labelKey: string;
}[] = [
  { type: 'PARTNER', theme: 'partners', icon: 'pi-briefcase', labelKey: 'dashboard.metrics.totalPartners' },
  { type: 'CLIENT', theme: 'clients', icon: 'pi-user', labelKey: 'dashboard.metrics.totalClients' },
  { type: 'END_USER', theme: 'end-users', icon: 'pi-users', labelKey: 'dashboard.metrics.totalEndUsers' },
];

const TIER_BREAKDOWN = [
  { name: 'Tier 1', labelKey: 'presentation.tier.tier1' },
  { name: 'Tier 2', labelKey: 'presentation.tier.tier2' },
  { name: 'Tier 3', labelKey: 'presentation.tier.tier3' },
] as const;

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    DatePipe,
    TranslateModule,
    CommunicationDetailModal,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly communicationsService = inject(CommunicationsService);
  readonly locale = inject(LocaleService);
  readonly typeCards = TYPE_METRIC_CARDS;
  readonly tiers = TIER_BREAKDOWN;

  readonly summary = signal<DashboardSummary | null>(null);
  /** Same records as the Communications page — Upcoming is derived from this. */
  readonly communications = signal<Communication[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly selectedCommunication = signal<Communication | null>(null);

  readonly upcoming = computed(() => {
    const now = Date.now();
    return this.communications()
      .filter((c) => c.status === 'SCHEDULED' && new Date(c.scheduledAt).getTime() >= now)
      .slice()
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      summary: this.dashboardService.getSummary(),
      communications: this.communicationsService.list(),
    }).subscribe({
      next: ({ summary, communications }) => {
        this.summary.set(summary);
        this.communications.set(communications);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.dashboard.loadFailed');
        this.loading.set(false);
      },
    });
  }

  openCommunicationDetail(communication: Communication): void {
    this.selectedCommunication.set(communication);
  }

  closeCommunicationDetail(): void {
    this.selectedCommunication.set(null);
  }

  typeCount(type: BusinessEntityType): number {
    return this.summary()?.businessEntitiesByType.find((row) => row.type === type)?.count ?? 0;
  }

  classificationCount(type: BusinessEntityType, classification: string): number {
    return (
      this.summary()?.businessEntitiesByClassification?.find(
        (row) => row.type === type && row.classification === classification,
      )?.count ?? 0
    );
  }

  typeIcon(communication: Communication): string {
    return communicationTypeIcon(communication.type);
  }

  typeLabel(communication: Communication): string {
    return `presentation.communicationType.${communication.type}`;
  }

  counterpart(communication: Communication): string {
    return communication.businessEntity?.name || communication.organization || 'dashboard.attention.noBusinessEntity';
  }

  participantCount(communication: Communication): number {
    return communication.participants.length;
  }

  participantNamesShort(communication: Communication): string {
    const names = communication.participants.map((p) => p.name);
    if (names.length <= 2) return names.join(' · ');
    return `${names[0]}, ${names[1]}`;
  }
}
