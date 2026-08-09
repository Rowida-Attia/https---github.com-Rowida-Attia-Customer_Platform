import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { DashboardService } from '../../../core/services/dashboard.service';
import { GrowthSatisfactionSummary } from '../../../core/models/summary-card.model';

interface TierRow {
  tier: string;
  growthPercent: number | null;
  satisfaction: number | null;
}

@Component({
  selector: 'app-growth-satisfaction-widget',
  imports: [TranslateModule],
  templateUrl: './growth-satisfaction-widget.html',
  styleUrl: './growth-satisfaction-widget.scss',
})
export class GrowthSatisfactionWidget implements OnInit {
  private readonly dashboardService = inject(DashboardService);

  readonly data = signal<GrowthSatisfactionSummary | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly tierRows = computed<TierRow[]>(() => {
    const d = this.data();
    if (!d) return [];
    const tiers = new Set([...d.growth.byTier.map((r) => r.tier), ...d.satisfaction.byTier.map((r) => r.tier)]);
    return [...tiers].sort().map((tier) => ({
      tier,
      growthPercent: d.growth.byTier.find((r) => r.tier === tier)?.growthPercent ?? null,
      satisfaction: d.satisfaction.byTier.find((r) => r.tier === tier)?.satisfaction ?? null,
    }));
  });

  ngOnInit(): void {
    this.dashboardService.getGrowthSatisfaction().subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.dashboard.growthLoadFailed');
        this.loading.set(false);
      },
    });
  }

  formatPercent(value: number | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    const sign = value > 0 ? '+' : '';
    return `${sign}${value.toFixed(1)}%`;
  }

  tierLabel(tier: string): string {
    const key = tier.toLowerCase().replace(/\s+/g, '');
    if (key === 'tier1' || key === 'tier2' || key === 'tier3') {
      return `presentation.tier.${key}`;
    }
    if (key === 'unclassified') {
      return 'presentation.tier.unclassified';
    }
    return tier;
  }
}
