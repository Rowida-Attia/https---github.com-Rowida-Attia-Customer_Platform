import { Component, OnInit, ViewChild, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { TiersService } from '../../core/services/tiers.service';
import { BusinessEntitiesService } from '../../core/services/business-entities.service';
import { Tier } from '../../core/models/tier.model';
import { BusinessEntity, calculateClassification } from '../../core/models/business-entity.model';
import { ClassificationLegend } from '../business-entities/classification-legend/classification-legend';
import { ScoringCriteriaPanel } from './scoring-criteria-panel/scoring-criteria-panel';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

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
  imports: [ReactiveFormsModule, ClassificationLegend, ScoringCriteriaPanel, ConfirmDialog],
  templateUrl: './tiers.html',
  styleUrl: './tiers.scss',
})
export class Tiers implements OnInit {
  @ViewChild('legend') legend?: ClassificationLegend;

  private readonly fb = inject(FormBuilder);
  private readonly tiersService = inject(TiersService);
  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly showConfirm = signal(false);
  readonly impactMessage = signal('');

  private tier1: Tier | null = null;
  private tier2: Tier | null = null;
  private tier3: Tier | null = null;
  private entities: BusinessEntity[] = [];
  private pendingTier1Min = 75;
  private pendingTier2Min = 50;

  readonly form = this.fb.group(
    {
      tier1Min: [75, [Validators.required, Validators.min(1), Validators.max(100)]],
      tier2Min: [50, [Validators.required, Validators.min(0), Validators.max(99)]],
    },
    { validators: tierOrderValidator },
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      tiers: this.tiersService.list(),
      entities: this.entitiesService.list(),
    }).subscribe({
      next: ({ tiers, entities }) => {
        this.tier1 = tiers.find((t) => t.level === 1) ?? null;
        this.tier2 = tiers.find((t) => t.level === 2) ?? null;
        this.tier3 = tiers.find((t) => t.level === 3) ?? null;
        this.entities = entities;
        this.form.setValue({
          tier1Min: this.tier1?.minScore ?? 75,
          tier2Min: this.tier2?.minScore ?? 50,
        });
        this.loading.set(false);
        if (!this.tier1 || !this.tier2) {
          this.errorMessage.set(
            "Tier 1 and Tier 2 haven't been set up yet — contact an administrator to initialize them.",
          );
        }
      },
      error: () => {
        this.errorMessage.set("We couldn't load tier thresholds. Try again.");
        this.loading.set(false);
      },
    });
  }

  retry(): void {
    this.load();
  }

  tier1Ready(): boolean {
    return !!this.tier1 && !!this.tier2;
  }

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
    if (impact.changed === 0) {
      this.impactMessage.set(
        'No accounts will change tier. Save the new thresholds anyway?',
      );
    } else {
      const parts: string[] = [`${impact.changed} account${impact.changed === 1 ? '' : 's'} will change tier`];
      if (impact.up > 0) parts.push(`${impact.up} up`);
      if (impact.down > 0) parts.push(`${impact.down} down`);
      this.impactMessage.set(`${parts[0]} — ${parts.slice(1).join(', ')}. Continue?`);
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

    // Sequential updates so reclassification runs once against the final thresholds.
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
          tier3
            ? this.tiersService.update(tier3.id, { maxScore: tier2Min - 1 })
            : of(null),
        ),
      )
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.showConfirm.set(false);
          this.successMessage.set(
            'Tier thresholds updated — classifications recalculated for all accounts.',
          );
          this.legend?.refresh();
          // Refresh entity snapshot so the next save preview is accurate.
          this.entitiesService.list().subscribe({
            next: (entities) => (this.entities = entities),
          });
        },
        error: () => {
          this.errorMessage.set('Failed to save tier thresholds.');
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
}
