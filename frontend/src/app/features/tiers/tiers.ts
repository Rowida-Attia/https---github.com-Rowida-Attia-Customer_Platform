import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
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
import {
  BusinessEntity,
  BusinessEntityType,
  calculateClassification,
} from '../../core/models/business-entity.model';
import { ScoringCriterion } from '../../core/models/scoring-criterion.model';
import { ClassificationLegend } from '../business-entities/classification-legend/classification-legend';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { metricColumnsForType } from '../business-entities/entity-fields.util';

interface DisplayCriterion {
  key: string;
  labelKey: string;
  unitKey?: string;
  descriptionKey: string;
}

interface CriterionMeta {
  labelKey?: string;
  unitKey?: string;
  descriptionKey: string;
}

const TYPE_OPTIONS: { type: BusinessEntityType; labelKey: string; icon: string }[] = [
  { type: 'PARTNER', labelKey: 'presentation.entityType.PARTNER', icon: 'pi-briefcase' },
  { type: 'CLIENT', labelKey: 'presentation.entityType.CLIENT', icon: 'pi-building' },
  { type: 'END_USER', labelKey: 'presentation.entityType.END_USER', icon: 'pi-user' },
];

const CRITERIA_META: Record<string, CriterionMeta> = {
  financialRevenue: {
    unitKey: 'presentation.metricUnitLabels.totalRevenue',
    descriptionKey: 'presentation.metricDescriptions.totalRevenue',
  },
  numberOfProductsInvolved: {
    unitKey: 'presentation.metricUnitLabels.numberOfProductsInvolved',
    descriptionKey: 'presentation.metricDescriptions.numberOfProductsInvolved',
  },
  clientBusinessAlignment: {
    unitKey: 'presentation.metricUnitLabels.strategicAlignment',
    descriptionKey: 'presentation.metricDescriptions.clientBusinessAlignment',
  },
  duration: {
    unitKey: 'presentation.metricUnitLabels.partnershipDurationMonths',
    descriptionKey: 'presentation.metricDescriptions.partnershipDurationMonths',
  },
  growthOpportunities: {
    unitKey: 'presentation.metricUnitLabels.growthOpportunities',
    descriptionKey: 'presentation.metricDescriptions.growthOpportunities',
  },
  score: {
    labelKey: 'tiers.criteriaLabels.score',
    unitKey: 'presentation.metricUnitLabels.score',
    descriptionKey: 'presentation.metricDescriptions.score',
  },
  classification: {
    unitKey: 'presentation.metricUnitLabels.classification',
    descriptionKey: 'presentation.metricDescriptions.classification',
  },
  revenue: {
    unitKey: 'presentation.metricUnitLabels.totalRevenue',
    descriptionKey: 'presentation.metricDescriptions.clientTotalRevenue',
  },
  opportunityRate: {
    unitKey: 'presentation.metricUnitLabels.successfulOpportunityRate',
    descriptionKey: 'presentation.metricDescriptions.successfulOpportunityRate',
  },
  alignment: {
    unitKey: 'presentation.metricUnitLabels.strategicAlignment',
    descriptionKey: 'presentation.metricDescriptions.strategicAlignment',
  },
  clientBudgetSize: {
    unitKey: 'presentation.metricUnitLabels.customerBudgetSize',
    descriptionKey: 'presentation.metricDescriptions.customerBudgetSize',
  },
  annualRenewalRate: {
    unitKey: 'presentation.metricUnitLabels.annualRenewalRate',
    descriptionKey: 'presentation.metricDescriptions.annualRenewalRate',
  },
  paymentCommitment: {
    unitKey: 'presentation.metricUnitLabels.paymentCommitment',
    descriptionKey: 'presentation.metricDescriptions.paymentCommitment',
  },
  productPortfolio: {
    unitKey: 'presentation.metricUnitLabels.productPortfolio',
    descriptionKey: 'presentation.metricDescriptions.productPortfolio',
  },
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
  imports: [ReactiveFormsModule, TranslateModule, ClassificationLegend, ConfirmDialog],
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
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly showConfirm = signal(false);
  readonly impactMessage = signal('');

  readonly criteria = signal<ScoringCriterion[]>([]);
  readonly sensitiveCounts = signal<Record<string, number>>({});
  readonly selectedType = signal<BusinessEntityType>('PARTNER');
  readonly typeOptions = TYPE_OPTIONS;
  readonly selectedTypeLabelKey = computed(
    () => this.typeOptions.find((option) => option.type === this.selectedType())?.labelKey ?? 'presentation.entityType.PARTNER',
  );

  readonly visibleCriteria = computed<DisplayCriterion[]>(() =>
    metricColumnsForType(this.selectedType()).map((column) => {
      const meta = CRITERIA_META[column.key];
      return {
        key: column.key,
        labelKey: meta?.labelKey ?? column.headerKey,
        unitKey: meta?.unitKey,
        descriptionKey: meta?.descriptionKey ?? 'tiers.noDescription',
      };
    }),
  );

  readonly visibleScoringCriteria = computed(() => {
    const type = this.selectedType();
    const order = metricColumnsForType(type)
      .filter((column) => column.key !== 'score' && column.key !== 'classification')
      .map((column) => column.field);
    return this.criteria()
      .filter((c) => (c.entityType ?? 'CLIENT') === type)
      .slice()
      .sort((a, b) => order.indexOf(a.key as never) - order.indexOf(b.key as never));
  });

  readonly activeWeightTotal = computed(() =>
    this.visibleScoringCriteria()
      .filter((c) => c.isActive !== false)
      .reduce((sum, c) => sum + c.weight, 0),
  );

  private tier1: Tier | null = null;
  private tier2: Tier | null = null;
  private tier3: Tier | null = null;
  private entities: BusinessEntity[] = [];
  private pendingTier1Min = DEFAULT_TIER1_MIN;
  private pendingTier2Min = DEFAULT_TIER2_MIN;

  readonly form = this.fb.group(
    {
      tier1Min: [DEFAULT_TIER1_MIN, [Validators.required, Validators.min(1), Validators.max(100)]],
      tier2Min: [DEFAULT_TIER2_MIN, [Validators.required, Validators.min(0), Validators.max(99)]],
    },
    { validators: tierOrderValidator },
  );

  readonly weightIsBalanced = computed(() => Math.abs(this.activeWeightTotal() - 100) < 0.01);

  readonly weightTotalIsHigh = computed(() => this.activeWeightTotal() > 50);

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
    const column = metricColumnsForType(this.selectedType()).find((c) => c.field === criterion.key);
    if (column) {
      const meta = CRITERIA_META[column.key];
      const key = meta?.labelKey ?? column.headerKey;
      const translated = this.translate.instant(key);
      if (translated !== key) return translated;
    }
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

  selectType(type: BusinessEntityType): void {
    this.selectedType.set(type);
  }

  sensitiveCount(criterionId: string): number {
    return this.sensitiveCounts()[criterionId] ?? 0;
  }

  tier1Ready(): boolean {
    return !!this.tier1 && !!this.tier2;
  }

  /** 100% split evenly across this type's cards (5 → 20, 4 → 25). */
  weightMax(): number {
    const count = this.visibleScoringCriteria().length;
    if (count === 0) return 100;
    return Math.round((100 / count) * 100) / 100;
  }

  updateWeight(criterion: ScoringCriterion, input: HTMLInputElement): void {
    const value = Number(input.value);
    if (Number.isNaN(value)) {
      input.value = String(criterion.weight);
      return;
    }
    const max = this.weightMax();
    const next = Math.min(Math.max(0, value), max);
    input.value = String(next);
    if (value > max) {
      this.errorMessage.set('errors.tiers.weightTotalExceeded');
    } else {
      this.errorMessage.set(null);
    }
    if (next === criterion.weight) return;
    this.patchCriterion(criterion, { weight: next });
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
    this.scoringService.update(criterion.id, changes).subscribe({
      next: () => this.reloadCriteria(),
      error: (err: HttpErrorResponse) => {
        const server = this.serverMessage(err);
        this.errorMessage.set(
          server?.includes('cannot total more than 100') ||
          server?.includes('equal share of 100')
            ? 'errors.tiers.weightTotalExceeded'
            : (server ?? 'errors.tiers.updateCriterionFailed'),
        );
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
