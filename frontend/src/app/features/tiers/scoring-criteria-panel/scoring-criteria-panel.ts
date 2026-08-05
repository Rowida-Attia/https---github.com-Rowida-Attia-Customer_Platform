import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ScoringCriteriaService } from '../../../core/services/scoring-criteria.service';
import { ScoringCriterion } from '../../../core/models/scoring-criterion.model';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';

const METRIC_LABELS: Record<string, string> = {
  totalRevenue: 'Total Revenue',
  successfulOpportunityRate: 'Successful Opportunity Rate',
  partnershipDurationMonths: 'Partnership Duration (months)',
  strategicAlignment: 'Strategic Alignment',
  customerBudgetSize: 'Customer Budget Size',
};

@Component({
  selector: 'app-scoring-criteria-panel',
  imports: [FormsModule, ConfirmDialog],
  templateUrl: './scoring-criteria-panel.html',
  styleUrl: './scoring-criteria-panel.scss',
})
export class ScoringCriteriaPanel implements OnInit {
  private readonly service = inject(ScoringCriteriaService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly criteria = signal<ScoringCriterion[]>([]);
  readonly activeWeightTotal = signal(0);
  readonly metricKeys = signal<string[]>([]);
  readonly criterionPendingDelete = signal<ScoringCriterion | null>(null);
  readonly deleting = signal(false);

  readonly addingNew = signal(false);
  newKey = '';
  newLabel = '';
  newWeight = 0;
  newMaxValue = 100;

  readonly availableKeysForNew = computed(() => {
    const used = new Set(this.criteria().map((c) => c.key));
    return this.metricKeys().filter((k) => !used.has(k));
  });

  readonly weightIsBalanced = computed(() => Math.abs(this.activeWeightTotal() - 100) < 0.01);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.service.list().subscribe({
      next: (res) => {
        this.criteria.set(res.criteria);
        this.activeWeightTotal.set(res.activeWeightTotal);
        this.metricKeys.set(res.metricKeys);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set("Couldn't load scoring criteria.");
        this.loading.set(false);
      },
    });
  }

  metricLabel(key: string): string {
    return METRIC_LABELS[key] ?? key;
  }

  startAdd(): void {
    const firstAvailable = this.availableKeysForNew()[0];
    if (!firstAvailable) return;
    this.newKey = firstAvailable;
    this.newLabel = this.metricLabel(firstAvailable);
    this.newWeight = 0;
    this.newMaxValue = 100;
    this.errorMessage.set(null);
    this.addingNew.set(true);
  }

  onNewKeyChange(): void {
    this.newLabel = this.metricLabel(this.newKey);
  }

  cancelAdd(): void {
    this.addingNew.set(false);
  }

  saveNew(): void {
    if (!this.newKey || !this.newLabel.trim() || this.newMaxValue <= 0) {
      this.errorMessage.set('Choose a metric, label, and a positive max value.');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.service
      .create({ key: this.newKey, label: this.newLabel.trim(), weight: this.newWeight, maxValue: this.newMaxValue })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.addingNew.set(false);
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.errorMessage.set(this.serverMessage(err) ?? "Couldn't add the scoring criterion.");
        },
      });
  }

  updateWeight(criterion: ScoringCriterion, weight: number): void {
    this.patch(criterion, { weight: Number(weight) });
  }

  updateMaxValue(criterion: ScoringCriterion, maxValue: number): void {
    this.patch(criterion, { maxValue: Number(maxValue) });
  }

  toggleActive(criterion: ScoringCriterion): void {
    this.patch(criterion, { isActive: !criterion.isActive });
  }

  private patch(criterion: ScoringCriterion, changes: Partial<ScoringCriterion>): void {
    this.errorMessage.set(null);
    this.service.update(criterion.id, changes).subscribe({
      next: () => this.load(),
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(this.serverMessage(err) ?? "Couldn't update that criterion.");
      },
    });
  }

  askDelete(criterion: ScoringCriterion): void {
    this.criterionPendingDelete.set(criterion);
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.criterionPendingDelete.set(null);
  }

  confirmDelete(): void {
    const criterion = this.criterionPendingDelete();
    if (!criterion || this.deleting()) return;
    this.deleting.set(true);
    this.service.delete(criterion.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.criterionPendingDelete.set(null);
        this.load();
      },
      error: () => {
        this.deleting.set(false);
        this.criterionPendingDelete.set(null);
        this.errorMessage.set("Couldn't delete that criterion.");
      },
    });
  }

  private serverMessage(err: HttpErrorResponse): string | null {
    return typeof err.error?.message === 'string' ? err.error.message : null;
  }
}
