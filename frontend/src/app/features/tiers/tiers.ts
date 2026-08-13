import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { TiersService } from '../../core/services/tiers.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { ScoringCriteriaService } from '../../core/services/scoring-criteria.service';
import { LocaleService } from '../../core/services/locale.service';
import { Tier } from '../../core/models/tier.model';
import { BusinessEntity, calculateClassification } from '../../core/models/business-entity.model';
import { ScoringCriterion } from '../../core/models/scoring-criterion.model';
import { ClassificationLegend } from '../business-entities/classification-legend/classification-legend';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

const METRIC_LABELS: Record<string, string> = {
  totalRevenue: 'Financial Revenue',
  successfulOpportunityRate: 'Successful Opportunity Rate',
  partnershipDurationMonths: 'Partnership Duration',
  strategicAlignment: 'Strategic Alignment',
  customerBudgetSize: 'Customer Budget Size',
};

const DEFAULT_UNITS: Record<string, string> = {
  totalRevenue: 'Million SAR',
  successfulOpportunityRate: '%',
  partnershipDurationMonths: 'Months',
  strategicAlignment: '1–10',
  customerBudgetSize: 'Million SAR',
};

const DEFAULT_DESCRIPTIONS: Record<string, string> = {
  totalRevenue: 'Total joint revenue from products and projects in the current fiscal year.',
  successfulOpportunityRate: 'Share of opportunities with this partner that closed successfully.',
  partnershipDurationMonths: 'Months since the first official partnership agreement.',
  strategicAlignment: "How closely the customer's business aligns with Elm strategy.",
  customerBudgetSize: 'Estimated customer budget available for joint opportunities.',
};

const DEFAULT_HIGH: Record<string, number> = {
  totalRevenue: 150,
  successfulOpportunityRate: 80,
  partnershipDurationMonths: 120,
  strategicAlignment: 8,
  customerBudgetSize: 300,
};

const DEFAULT_MEDIUM: Record<string, number> = {
  totalRevenue: 10,
  successfulOpportunityRate: 40,
  partnershipDurationMonths: 60,
  strategicAlignment: 5,
  customerBudgetSize: 100,
};

const DEFAULT_WEIGHTS: Record<string, number> = {
  totalRevenue: 45,
  successfulOpportunityRate: 20,
  partnershipDurationMonths: 15,
  strategicAlignment: 15,
  customerBudgetSize: 5,
};

const DEFAULT_TIER1_MIN = 75;
const DEFAULT_TIER2_MIN = 50;

function tierOrderValidator(group: AbstractControl): ValidationErrors | null {
  const tier1Min = group.get('tier1Min')?.value;
  const tier2Min = group.get('tier2Min')?.value;
  if (tier1Min == null || tier2Min == null) return null;
  if (Number(tier2Min) >= Number(tier1Min)) {
    return { tierOrder: true };
  }
  return null;
}

@Component({
  selector: 'app-tiers',
  imports: [ReactiveFormsModule, FormsModule, TranslateModule, ClassificationLegend, ConfirmDialog],
  templateUrl: './tiers.html',
  styleUrl: './tiers.scss',
})
export class Tiers implements OnInit {
  @ViewChild('legend') legend?: ClassificationLegend;

