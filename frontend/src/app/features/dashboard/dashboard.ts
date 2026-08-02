import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardService } from '../../core/services/dashboard.service';
import { DashboardSummary } from '../../core/models/dashboard.model';
import { AuthService } from '../../core/services/auth.service';
import { ClassificationLegend } from '../business-entities/classification-legend/classification-legend';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, ClassificationLegend],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  readonly summary = signal<DashboardSummary | null>(null);
  readonly loading = signal(true);

  constructor(
    private readonly dashboardService: DashboardService,
    readonly auth: AuthService,
  ) {}

  ngOnInit(): void {
    this.dashboardService.getSummary().subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  typeCount(type: string): number {
    return this.summary()?.businessEntitiesByType.find((row) => row.type === type)?.count ?? 0;
  }
}
