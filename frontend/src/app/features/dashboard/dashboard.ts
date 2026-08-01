import { Component, OnInit, signal, viewChild } from '@angular/core';
import { DashboardService } from '../../core/services/dashboard.service';
import { DashboardSummary } from '../../core/models/dashboard.model';
import { BusinessEntityType } from '../../core/models/business-entity.model';
import { AuthService } from '../../core/services/auth.service';
import { BusinessEntityList } from '../business-entities/business-entity-list/business-entity-list';
import { ClassificationLegend } from '../business-entities/classification-legend/classification-legend';
import { Groups } from '../groups/groups';

type DashboardSection = 'entities' | 'groups';

@Component({
  selector: 'app-dashboard',
  imports: [BusinessEntityList, ClassificationLegend, Groups],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  readonly summary = signal<DashboardSummary | null>(null);
  readonly loading = signal(true);
  readonly activeSection = signal<DashboardSection>('entities');

  private readonly entityList = viewChild(BusinessEntityList);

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

  /** Shows the groups section in place of the business entities list, without navigating away. */
  showGroups(): void {
    if (!this.auth.isAdmin()) return;
    this.activeSection.set('groups');
  }

  /** Selecting a type card switches back to the entities section, jumps to the matching tab, and scrolls it into view. */
  selectType(type: BusinessEntityType): void {
    this.activeSection.set('entities');
    this.entityList()?.setTab(type);
    this.entityList()?.scrollIntoView();
  }
}