  private readonly fb = inject(FormBuilder);
  private readonly tiersService = inject(TiersService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly scoringService = inject(ScoringCriteriaService);
  private readonly translate = inject(TranslateService);
  readonly locale = inject(LocaleService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly resetting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly showConfirm = signal(false);
  readonly impactMessage = signal('');

  readonly criteria = signal<ScoringCriterion[]>([]);
  readonly activeWeightTotal = signal(0);
  readonly metricKeys = signal<string[]>([]);
  readonly sensitiveCounts = signal<Record<string, number>>({});
  readonly addingNew = signal(false);
  readonly criterionPendingDelete = signal<ScoringCriterion | null>(null);
  readonly deleting = signal(false);

  newKey = '';
  newLabel = '';
  newWeight = 0;
  newMaxValue = 100;
  newUnit = '';
  newDescription = '';
  newHigh = 100;
  newMedium = 50;

  private tier1: Tier | null = null;
  private tier2: Tier | null = null;
  private tier3: Tier | null = null;
  private entities: BusinessEntity[] = [];
  readonly ceoVisibleTiers = signal<Tier[]>([]);
  readonly savingCeoVisibility = signal(false);
  private pendingTier1Min = DEFAULT_TIER1_MIN;
  private pendingTier2Min = DEFAULT_TIER2_MIN;
  /** Which reset confirm is open: criteria | tiers | all */
  private pendingReset: 'criteria' | 'tiers' | 'all' | null = null;
  readonly showResetConfirm = signal(false);
  readonly resetConfirmTitle = signal('');
  readonly resetConfirmMessage = signal('');
  readonly resetConfirmParams = signal<Record<string, unknown>>({});

  readonly form = this.fb.group(
    {
      tier1Min: [DEFAULT_TIER1_MIN, [Validators.required, Validators.min(1), Validators.max(100)]],
      tier2Min: [DEFAULT_TIER2_MIN, [Validators.required, Validators.min(0), Validators.max(99)]],
    },
    { validators: tierOrderValidator },
  );

  readonly weightIsBalanced = computed(() => Math.abs(this.activeWeightTotal() - 100) < 0.01);

  readonly availableKeysForNew = computed(() => {
    const used = new Set(this.criteria().map((c) => c.key));
    return this.metricKeys().filter((k) => !used.has(k));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      tiers: this.tiersService.list(),
      entities: this.entitiesService.list(),
      scoring: this.scoringService.list(),
    }).subscribe({
      next: ({ tiers, entities, scoring }) => {
        this.tier1 = tiers.find((t) => t.level === 1) ?? null;
        this.tier2 = tiers.find((t) => t.level === 2) ?? null;
        this.tier3 = tiers.find((t) => t.level === 3) ?? null;
        this.ceoVisibleTiers.set([...tiers].sort((a, b) => a.level - b.level));
        this.entities = entities;
        this.form.setValue({
          tier1Min: this.tier1?.minScore ?? DEFAULT_TIER1_MIN,
          tier2Min: this.tier2?.minScore ?? DEFAULT_TIER2_MIN,
        });
        this.applyScoringResponse(scoring);
        this.loading.set(false);
        if (!this.tier1 || !this.tier2) {
          this.errorMessage.set('errors.tiers.notInitialized');
        }
      },
      error: () => {
        this.errorMessage.set('errors.tiers.loadFailed');
        this.loading.set(false);
      },
    });
  }

  private applyScoringResponse(scoring: {
    criteria: ScoringCriterion[];
    activeWeightTotal: number;
    metricKeys: string[];
    sensitiveCounts?: Record<string, number>;
  }): void {
    this.criteria.set(scoring.criteria);
    this.activeWeightTotal.set(scoring.activeWeightTotal);
    this.metricKeys.set(scoring.metricKeys);
    this.sensitiveCounts.set(scoring.sensitiveCounts ?? {});
  }

  retry(): void {
    this.load();
  }

  reloadCriteria(): void {
    this.scoringService.list().subscribe({
      next: (res) => this.applyScoringResponse(res),
      error: () => this.errorMessage.set('errors.tiers.refreshFailed'),
    });
  }

  metricLabelKey(key: string): string {
    return `presentation.metricLabels.${key}`;
  }

  metricDescriptionKey(key: string): string {
    return `presentation.metricDescriptions.${key}`;
  }

  metricUnitKey(key: string): string {
    return `presentation.metricUnitLabels.${key}`;
  }

  /** Localized label for display; falls back to the API English label if unknown. */
  criterionLabel(criterion: ScoringCriterion): string {
    this.locale.locale();
    const key = this.metricLabelKey(criterion.key);
    const translated = this.translate.instant(key);
    return translated !== key ? translated : criterion.label;
  }

  /** Localized description for display; falls back to API text / empty hint. */
  criterionDescription(criterion: ScoringCriterion): string {
    this.locale.locale();
    const key = this.metricDescriptionKey(criterion.key);
    const translated = this.translate.instant(key);
    if (translated !== key) return translated;
    return criterion.description || this.translate.instant('tiers.noDescription');
  }

  /** Localized unit for display; falls back to the API unit string. */
  criterionUnit(criterion: ScoringCriterion): string {
    this.locale.locale();
    const key = this.metricUnitKey(criterion.key);
    const translated = this.translate.instant(key);
    return translated !== key ? translated : (criterion.unit ?? '');
  }

  /** English defaults for values persisted to the API when adding a criterion. */
  metricLabel(key: string): string {
    return METRIC_LABELS[key] ?? key;
  }

  sensitiveCount(criterionId: string): number {
    return this.sensitiveCounts()[criterionId] ?? 0;
  }

  tier1Ready(): boolean {
    return !!this.tier1 && !!this.tier2;
  }

  tierLabelKey(tier: Tier): string {
    if (tier.level === 1) return 'presentation.tier.tier1';
    if (tier.level === 2) return 'presentation.tier.tier2';
    if (tier.level === 3) return 'presentation.tier.tier3';
    return tier.name;
  }

  setCeoVisible(tier: Tier, visible: boolean): void {
    if (this.savingCeoVisibility()) return;
    const previous = this.ceoVisibleTiers();
    this.ceoVisibleTiers.set(
      previous.map((t) => (t.id === tier.id ? { ...t, visibleToCeo: visible } : t)),
    );
    this.savingCeoVisibility.set(true);
    this.errorMessage.set(null);
    this.tiersService
      .update(tier.id, { visibleToCeo: visible, skipRecalculation: true })
      .subscribe({
        next: (updated) => {
          this.ceoVisibleTiers.set(
            this.ceoVisibleTiers().map((t) => (t.id === updated.id ? { ...t, ...updated } : t)),
          );
          if (updated.level === 1) this.tier1 = { ...this.tier1!, ...updated };
          if (updated.level === 2) this.tier2 = { ...this.tier2!, ...updated };
          if (updated.level === 3) this.tier3 = this.tier3 ? { ...this.tier3, ...updated } : updated;
          this.savingCeoVisibility.set(false);
          this.successMessage.set('tiers.success.ceoVisibilityUpdated');
        },
        error: () => {
          this.ceoVisibleTiers.set(previous);
          this.savingCeoVisibility.set(false);
          this.errorMessage.set('errors.tiers.saveCeoVisibilityFailed');
        },
      });
  }

  // --- Criteria CRUD ---

  startAdd(): void {
    const firstAvailable = this.availableKeysForNew()[0];
    if (!firstAvailable) return;
    this.newKey = firstAvailable;
    this.onNewKeyChange();
    this.errorMessage.set(null);
    this.addingNew.set(true);
  }

  onNewKeyChange(): void {
    this.newLabel = this.metricLabel(this.newKey);
    this.newUnit = DEFAULT_UNITS[this.newKey] ?? '';
    this.newDescription = DEFAULT_DESCRIPTIONS[this.newKey] ?? '';
    this.newWeight = DEFAULT_WEIGHTS[this.newKey] ?? 0;
    this.newHigh = DEFAULT_HIGH[this.newKey] ?? 100;
    this.newMedium = DEFAULT_MEDIUM[this.newKey] ?? 50;
    this.newMaxValue = this.newHigh;
  }

  cancelAdd(): void {
    this.addingNew.set(false);
  }

  saveNew(): void {
    if (!this.newKey || !this.newLabel.trim() || this.newHigh <= 0) {
      this.errorMessage.set('errors.tiers.chooseMetricLabelHigh');
      return;
    }
    if (this.newMedium >= this.newHigh) {
      this.errorMessage.set('errors.tiers.mediumBelowHigh');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    this.scoringService
      .create({
        key: this.newKey,
        label: this.newLabel.trim(),
        weight: this.newWeight,
        maxValue: this.newHigh,
        unit: this.newUnit || null,
        description: this.newDescription || null,
        highThreshold: this.newHigh,
        mediumThreshold: this.newMedium,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.addingNew.set(false);
          this.reloadCriteria();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.errorMessage.set(this.serverMessage(err) ?? 'errors.tiers.addCriterionFailed');
        },
      });
  }

  updateWeight(criterion: ScoringCriterion, weight: number): void {
    this.patchCriterion(criterion, { weight: Number(weight) });
  }

  updateHigh(criterion: ScoringCriterion, high: number): void {
    const value = Number(high);
    if (Number.isNaN(value) || value <= 0) return;
    const medium = criterion.mediumThreshold;
    if (medium != null && medium >= value) {
      this.errorMessage.set('errors.tiers.mediumBelowHigh');
      return;
    }
    this.patchCriterion(criterion, { highThreshold: value, maxValue: value });
  }

  updateMedium(criterion: ScoringCriterion, medium: number): void {
    const value = Number(medium);
    if (Number.isNaN(value)) return;
    const high = criterion.highThreshold ?? criterion.maxValue;
    if (value >= high) {
      this.errorMessage.set('errors.tiers.mediumBelowHigh');
      return;
    }
    this.patchCriterion(criterion, { mediumThreshold: value });
  }

  private patchCriterion(criterion: ScoringCriterion, changes: Parameters<ScoringCriteriaService['update']>[1]): void {
    this.errorMessage.set(null);
    this.scoringService.update(criterion.id, changes).subscribe({
      next: () => this.reloadCriteria(),
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(this.serverMessage(err) ?? 'errors.tiers.updateCriterionFailed');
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
    this.scoringService.delete(criterion.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.criterionPendingDelete.set(null);
        this.reloadCriteria();
      },
      error: () => {
        this.deleting.set(false);
        this.criterionPendingDelete.set(null);
        this.errorMessage.set('errors.tiers.deleteCriterionFailed');
      },
    });
  }

  // --- Tier save ---

  requestSave(): void {
    this.successMessage.set(null);
    if (this.form.invalid || !this.tier1 || !this.tier2) {
      this.form.markAllAsTouched();
      return;
    }

    const { tier1Min, tier2Min } = this.form.getRawValue();
    this.pendingTier1Min = tier1Min!;
    this.pendingTier2Min = tier2Min!;

    const impact = this.computeImpact(tier1Min!, tier2Min!);
    this.locale.locale();
    if (impact.changed === 0) {
      this.impactMessage.set(this.translate.instant('tiers.impactNone'));
    } else {
      const summary = this.translate.instant(
        impact.changed === 1 ? 'tiers.impactSummary_one' : 'tiers.impactSummary_other',
        { count: impact.changed },
      );
      const details: string[] = [];
      if (impact.up > 0) details.push(this.translate.instant('tiers.impactUp', { count: impact.up }));
      if (impact.down > 0) details.push(this.translate.instant('tiers.impactDown', { count: impact.down }));
      this.impactMessage.set(
        this.translate.instant('tiers.impactContinue', {
          summary,
          details: details.join(', '),
        }),
      );
    }
    this.showConfirm.set(true);
  }

  cancelConfirm(): void {
    this.showConfirm.set(false);
  }

  confirmSave(): void {
    if (!this.tier1 || !this.tier2) return;

    this.errorMessage.set(null);
    this.saving.set(true);
    const tier1Min = this.pendingTier1Min;
    const tier2Min = this.pendingTier2Min;
    const tier3 = this.tier3;

    this.tiersService
      .update(this.tier1.id, {
        minScore: tier1Min,
        maxScore: 100,
        skipRecalculation: true,
      })
      .pipe(
        switchMap(() =>
          this.tiersService.update(this.tier2!.id, {
            minScore: tier2Min,
            maxScore: tier1Min - 1,
            skipRecalculation: !!tier3,
          }),
        ),
        switchMap(() =>
          tier3 ? this.tiersService.update(tier3.id, { maxScore: tier2Min - 1 }) : of(null),
        ),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.showConfirm.set(false);
          this.successMessage.set('tiers.success.thresholdsUpdated');
          this.legend?.refresh();
          this.entitiesService.list().subscribe({
            next: (entities) => (this.entities = entities),
          });
        },
        error: () => {
          this.errorMessage.set('errors.tiers.saveThresholdsFailed');
          this.saving.set(false);
          this.showConfirm.set(false);
        },
      });
  }

  // --- Reset ---

  askResetCriteria(): void {
    this.pendingReset = 'criteria';
    this.resetConfirmTitle.set('tiers.confirm.resetCriteriaTitle');
    this.resetConfirmMessage.set('tiers.confirm.resetCriteriaMessage');
    this.resetConfirmParams.set({});
    this.showResetConfirm.set(true);
  }

  askResetTiers(): void {
    this.pendingReset = 'tiers';
    this.resetConfirmTitle.set('tiers.confirm.resetTiersTitle');
    this.resetConfirmMessage.set('tiers.confirm.resetTiersMessage');
    this.resetConfirmParams.set({ tier1Min: DEFAULT_TIER1_MIN, tier2Min: DEFAULT_TIER2_MIN });
    this.showResetConfirm.set(true);
  }

  askResetAll(): void {
    this.pendingReset = 'all';
    this.resetConfirmTitle.set('tiers.confirm.resetAllTitle');
    this.resetConfirmMessage.set('tiers.confirm.resetAllMessage');
    this.resetConfirmParams.set({});
    this.showResetConfirm.set(true);
  }

  cancelReset(): void {
    if (this.resetting()) return;
    this.pendingReset = null;
    this.showResetConfirm.set(false);
  }

  confirmReset(): void {
    const kind = this.pendingReset;
    if (!kind || this.resetting()) return;
    this.resetting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    if (kind === 'criteria') {
      this.scoringService.resetDefaults().subscribe({
        next: (res) => {
          this.applyScoringResponse({ ...res, sensitiveCounts: {} });
          this.reloadCriteria();
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.pendingReset = null;
          this.successMessage.set('tiers.success.criteriaRestored');
        },
        error: () => {
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.errorMessage.set('errors.tiers.resetCriteriaFailed');
        },
      });
      return;
    }

    const resetTiers$ = () => {
      if (!this.tier1 || !this.tier2) return of(null);
      this.form.setValue({ tier1Min: DEFAULT_TIER1_MIN, tier2Min: DEFAULT_TIER2_MIN });
      this.pendingTier1Min = DEFAULT_TIER1_MIN;
      this.pendingTier2Min = DEFAULT_TIER2_MIN;
      const tier3 = this.tier3;
      return this.tiersService
        .update(this.tier1.id, {
          minScore: DEFAULT_TIER1_MIN,
          maxScore: 100,
          skipRecalculation: true,
        })
        .pipe(
          switchMap(() =>
            this.tiersService.update(this.tier2!.id, {
              minScore: DEFAULT_TIER2_MIN,
              maxScore: DEFAULT_TIER1_MIN - 1,
              skipRecalculation: !!tier3,
            }),
          ),
          switchMap(() =>
            tier3
              ? this.tiersService.update(tier3.id, { maxScore: DEFAULT_TIER2_MIN - 1 })
              : of(null),
          ),
        );
    };

    if (kind === 'tiers') {
      resetTiers$().subscribe({
        next: () => {
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.pendingReset = null;
          this.successMessage.set('tiers.success.tiersRestored');
          this.legend?.refresh();
        },
        error: () => {
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.errorMessage.set('errors.tiers.resetTiersFailed');
        },
      });
      return;
    }

    // all
    this.scoringService
      .resetDefaults()
      .pipe(switchMap(() => resetTiers$()))
      .subscribe({
        next: () => {
          this.reloadCriteria();
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.pendingReset = null;
          this.successMessage.set('tiers.success.allRestored');
          this.legend?.refresh();
        },
        error: () => {
          this.resetting.set(false);
          this.showResetConfirm.set(false);
          this.errorMessage.set('errors.tiers.resetAllFailed');
        },
      });
  }

  // --- Export / print ---

  exportPartnersCsv(): void {
    this.downloadCsv(
      this.entities.filter((e) => e.type === 'PARTNER'),
      'partners.csv',
    );
  }

  exportAllCsv(): void {
    this.downloadCsv(this.entities, 'business-entities.csv');
  }

  printPage(): void {
    document.body.classList.add('printing-classification');
    const cleanup = () => {
      document.body.classList.remove('printing-classification');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  }

  private downloadCsv(rows: BusinessEntity[], filename: string): void {
    this.locale.locale();
    const headers = [
      this.translate.instant('presentation.csvHeaders.name'),
      this.translate.instant('presentation.csvHeaders.type'),
      this.translate.instant('presentation.csvHeaders.email'),
      this.translate.instant('presentation.csvHeaders.phone'),
      this.translate.instant('presentation.csvHeaders.totalRevenue'),
      this.translate.instant('presentation.csvHeaders.opportunityRate'),
      this.translate.instant('presentation.csvHeaders.partnershipMonths'),
      this.translate.instant('presentation.csvHeaders.strategicAlignment'),
      this.translate.instant('presentation.csvHeaders.budgetSize'),
      this.translate.instant('presentation.csvHeaders.points'),
      this.translate.instant('presentation.csvHeaders.classification'),
    ];
    const escape = (v: unknown): string => {
      const s = v == null ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...rows.map((e) =>
        [
          e.name,
          e.type,
          e.email,
          e.phone,
          e.totalRevenue,
          e.successfulOpportunityRate,
          e.partnershipDurationMonths,
          e.strategicAlignment,
          e.customerBudgetSize,
          e.points,
          e.classification,
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  private computeImpact(
    tier1Min: number,
    tier2Min: number,
  ): { changed: number; up: number; down: number } {
    const proposed = [
      { name: 'Tier 1', minScore: tier1Min, level: 1 },
      { name: 'Tier 2', minScore: tier2Min, level: 2 },
    ];
    const tierRank = (name: string | null | undefined): number => {
      if (name === 'Tier 1') return 1;
      if (name === 'Tier 2') return 2;
      if (name === 'Tier 3') return 3;
      return 99;
    };

    let changed = 0;
    let up = 0;
    let down = 0;
    for (const entity of this.entities) {
      if (entity.points === null || entity.points === undefined) continue;
      const next = calculateClassification(entity.points, proposed);
      const current = entity.classification ?? null;
      if (next !== current) {
        changed += 1;
        if (tierRank(next) < tierRank(current)) up += 1;
        else down += 1;
      }
    }
    return { changed, up, down };
  }

  private serverMessage(err: HttpErrorResponse): string | null {
    return typeof err.error?.message === 'string' ? err.error.message : null;
  }
}
