import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DashboardService } from '../../../core/services/dashboard.service';
import { GrowthSatisfactionSummary } from '../../../core/models/summary-card.model';

interface TierRow {
  tier: string;
  growthPercent: number | null;
  satisfaction: number | null;
}

@Component({
  selector: 'app-growth-satisfaction-widget',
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
        this.errorMessage.set("Couldn't load growth and satisfaction metrics.");
        this.loading.set(false);
      },
    });
  }

  formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    const sign = value > 0 ? '+' : '';
    return `${sign}${value}%`;
  }
}
